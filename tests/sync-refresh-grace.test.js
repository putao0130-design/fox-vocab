// Focused checks for refresh-grace client pieces: persist verify, ensureSession
// single-flight, and flushOnce unauthorized re-ensure + one push retry.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const adapter = require('../supabase/client-adapter.js');

const ROOT = path.join(__dirname, '..');
const KEY = 'foxVocab.v2';
const ON = 'foxVocab.syncOn';
const OUT = 'foxVocab.syncOutbox';
const BOOK = 'ielts-toefl-core';
const FAKE_ANON = 'anon-public-test-key-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
const PROJECT_URL = adapter.PROJECT_URL;

function memoryLocalStorage() {
  const m = Object.create(null);
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
    setItem: function (k, v) { m[k] = String(v); },
    removeItem: function (k) { delete m[k]; }
  };
}
function el(tag, id) {
  return {
    tagName: String(tag).toUpperCase(), nodeType: 1, id: id || '', value: '',
    textContent: '', innerHTML: '', className: '', style: {}, parentNode: null,
    onclick: null, addEventListener: function () {}, closest: function () { return null; }
  };
}

(async function main() {
  const clientSrc = fs.readFileSync(path.join(ROOT, 'sync-client.js'), 'utf8');
  assert.ok(clientSrc.includes('persist-verify-failed'));
  assert.ok(/for \(let attempt = 0; attempt < 3; attempt\+\+\)/.test(clientSrc));

  const appSrc = fs.readFileSync(path.join(ROOT, 'sync-app.js'), 'utf8');
  assert.ok(appSrc.includes('let sessionInflight = null;'));
  assert.ok(appSrc.includes('if (sessionInflight) return sessionInflight;'));
  assert.ok(appSrc.includes('_retriedUnauthorized'));
  assert.ok(appSrc.includes("同步失败(' + ((e && e.data && e.data.error) || (e && e.status) || 'network') + ')'"));

  // Behavioral persist loop matching sync-client.js
  async function persistLike(session) {
    const device = {
      server: session.server, spaceId: session.spaceId, deviceId: session.deviceId, role: session.role,
      refreshToken: session.refreshToken, publicJwk: session.publicJwk, fingerprint: session.fingerprint,
      privateKey: session.privateKey
    };
    let last = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      await session.storage.set('device', device);
      last = await session.storage.get('device');
      if (last && last.refreshToken === session.refreshToken) return;
    }
    throw new Error('persist-verify-failed');
  }
  let writes = 0;
  let store = null;
  const flaky = {
    async get(key) {
      if (key !== 'device') return null;
      return { refreshToken: 'wrong' };
    },
    async set(key, val) {
      if (key === 'device') { writes += 1; store = val; }
    }
  };
  await assert.rejects(async function () {
    await persistLike({
      storage: flaky, refreshToken: 'tok-a', server: 's', spaceId: '1', deviceId: 'd',
      role: 'original', publicJwk: {}, fingerprint: 'f', privateKey: {}
    });
  }, /persist-verify-failed/);
  assert.strictEqual(writes, 3);

  writes = 0; store = null;
  const okStore = {
    async get(key) { return key === 'device' ? store : null; },
    async set(key, val) { if (key === 'device') { writes += 1; store = val; } }
  };
  await persistLike({
    storage: okStore, refreshToken: 'tok-b', server: 's', spaceId: '1', deviceId: 'd',
    role: 'original', publicJwk: {}, fingerprint: 'f', privateKey: {}
  });
  assert.strictEqual(writes, 1);
  assert.strictEqual(store.refreshToken, 'tok-b');

  // flushOnce unauthorized -> clear session, ensureSession, retry pushEvents once
  const prep = require('../sync-prep.js');
  const localStorage = memoryLocalStorage();
  const S = {
    v: 2, bookId: BOOK, settings: { dailyNew: 20, autoPlay: true },
    books: { [BOOK]: { cards: {}, sentences: [], extra: [], today: [] } },
    customBooks: [], days: {}, studyDays: [], fox: { food: 0, xp: 0, fed: 0, name: '豆豆' }
  };
  localStorage.setItem(KEY, JSON.stringify(S));
  localStorage.setItem(ON, '1');
  localStorage.setItem(OUT, JSON.stringify([{ id: 'evt-unauth-1', type: 'commit', ops: [] }]));

  const ids = {
    syncstatus: el('div', 'syncstatus'),
    syncerror: el('div', 'syncerror'),
    'sync-slot': el('div', 'sync-slot'),
    'sync-join': el('input', 'sync-join'),
    'sync-recover': el('input', 'sync-recover'),
    'sync-code': el('input', 'sync-code'),
    'sync-secret': el('input', 'sync-secret'),
    'sync-submit': el('button', 'sync-submit'),
    'sync-recover-go': el('button', 'sync-recover-go'),
    'sync-hid': el('button', 'sync-hid'),
    'sync-pending': el('div', 'sync-pending')
  };
  let pushCount = 0;
  let resumeCount = 0;
  const backend = {
    accessExpired: function () { return false; },
    refreshSession: async function (session) { return session; },
    resume: async function () {
      resumeCount += 1;
      return {
        accessToken: 'access-' + resumeCount, refreshToken: 'refresh-' + resumeCount,
        accessExpires: Date.now() + 60000, spaceId: 'space', deviceId: 'dev', role: 'original'
      };
    },
    pushEvents: async function (session, events) {
      pushCount += 1;
      if (pushCount === 1) {
        const err = new Error('unauthorized');
        err.data = { error: 'unauthorized' };
        err.status = 401;
        throw err;
      }
      return { results: (events || []).map(function (ev) { return { id: ev.id, consumed: true, reason: null }; }) };
    },
    pull: async function () { return { state: S, spaceId: 'space' }; },
    mintPairing: async function () { return { payload: 'x' }; },
    pendingPairings: async function () { return { pending: [] }; }
  };
  const document = {
    body: el('body'),
    activeElement: null,
    getElementById: function (id) { return ids[id] || null; },
    addEventListener: function () {}
  };
  const ctx = {
    console: console, Date: Date, JSON: JSON, Object: Object, Array: Array, Number: Number,
    String: String, Math: Math, Error: Error, Boolean: Boolean, Promise: Promise,
    parseInt: parseInt, isFinite: isFinite, NaN: NaN, undefined: undefined,
    crypto: crypto, TextEncoder: TextEncoder,
    setTimeout: function (fn) { return 1; }, clearTimeout: function () {},
    setInterval: function () { return 1; }, clearInterval: function () {},
    localStorage: localStorage, document: document, VocabSyncPrep: prep,
    DogverbSync: { idbStorage: function () { return { get: async function () { return null; }, set: async function () {} }; } },
    DogverbSupabase: { disabled: function () { return false; }, bind: function () { return backend; } },
    DOGVERB_SYNC_CONFIG: { url: PROJECT_URL, anonKey: FAKE_ANON }
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  ctx.__dogverbReadState = function () { return JSON.parse(JSON.stringify(S)); };
  ctx.__dogverbApplyRemote = function (next) { S = JSON.parse(JSON.stringify(next)); localStorage.setItem(KEY, JSON.stringify(S)); return { applied: true }; };
  ctx.__dogverbFieldBusy = function () { return false; };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'sync-app.js'), 'utf8'), ctx, { filename: 'sync-app.js' });

  // Seed in-memory session so first push runs without resume; unauthorized then forces resume.
  await ctx.DogverbAppSync.ensureSession();
  assert.ok(resumeCount >= 1);
  const resumeBeforeRetry = resumeCount;
  pushCount = 0;
  localStorage.setItem(OUT, JSON.stringify([{ id: 'evt-unauth-1', type: 'commit', ops: [] }]));
  const res = await ctx.DogverbAppSync.flush();
  assert.ok(!res.error, 'flush should recover after unauthorized retry');
  assert.strictEqual(pushCount, 2, 'pushEvents called twice: fail then retry');
  assert.ok(resumeCount > resumeBeforeRetry, 'ensureSession re-run after unauthorized');
  assert.notStrictEqual(ctx.DogverbAppSync.status().errorText, '这台设备已退出同步');
  const out = JSON.parse(localStorage.getItem(OUT) || '[]');
  assert.strictEqual(out.length, 0, 'outbox cleared after successful retry');

  // Failure path: retry also unauthorized -> 同步失败(unauthorized)
  pushCount = 0;
  resumeCount = 0;
  localStorage.setItem(OUT, JSON.stringify([{ id: 'evt-unauth-2', type: 'commit', ops: [] }]));
  backend.pushEvents = async function () {
    pushCount += 1;
    const err = new Error('unauthorized');
    err.data = { error: 'unauthorized' };
    err.status = 401;
    throw err;
  };
  const fail = await ctx.DogverbAppSync.flush();
  assert.ok(fail.error);
  assert.strictEqual(ctx.DogverbAppSync.status().errorText, '同步失败(unauthorized)');
  assert.ok(pushCount >= 2, 'initial push + one unauthorized retry');

  // sessionInflight: concurrent ensureSession shares one resume
  let resumes = 0;
  let release;
  const gate = new Promise(function (resolve) { release = resolve; });
  backend.accessExpired = function () { return true; };
  backend.refreshSession = async function () { throw new Error('force-resume'); };
  backend.resume = async function () {
    resumes += 1;
    await gate;
    return {
      accessToken: 'shared-access', refreshToken: 'shared-refresh',
      accessExpires: Date.now() + 60000, spaceId: 'space', deviceId: 'dev', role: 'original'
    };
  };
  const p1 = ctx.DogverbAppSync.ensureSession();
  const p2 = ctx.DogverbAppSync.ensureSession();
  assert.strictEqual(p1, p2, 'ensureSession returns the same in-flight promise');
  release();
  const sessions = await Promise.all([p1, p2]);
  assert.ok(sessions[0]);
  assert.strictEqual(sessions[0], sessions[1], 'shared promise resolves to the same session value');
  assert.ok(resumes <= 1, 'at most one resume while gated');

  console.log('sync-refresh-grace tests ok');
})().catch(function (err) {
  console.error(err && err.stack || err);
  process.exit(1);
});
