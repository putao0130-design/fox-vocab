// Optional account sync. Does not replace pairing. Demo mode (?demoAccount=1)
// paints sample OTP and preview UI and does not call the network.
import { randomId } from './account-id.mjs?v=1';
import { createAccountSync } from './account-sync.mjs?v=1';
import { createAccountStore } from './account-store.mjs?v=1';
import { createLocalMockApi, createSupabaseAccountApi, createSupabaseEmailOtp } from './account-api.mjs?v=2';
import { createAccountLoop, bindAccountSync } from './account-loop.mjs?v=1';
import { createAccountController } from './account-controller.mjs?v=4';
import { mountAccountPanel } from './account-ui.mjs?v=4';

const SESSION_KEY = 'foxVocab.account.v1';
const DEVICE_KEY = 'foxVocab.accountDevice';

function cfg() {
  const c = globalThis.DOGVERB_SYNC_CONFIG;
  if (!c || !c.url || !c.anonKey) return null;
  if (String(c.anonKey).indexOf('PASTE_') === 0) return null;
  return c;
}

function demoMode() {
  try { return new URLSearchParams(location.search).get('demoAccount') === '1'; }
  catch (e) { return false; }
}

function testMode() {
  try { return new URLSearchParams(location.search).get('accountTest') === '1'; }
  catch (e) { return false; }
}

function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = randomId();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch (e) { return 'local'; }
}

function readSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
  catch (e) { return null; }
}

function writeSession(sess) {
  try {
    if (!sess) localStorage.removeItem(SESSION_KEY);
    else localStorage.setItem(SESSION_KEY, JSON.stringify({
      accessToken: sess.accessToken,
      refreshToken: sess.refreshToken || '',
      email: sess.email || '',
      userId: sess.userId
    }));
  } catch (e) { /* private mode: the login lasts for this page only */ }
}

async function readDeviceToken() {
  if (!globalThis.indexedDB || !indexedDB.databases) return '';
  try {
    const list = await indexedDB.databases();
    if (!list.some(function (db) { return db && db.name === 'dogverb-sync'; })) return '';
    const db = await new Promise(function (resolve, reject) {
      const req = indexedDB.open('dogverb-sync');
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    try {
      if (!db.objectStoreNames.contains('kv')) return '';
      const value = await new Promise(function (resolve, reject) {
        const tx = db.transaction('kv', 'readonly');
        const req = tx.objectStore('kv').get('device');
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
      return (value && (value.refreshToken || value.accessToken)) || '';
    } finally { db.close(); }
  } catch (e) { return ''; }
}

function readState() {
  if (typeof globalThis.__dogverbReadState === 'function') return globalThis.__dogverbReadState();
  return null;
}

function sessionWatch(controller) {
  const watchers = [];
  return {
    currentSession: function () { return controller.session(); },
    watchSession: function (fn) { watchers.push(fn); fn(); },
    sessionEmail: function () {
      const sess = controller.session();
      return sess && sess.email || '';
    },
    notify: function () { watchers.forEach(function (fn) { try { fn(); } catch (e) { /* panel may be gone */ } }); }
  };
}

function attach(hooks) {
  const run = function () { mountAccountPanel(document, hooks); };
  const app = globalThis.DogverbAppSync;
  if (app && typeof app.mount === 'function' && !app.mount.__accountWrapped) {
    const orig = app.mount;
    const wrapped = function () { const out = orig.apply(this, arguments); run(); return out; };
    wrapped.__accountWrapped = true;
    app.mount = wrapped;
  }
  if (document.getElementById('sync-slot')) run();
}

function bootDemo() {
  attach({
    demo: true,
    session: null,
    async requestOtp() { return { sent: false, demo: true }; },
    async verifyOtp() { throw new Error('示例模式不会登录'); },
    async logout() {},
    async preview() { return null; },
    async confirm() { return null; }
  });
}

function bootTest() {
  const base = location.origin + '/__account-mock';
  const bannedHost = ['supabase', 'co'].join('.');
  if (base.toLowerCase().indexOf(bannedHost) !== -1) throw new Error('本地测试不能连接 Supabase');
  let accessToken = '';
  let deviceToken = '';
  const local = createLocalMockApi({
    base: base,
    getToken: function () { return accessToken; }
  });
  const deps = {
    deviceId: deviceId(),
    createStore: createAccountStore,
    api: local,
    loop: null,
    triggers: null,
    backup: function () {
      const prep = globalThis.VocabSyncPrep;
      if (!prep) return { ok: false, aborted: true };
      const storage = {
        getItem: function (k) { return localStorage.getItem(k); },
        setItem: function (k, v) { localStorage.setItem(k, v); },
        removeItem: function (k) { localStorage.removeItem(k); }
      };
      const result = prep.commitPrecloudBackup(storage);
      if (prep.precloudBackupWriteFailed(result)) return { ok: false, aborted: true, reason: result && result.reason };
      return result;
    },
    newId: function () { return randomId(); },
    onSession: function (sess) {
      accessToken = sess ? sess.accessToken : '';
      writeSession(sess);
    }
  };
  const controller = createAccountController(deps);
  const engine = createAccountSync({
    store: {
      pending: function (n) { const box = controller.store(); return box ? box.pending(n) : Promise.resolve([]); },
      ack: function (ids) { const box = controller.store(); return box ? box.ack(ids) : Promise.resolve({ removed: 0 }); },
      cursor: function () { const box = controller.store(); return box ? box.cursor() : Promise.resolve(0); },
      applyPage: function (page) { const box = controller.store(); if (!box) throw new Error('未登录'); return box.applyPage(page); }
    },
    api: {
      push: function (events) {
        if (!controller.token()) throw new Error('未登录');
        return local.push(events);
      },
      pull: function (query) {
        if (!controller.token()) return Promise.resolve({ events: [], nextCursor: (query && query.after) || 0, hasMore: false });
        return local.pull(query);
      }
    }
  });
  const loop = createAccountLoop({
    sync: engine,
    setTimer: function (fn, ms) { return setTimeout(fn, ms); },
    clearTimer: function (id) { clearTimeout(id); }
  });
  deps.loop = loop;
  const bag = controller;
  const triggers = bindAccountSync({ loop: loop, documentRef: document, windowRef: window });
  deps.triggers = triggers;
  const watch = sessionWatch(bag);
  local.bootstrap().then(function (info) {
    deviceToken = (info && info.deviceToken) || '';
    try { localStorage.setItem('foxVocab.accountTestDevice', deviceToken); } catch (e) { /* ignore */ }
    const saved = readSession();
    if (saved && saved.accessToken && saved.userId) {
      accessToken = saved.accessToken;
      return bag.restore(saved, readState()).then(function () { watch.notify(); return triggers.onStartup(true); });
    }
    return null;
  }).catch(function () {});
  const prevSave = globalThis.__dogverbAfterSave;
  globalThis.__dogverbAfterSave = function (state) {
    if (typeof prevSave === 'function') prevSave(state);
    bag.onLocalSave(state);
  };
  attach({
    demo: false,
    testMode: true,
    session: null,
    currentSession: watch.currentSession,
    watchSession: watch.watchSession,
    sessionEmail: watch.sessionEmail,
    requestOtp: function (email) { return local.requestOtp(email); },
    verifyOtp: async function (email, code) {
      const sess = await local.verifyOtp(email, code);
      await bag.login(sess, readState());
      return sess;
    },
    logout: function () { return bag.logout(); },
    preview: function () { return bag.preview(readState(), deviceToken); },
    confirm: async function () {
      const result = await bag.confirm(readState(), deviceToken);
      if (result && result.applied) {
        const pulled = await loop.kick();
        await bag.afterSync(pulled, readState, globalThis.__dogverbApplyRemote, localStorage.getItem('foxVocab.syncOn') === '1');
      }
      return result;
    }
  });
}

function bootLive() {
  const config = cfg();
  let accessToken = '';
  const otp = config ? createSupabaseEmailOtp({ url: config.url, anonKey: config.anonKey }) : null;
  const api = config ? createSupabaseAccountApi({
    url: config.url,
    anonKey: config.anonKey,
    getToken: function () { return accessToken; },
    onUnauthorized: async function () {
      const saved = readSession();
      if (!otp || !saved || !saved.refreshToken) return false;
      const next = await otp.refresh(saved.refreshToken);
      accessToken = next.accessToken;
      writeSession(next);
      return true;
    }
  }) : null;
  const bag = {
    deviceId: deviceId(),
    createStore: createAccountStore,
    api: api || { async preview() { return { ok: false, error: 'not-configured', wrote: false }; }, async confirm() { return { ok: false, error: 'not-configured', wrote: false }; } },
    loop: null,
    triggers: null,
    backup: function () {
      const prep = globalThis.VocabSyncPrep;
      if (!prep) return { ok: false, aborted: true };
      const storage = {
        getItem: function (k) { return localStorage.getItem(k); },
        setItem: function (k, v) { localStorage.setItem(k, v); },
        removeItem: function (k) { localStorage.removeItem(k); }
      };
      const result = prep.commitPrecloudBackup(storage);
      if (prep.precloudBackupWriteFailed(result)) return { ok: false, aborted: true, reason: result && result.reason };
      return result;
    },
    newId: function () { return randomId(); },
    onSession: function (sess) {
      accessToken = sess ? sess.accessToken : '';
      writeSession(sess);
    }
  };
  const controller = createAccountController(bag);
  const engine = createAccountSync({
    store: {
      pending: function (n) { const box = controller.store(); return box ? box.pending(n) : Promise.resolve([]); },
      ack: function (ids) { const box = controller.store(); return box ? box.ack(ids) : Promise.resolve({ removed: 0 }); },
      cursor: function () { const box = controller.store(); return box ? box.cursor() : Promise.resolve(0); },
      applyPage: function (page) { const box = controller.store(); if (!box) throw new Error('未登录'); return box.applyPage(page); }
    },
    api: {
      push: function (events) {
        if (!controller.token() || !api) throw new Error('账号同步还没接通');
        return api.push(events);
      },
      pull: function (query) {
        if (!controller.token() || !api) return Promise.resolve({ events: [], nextCursor: (query && query.after) || 0, hasMore: false });
        return api.pull(query);
      }
    }
  });
  const loop = createAccountLoop({
    sync: engine,
    setTimer: function (fn, ms) { return setTimeout(fn, ms); },
    clearTimer: function (id) { clearTimeout(id); }
  });
  bag.loop = loop;
  const triggers = bindAccountSync({ loop: loop, documentRef: document, windowRef: window });
  bag.triggers = triggers;
  const watch = sessionWatch(controller);
  const saved = readSession();
  if (saved && saved.accessToken && saved.userId) {
    accessToken = saved.accessToken;
    controller.restore(saved, readState()).then(function () { watch.notify(); return triggers.onStartup(true); }).catch(function () {});
  }
  const prevSave = globalThis.__dogverbAfterSave;
  globalThis.__dogverbAfterSave = function (state) {
    if (typeof prevSave === 'function') prevSave(state);
    controller.onLocalSave(state);
  };
  attach({
    demo: false,
    session: saved && saved.email ? saved : null,
    currentSession: watch.currentSession,
    watchSession: watch.watchSession,
    sessionEmail: watch.sessionEmail,
    requestOtp: function (email) {
      if (!otp) throw new Error('账号同步还没接通');
      return otp.request(email);
    },
    verifyOtp: async function (email, code) {
      if (!otp) throw new Error('账号同步还没接通');
      const sess = await otp.verify(email, code);
      await controller.login(sess, readState());
      return sess;
    },
    logout: function () { return controller.logout(); },
    preview: async function () {
      const result = await controller.preview(readState(), await readDeviceToken());
      return result;
    },
    confirm: async function () {
      const result = await controller.confirm(readState(), await readDeviceToken());
      if (result && result.applied) {
        const pulled = await loop.kick();
        await controller.afterSync(pulled, readState, globalThis.__dogverbApplyRemote, localStorage.getItem('foxVocab.syncOn') === '1');
      }
      return result;
    }
  });
}

if (testMode()) bootTest();
else if (demoMode()) bootDemo();
else bootLive();
