// In-browser stand-in for tools/account-mock-server.mjs.
// It runs only when the page is ?accountTest=1. It never calls the network.
// State lives in its own IndexedDB database, or localStorage if IndexedDB is missing.
import { createAccountServer } from './account-server.mjs';

const DB_NAME = 'dogverb-account-test-mock';
const STORE = 'kv';
const STATE_KEY = 'state';
const LS_KEY = 'foxVocab.accountTestMock.v1';
const FIXED_CODE = '000000';

function refuse() {
  throw new Error('测试替身只在 accountTest 模式运行');
}

function pageAllowsMock() {
  const loc = globalThis.location;
  if (!loc) return true;
  let search = '';
  try { search = String(loc.search || ''); }
  catch (e) { return false; }
  return new URLSearchParams(search).get('accountTest') === '1';
}

function idbOk() {
  try { return !!(globalThis.indexedDB && typeof globalThis.indexedDB.open === 'function'); }
  catch (e) { return false; }
}

function openDb() {
  return new Promise(function (resolve, reject) {
    const req = globalThis.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = function () {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error || new Error('indexedDB')); };
  });
}

function idbGet() {
  return openDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(STATE_KEY);
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { reject(req.error || new Error('indexedDB')); };
      tx.oncomplete = function () { try { db.close(); } catch (e) { /* ignore */ } };
    });
  });
}

function idbSet(state) {
  return openDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      const tx = db.transaction(STORE, 'readwrite');
      tx.oncomplete = function () {
        try { db.close(); } catch (e) { /* ignore */ }
        resolve();
      };
      tx.onerror = function () { reject(tx.error || new Error('indexedDB')); };
      tx.onabort = function () { reject(tx.error || new Error('indexedDB')); };
      tx.objectStore(STORE).put(state, STATE_KEY);
    });
  });
}

function idbClear() {
  return openDb().then(function (db) {
    return new Promise(function (resolve, reject) {
      const tx = db.transaction(STORE, 'readwrite');
      tx.oncomplete = function () {
        try { db.close(); } catch (e) { /* ignore */ }
        resolve();
      };
      tx.onerror = function () { reject(tx.error || new Error('indexedDB')); };
      tx.onabort = function () { reject(tx.error || new Error('indexedDB')); };
      tx.objectStore(STORE).delete(STATE_KEY);
    });
  });
}

function lsGet() {
  try {
    const raw = globalThis.localStorage && localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function lsSet(state) {
  if (!globalThis.localStorage) throw new Error('测试数据没有写上');
  localStorage.setItem(LS_KEY, JSON.stringify(state));
}

function lsClear() {
  try { if (globalThis.localStorage) localStorage.removeItem(LS_KEY); }
  catch (e) { /* ignore */ }
}

function defaultStorage() {
  return {
    async load() {
      if (idbOk()) {
        try {
          const row = await idbGet();
          if (row) return row;
        } catch (e) { /* use localStorage */ }
      }
      return lsGet();
    },
    async save(state) {
      if (idbOk()) {
        try { await idbSet(state); return; }
        catch (e) { /* use localStorage */ }
      }
      lsSet(state);
    },
    async clear() {
      if (idbOk()) {
        try { await idbClear(); } catch (e) { /* still clear localStorage */ }
      }
      lsClear();
    }
  };
}

function debugOf(server) {
  const state = server.exportState();
  const accounts = (state.users || []).map(function (pair) {
    const user = pair[1];
    const rows = (state.events || []).filter(function (entry) { return entry[0] === user.id; })[0];
    const events = rows ? rows[1] : [];
    return { email: user.email, eventIds: events.map(function (row) { return row.id; }) };
  });
  const owners = (state.spaceOwners || []).map(function (pair) {
    return { spaceId: pair[0], userId: pair[1] && pair[1].userId };
  });
  return { accounts: accounts, owners: owners };
}

export async function createBrowserAccountMock(opts) {
  if (!opts || opts.accountTest !== true) refuse();
  if (!pageAllowsMock()) refuse();
  const storage = (opts && opts.storage) || defaultStorage();
  const clock = (opts && opts.now) || function () { return Date.now(); };
  let server = createAccountServer({
    now: clock,
    fixedCode: FIXED_CODE,
    state: await storage.load()
  });
  let queue = Promise.resolve();
  function enqueue(work) {
    const run = queue.then(work, work);
    queue = run.then(function () {}, function () {});
    return run;
  }
  async function token() {
    const value = typeof opts.getToken === 'function' ? await opts.getToken() : opts.getToken;
    if (!value) throw new Error('未登录');
    return value;
  }
  async function persist() {
    await storage.save(server.exportState());
  }
  return {
    async bootstrap() {
      return enqueue(async function () {
        const saved = server.exportState();
        const secret = saved.deviceSecrets && saved.deviceSecrets[0];
        if (secret && secret.token) return { deviceToken: secret.token };
        const row = await server.issueDevice({ role: 'original' });
        await persist();
        return { deviceToken: row.token };
      });
    },
    async requestOtp(email) {
      return enqueue(async function () {
        const result = await server.requestOtp(email);
        await persist();
        if (!result || result.ok === false) throw new Error('邮箱不正确');
        return { ok: true, sent: true };
      });
    },
    async verifyOtp(email, code) {
      return enqueue(async function () {
        const verified = server.verifyOtp(email, code);
        if (!verified.ok) throw new Error('验证码不正确');
        await persist();
        return {
          accessToken: verified.accessToken,
          email: verified.user.email,
          userId: verified.user.id,
          created: verified.created
        };
      });
    },
    async push(events) {
      return enqueue(async function () {
        const result = await server.push(await token(), { events: events });
        await persist();
        if (result && result.error) throw new Error(result.error);
        return { ackedIds: (result && result.ackedIds) || [] };
      });
    },
    async pull(query) {
      return enqueue(async function () {
        const result = server.pull(await token(), { after: query && query.after, limit: query && query.limit });
        if (result && result.error) throw new Error(result.error);
        return { events: result.events, nextCursor: result.nextCursor, hasMore: result.hasMore };
      });
    },
    async preview(snapshot, deviceToken) {
      return enqueue(async function () {
        return server.preview(await token(), { snapshot: snapshot, deviceToken: deviceToken });
      });
    },
    async confirm(snapshot, deviceToken) {
      return enqueue(async function () {
        const result = await server.confirm(await token(), { snapshot: snapshot, deviceToken: deviceToken });
        await persist();
        return result;
      });
    },
    debug() { return debugOf(server); },
    async reset() {
      return enqueue(async function () {
        server = createAccountServer({ now: clock, fixedCode: FIXED_CODE });
        await storage.clear();
      });
    }
  };
}
