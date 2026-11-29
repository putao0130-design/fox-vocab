// Two cases that must hold on d290d1dd product code:
// 1) HTTP-success push rows with reason settings-rev-conflict must stay in the outbox
//    and show 「有 1 条没写上」.
// 2) finishRemoteApply of a cloud 6/5 snapshot over a local 4/3 host with an empty
//    outbox must leave the host at 6/5.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const adapter = require('../supabase/client-adapter.js');

const ROOT = path.join(__dirname, '..');
const KEY = 'foxVocab.v2';
const ON = 'foxVocab.syncOn';
const BASE = 'foxVocab.syncBase';
const OUT = 'foxVocab.syncOutbox';
const BOOK = 'ielts-toefl-core';
const PROJECT_URL = adapter.PROJECT_URL;
const FAKE_ANON = 'anon-public-test-key-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';

function card(last, reps) {
  return { due: last + 86400000, stability: 2, difficulty: 5, reps: reps, lapses: 0, state: 2, last_review: last, learnedAt: last, mastered: false, masteredAt: null };
}
function memoryLocalStorage() {
  const m = Object.create(null);
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
    setItem: function (k, v) { m[k] = String(v); },
    removeItem: function (k) { delete m[k]; }
  };
}
function el(tag, id, parent) {
  return {
    tagName: String(tag).toUpperCase(), nodeType: 1, id: id || '', value: '',
    textContent: '', innerHTML: '', className: '', style: {}, parentNode: parent || null,
    onclick: null, addEventListener: function () {}, blur: function () {},
    closest: function () { return null; }
  };
}
function cardCount(state) {
  let n = 0;
  Object.keys((state && state.books) || {}).forEach(function (id) {
    n += Object.keys((state.books[id] && state.books[id].cards) || {}).length;
  });
  return n;
}
function studyDayCount(state) {
  return ((state && state.studyDays) || []).length;
}
function hostLocalFourThree() {
  return {
    v: 2, bookId: BOOK, settings: { dailyNew: 20, autoPlay: true, bookId: BOOK },
    books: { [BOOK]: { cards: { analyse: card(2000, 1), approach: card(2001, 1), area: card(2002, 1), assess: card(2003, 1) }, sentences: [], extra: [], today: [] } },
    customBooks: [],
    days: {
      '2026-11-20': { new: 1, review: 0, correct: 1, wrong: 0 },
      '2026-11-22': { new: 1, review: 0, correct: 1, wrong: 0 },
      '2026-11-24': { new: 1, review: 0, correct: 1, wrong: 0 }
    },
    studyDays: ['2026-11-20', '2026-11-22', '2026-11-24'],
    fox: { food: 4, xp: 4, fed: 0, name: 'SeedA' }
  };
}
function cloudSixFive() {
  const books = { [BOOK]: { cards: {}, sentences: [], extra: [], today: [] } };
  const days = {};
  const studyDays = [];
  ['analyse', 'approach', 'area', 'assess', 'economy', 'environment'].forEach(function (word, i) {
    books[BOOK].cards[word] = card(2000 + i, 1);
  });
  ['2026-11-18', '2026-11-19', '2026-11-20', '2026-11-22', '2026-11-24'].forEach(function (day) {
    days[day] = { day: day, zone: 'device-local', new: 1, review: 0, correct: 1, wrong: 0 };
    studyDays.push({ day: day, zone: 'device-local', source: 'test' });
  });
  return {
    v: 2, bookId: BOOK, settings: { dailyNew: 20, autoPlay: true, bookId: BOOK, settingsRev: 1 },
    settingsRev: 1, books: books, customBooks: [], days: days, studyDays: studyDays,
    fox: { food: 6, xp: 6, fed: 0, name: 'SeedA' }
  };
}
function boot(opts) {
  opts = opts || {};
  const prep = require('../sync-prep.js');
  const localStorage = memoryLocalStorage();
  let S = JSON.parse(JSON.stringify(opts.state || hostLocalFourThree()));
  localStorage.setItem(KEY, JSON.stringify(S));
  if (opts.syncOn) localStorage.setItem(ON, '1');
  if (opts.outbox) localStorage.setItem(OUT, JSON.stringify(opts.outbox));
  const slot = el('div', 'sync-slot');
  const ids = {
    'sync-slot': slot,
    'syncstatus': el('div', 'syncstatus', slot),
    'sync-preview': el('div', 'sync-preview', slot),
    'sync-enable': el('button', 'sync-enable', slot),
    'sync-go': el('button', 'sync-go', slot),
    'sync-secret': el('input', 'sync-secret', slot),
    'sync-hid': el('button', 'sync-hid', slot),
    'sync-code': el('input', 'sync-code', slot),
    'sync-join': el('input', 'sync-join', slot),
    'sync-submit': el('button', 'sync-submit', slot),
    'sync-recover': el('input', 'sync-recover', slot),
    'sync-recover-go': el('button', 'sync-recover-go', slot),
    'sync-pending': el('div', 'sync-pending', slot)
  };
  const body = el('body', '');
  body.tagName = 'BODY';
  const listeners = {};
  const timeouts = [];
  let tid = 0;
  const pushImpl = opts.pushEvents || async function (session, events) {
    return { results: (events || []).map(function (ev) { return { id: ev.id, consumed: true, reason: null }; }) };
  };
  const backend = {
    accessExpired: function (session) {
      if (!session || !session.accessToken) return true;
      if (!session.accessExpires) return false;
      return Date.now() >= session.accessExpires - 15000;
    },
    refreshSession: async function (session) {
      session.accessToken = 'fresh-access';
      session.refreshToken = 'fresh-refresh';
      session.accessExpires = Date.now() + 5 * 60 * 1000;
      return session;
    },
    resume: async function () {
      return {
        accessToken: 'resumed-access', refreshToken: 'resumed-refresh',
        accessExpires: Date.now() + 5 * 60 * 1000, spaceId: 'space', deviceId: 'dev', role: 'member'
      };
    },
    pull: async function () { return { state: JSON.parse(JSON.stringify(opts.remote || cloudSixFive())) }; },
    pushEvents: async function (session, events) { return pushImpl(session, events); },
    mintPairing: async function () { return { payload: 'TEST-PAYLOAD-NOT-A-REAL-CODE' }; },
    pendingPairings: async function () { return { pending: [] }; },
    resumePendingPairing: async function () { return null; },
    clearPendingPairing: async function () {}
  };
  const document = {
    body: body,
    visibilityState: 'visible',
    get activeElement() { return body; },
    getElementById: function (id) { return ids[id] || null; },
    addEventListener: function (type, fn) { (listeners[type] = listeners[type] || []).push(fn); }
  };
  const ctx = {
    console: console,
    Date: Date, JSON: JSON, Object: Object, Array: Array, Number: Number,
    String: String, Math: Math, Error: Error, Boolean: Boolean, Promise: Promise,
    parseInt: parseInt, isFinite: isFinite, NaN: NaN, undefined: undefined,
    crypto: crypto,
    setTimeout: function (fn, ms) { const id = ++tid; timeouts.push({ id: id, fn: fn, ms: ms }); return id; },
    clearTimeout: function (id) { for (let i = timeouts.length - 1; i >= 0; i--) if (timeouts[i].id === id) timeouts.splice(i, 1); },
    setInterval: function () { return ++tid; },
    clearInterval: function () {},
    localStorage: localStorage,
    document: document,
    VocabSyncPrep: prep,
    DogverbSync: { idbStorage: function () { return { get: async function () { return null; }, set: async function () {} }; } },
    DogverbSupabase: { disabled: function () { return false; }, bind: function () { return backend; } },
    DOGVERB_SYNC_CONFIG: { url: PROJECT_URL, anonKey: FAKE_ANON }
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  ctx.__dogverbReadState = function () { return JSON.parse(JSON.stringify(S)); };
  ctx.__dogverbApplyRemote = function (next) {
    S = JSON.parse(JSON.stringify(next));
    localStorage.setItem(KEY, JSON.stringify(S));
    return { applied: true };
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'sync-app.js'), 'utf8'), ctx, { filename: 'sync-app.js' });
  return {
    ctx: ctx, ids: ids, localStorage: localStorage,
    get state() { return S; }
  };
}

async function testSettingsRevConflictDoesNotClearOutbox() {
  const event = { id: 'commit-1', type: 'commit', ops: [{ kind: 'fox', food: 1 }] };
  const env = boot({
    syncOn: true,
    state: hostLocalFourThree(),
    outbox: [event],
    pushEvents: async function (session, events) {
      return {
        results: (events || []).map(function (ev) {
          return { id: ev.id, consumed: false, reason: 'settings-rev-conflict' };
        })
      };
    }
  });
  const res = await env.ctx.DogverbAppSync.flush();
  assert.ok(res && !res.error && !res.offline, 'push HTTP layer must be treated as accepted');
  const box = JSON.parse(env.localStorage.getItem(OUT) || '[]');
  assert.strictEqual(box.length, 1, 'the conflicted event must stay in the outbox');
  assert.strictEqual(box[0].id, 'commit-1');
  const status = env.ctx.DogverbAppSync.status();
  assert.ok(String(status.statusText).indexOf('有 1 条没写上') !== -1, 'statusText must show 有 1 条没写上, got: ' + status.statusText);
  assert.ok(String(env.ids.syncstatus.textContent).indexOf('有 1 条没写上') !== -1, 'UI #syncstatus must show 有 1 条没写上, got: ' + env.ids.syncstatus.textContent);
}

async function testFinishRemoteApplyPromotesHostToSixFive() {
  const env = boot({
    syncOn: true,
    state: hostLocalFourThree(),
    remote: cloudSixFive()
  });
  assert.strictEqual(JSON.parse(env.localStorage.getItem(OUT) || '[]').length, 0, 'local outbox must start empty');
  assert.strictEqual(cardCount(env.state), 4);
  assert.strictEqual(studyDayCount(env.state), 3);
  const applied = env.ctx.DogverbAppSync.finishRemoteApply({ state: cloudSixFive() }, '已连接');
  assert.strictEqual(applied && applied.applied, true, 'finishRemoteApply must apply the cloud snapshot');
  assert.strictEqual(cardCount(env.state), 6, 'host 已学 must become 6, got ' + cardCount(env.state));
  assert.strictEqual(studyDayCount(env.state), 5, 'host 打卡 must become 5, got ' + studyDayCount(env.state));
}


async function testFlushEmptyResultsDoesNotClearOutbox() {
  const event = { id: 'commit-1', type: 'commit', ops: [{ kind: 'fox', food: 1 }] };
  const env = boot({
    syncOn: true,
    state: hostLocalFourThree(),
    outbox: [event],
    pushEvents: async function () {
      return { ok: true, results: [] };
    }
  });
  const res = await env.ctx.DogverbAppSync.flush();
  assert.ok(res && res.ok === true && !res.error && !res.offline, 'push HTTP layer must be treated as accepted');
  const box = JSON.parse(env.localStorage.getItem(OUT) || '[]');
  assert.strictEqual(box.length, 1, 'empty results must not clear the outbox');
  assert.strictEqual(box[0].id, 'commit-1');
  const status = env.ctx.DogverbAppSync.status();
  assert.ok(String(status.statusText).indexOf('服务端未回执') !== -1, 'statusText must contain 服务端未回执, got: ' + status.statusText);
  assert.ok(String(env.ids.syncstatus.textContent).indexOf('服务端未回执') !== -1, 'UI #syncstatus must contain 服务端未回执, got: ' + env.ids.syncstatus.textContent);
}


async function testFlushConsumedFalseDoesNotClearOutbox() {
  const event = { id: 'commit-1', type: 'commit', ops: [{ kind: 'fox', food: 1 }] };
  const env = boot({
    syncOn: true,
    state: hostLocalFourThree(),
    outbox: [event],
    pushEvents: async function (session, events) {
      return {
        ok: true,
        results: (events || []).map(function (ev) {
          return { id: ev.id, consumed: false };
        })
      };
    }
  });
  const res = await env.ctx.DogverbAppSync.flush();
  assert.ok(res && res.ok === true && !res.error && !res.offline, 'push HTTP layer must be treated as accepted');
  const box = JSON.parse(env.localStorage.getItem(OUT) || '[]');
  assert.strictEqual(box.length, 1, 'consumed:false must not clear the outbox');
  assert.strictEqual(box[0].id, 'commit-1');
}


async function testSameSpaceDevicesDoNotShareEventIds() {
  function enqueueOnFreshDevice() {
    const state = hostLocalFourThree();
    const env = boot({ syncOn: true, state: state });
    env.localStorage.setItem(BASE, JSON.stringify(state));
    const next = JSON.parse(JSON.stringify(state));
    next.fox = Object.assign({}, next.fox, { food: (next.fox.food || 0) + 1 });
    env.ctx.__dogverbAfterSave(next);
    const box = JSON.parse(env.localStorage.getItem(OUT) || '[]');
    assert.strictEqual(box.length, 1, 'one event must be enqueued');
    return box[0];
  }
  const a = enqueueOnFreshDevice();
  const b = enqueueOnFreshDevice();
  assert.notStrictEqual(a.id, b.id, 'two devices in the same space must not produce the same event id');
  assert.strictEqual(typeof a.seq, 'number', 'seq must be a payload field');
  assert.strictEqual(typeof b.seq, 'number', 'seq must be a payload field');
  assert.notStrictEqual(a.id, 'commit-' + a.seq, 'seq must not be concatenated into the event id');
  assert.notStrictEqual(b.id, 'commit-' + b.seq, 'seq must not be concatenated into the event id');
}

(async function main() {
  const cases = [
    ['testSettingsRevConflictDoesNotClearOutbox', testSettingsRevConflictDoesNotClearOutbox],
    ['testFinishRemoteApplyPromotesHostToSixFive', testFinishRemoteApplyPromotesHostToSixFive],
    ['testFlushEmptyResultsDoesNotClearOutbox', testFlushEmptyResultsDoesNotClearOutbox],
    ['testFlushConsumedFalseDoesNotClearOutbox', testFlushConsumedFalseDoesNotClearOutbox],
    ['testSameSpaceDevicesDoNotShareEventIds', testSameSpaceDevicesDoNotShareEventIds]
  ];
  let failed = 0;
  for (let i = 0; i < cases.length; i++) {
    const name = cases[i][0];
    try {
      await cases[i][1]();
      console.log('GREEN ' + name);
    } catch (err) {
      failed += 1;
      console.log('RED ' + name);
      console.error(err && err.message);
      if (err && err.stack) console.error(err.stack);
    }
  }
  if (failed) process.exit(1);
  console.log('ok ' + module.filename);
})().catch(function (err) {
  console.error(err && err.stack || err);
  process.exit(1);
});
