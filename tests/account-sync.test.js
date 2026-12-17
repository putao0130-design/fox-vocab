// Acceptance tests for optional account sync.
// Uses the real account-sync.mjs core, a real IndexedDB store (fake-indexeddb),
// and a session-authenticated server. Sample data only. No network and no production database.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error(msg || 'check failed');
  passed += 1;
}

function card(iso, reps) {
  const last = Date.parse(iso);
  return { due: last + 86400000, stability: 2, difficulty: 5, reps: reps, lapses: 0, state: 2, last_review: last, scheduled_days: 1 };
}

function legacySnapshot() {
  return {
    v: 2, bookId: 'sample', settings: { dailyNew: 20, autoPlay: true },
    books: {
      sample: {
        cards: {
          analyse: card('2026-12-18T00:00:00Z', 4),
          meadow: card('2026-12-16T00:00:00Z', 1),
          orchard: card('2026-12-17T00:00:00Z', 2)
        },
        extra: [{ word: 'harbour', meaning: '港湾' }, { word: 'granite', meaning: '花岗岩' }],
        sentences: {}, today: []
      }
    },
    customBooks: [{ id: 'custom-travel', name: '旅游', words: [{ word: 'ticket', meaning: '票' }, { word: 'map', meaning: '地图' }, { word: 'inn', meaning: '客栈' }] }],
    days: {
      '2026-12-15': { new: 8, review: 5, correct: 12, wrong: 1 },
      '2026-12-18': { new: 6, review: 4, correct: 9, wrong: 1 },
      '2026-12-19': { new: 5, review: 3, correct: 7, wrong: 0 }
    },
    studyDays: ['2026-12-15', '2026-12-18', '2026-12-19'],
    fox: { food: 3, xp: 4, fed: 1, name: '小狗' }
  };
}

function dayEvent(id, day, neu) {
  return { id: id, type: 'study-day', day: day, new: neu, review: 2, correct: neu, wrong: 0, words: ['alpha-' + day, 'beta-' + day, 'gamma-' + day].slice(0, neu) };
}

async function login(server, email) {
  const sent = await server.requestOtp(email);
  check(sent.ok === true, 'otp requested');
  const code = server.debugCode(email);
  check(/^\d{6}$/.test(code), 'sample code stays on the test server');
  const verified = server.verifyOtp(email, code);
  check(verified.ok === true && verified.accessToken && verified.user.id, 'otp verified');
  return verified;
}

async function main() {
  const fake = await import('fake-indexeddb');
  globalThis.indexedDB = fake.indexedDB;
  globalThis.IDBKeyRange = fake.IDBKeyRange;
  const { createAccountSync } = await import('../account-sync.mjs');
  const { createAccountStore } = await import('../account-store.mjs');
  const { createAccountServer } = await import('../account-server.mjs');
  const { createSessionApi, createSupabaseAccountApi, createSupabaseEmailOtp, createLocalMockApi } = await import('../account-api.mjs');
  const { createAccountLoop, bindAccountSync } = await import('../account-loop.mjs');
  const { createAccountController } = await import('../account-controller.mjs');
  const { previewHtml, SAMPLE_PREVIEW } = await import('../account-ui.mjs');
  const { projectEvents, captureDelta } = await import('../account-migrate.mjs');
  const { randomId } = await import('../account-id.mjs');
  const { createBrowserAccountMock } = await import('../account-browser-mock.mjs');

  const core = fs.readFileSync(path.join(ROOT, 'account-sync.mjs'));
  check(crypto.createHash('sha256').update(core).digest('hex') === '81d54683a0815b98797b6e49d393709a3e2e9365813973026eccd0fa76eabf42', 'account-sync.mjs is unchanged');
  check(core.includes('if (!running) running = syncOnce()'), 'concurrent sync guard kept');
  check(core.includes('uploadError = error'), 'upload failure still falls through to download');

  const sql = fs.readFileSync(path.join(ROOT, 'supabase/migrations/002_dogverb_account_sync.sql'), 'utf8');
  check(sql.includes('auth.uid()'), 'SQL uses auth.uid()');
  check(sql.includes('ENABLE ROW LEVEL SECURITY') && sql.includes('FORCE ROW LEVEL SECURITY'), 'RLS forced');
  check(sql.includes('(SELECT auth.uid()) = user_id'), 'policies compare auth.uid()');
  check(!/p_user_id/i.test(sql), 'no client account-id parameter');
  check(sql.includes(" - 'userId'") && sql.includes('NEW.user_id := auth.uid()'), 'payload account ids are not trusted');
  const previewFn = sql.split('FUNCTION public.dogverb_account_preview')[1].split('$$;')[0];
  check(previewFn && !/insert into/i.test(previewFn), 'preview function does not insert');
  check(sql.includes('dogverb_space_owner') && sql.includes('space-already-bound'), 'one space can belong to only one account');
  const confirmFn = sql.split('FUNCTION public.dogverb_account_confirm')[1].split('$$;')[0];
  check(confirmFn.indexOf('claim_space') !== -1 && confirmFn.indexOf('claim_space') < confirmFn.indexOf('INSERT INTO public.dogverb_account_events'), 'the space claim is decided before any import');
  check(sql.includes('ON CONFLICT (user_id, event_id) DO NOTHING'), 'duplicate event ids do not insert twice');
  check(sql.includes('authorized_device'), 'bind requires a device token lookup');
  check(!/eyJ[A-Za-z0-9_-]{8,}\./.test(sql), 'migration has no jwt');

  // OTP creates once, then logs in. A later clock jump expires the code. No real waiting.
  let now = Date.UTC(2026, 11, 17, 1, 0, 0);
  const server = createAccountServer({ now: function () { return now; } });
  const first = await login(server, 'learner@example.com');
  check(first.created === true, 'first verification creates the account');
  const second = await login(server, 'learner@example.com');
  check(second.created === false && second.user.id === first.user.id, 'same email logs into the same account');
  await server.requestOtp('learner@example.com');
  const stale = server.debugCode('learner@example.com');
  now += 11 * 60 * 1000;
  check(server.verifyOtp('learner@example.com', stale).error === 'bad-code', 'expired code is rejected without waiting');
  now = Date.UTC(2026, 11, 17, 1, 0, 0);
  const other = await login(server, 'other@example.com');
  check(other.user.id !== first.user.id, 'a different email is a different account');

  const computer = createAccountStore({ userId: first.user.id, deviceId: 'computer' });
  const phone = createAccountStore({ userId: first.user.id, deviceId: 'phone' });
  check(await computer.cursor() === 0 && await phone.cursor() === 0, 'cursor starts at 0');

  const days = [
    dayEvent('day-2026-12-15', '2026-12-15', 3),
    dayEvent('day-2026-12-16', '2026-12-16', 2),
    dayEvent('day-2026-12-17', '2026-12-17', 1)
  ];
  await computer.commitLocal(days, { v: 2, days: {} });
  check((await computer.pending(10)).length === 3, 'three study days sit in the upload queue');

  server.maxPage = 1;
  const computerApi = createSessionApi(server, function () { return first.accessToken; });
  const phoneApi = createSessionApi(server, function () { return first.accessToken; });
  const computerSync = createAccountSync({ store: computer, api: computerApi });
  const phoneSync = createAccountSync({ store: phone, api: phoneApi });
  const uploaded = await computerSync.sync();
  check(!uploaded.uploadError && uploaded.received === 3, 'after the receipt the computer also stores the cloud page');
  check((await computer.pending(1)).length === 0, 'queue clears only after the receipt');
  check(server.eventsOf(first.accessToken).length === 3, 'three days are durable');
  check((await computer.learning()).days['2026-12-15'].new === 3, 'applying the uploaded page does not double the day');

  const caught = await phoneSync.sync();
  check(caught.received === 3, 'phone catches up in one sync');
  check(server.pullCalls >= 3, 'the sync loop pulls until the cursor is caught up');
  const phoneDays = (await phone.learning()).days;
  check(phoneDays['2026-12-15'].new === 3 && phoneDays['2026-12-16'].new === 2 && phoneDays['2026-12-17'].new === 1, 'three simulated days arrived intact');
  check(await phone.cursor() === 3, 'phone cursor is the last saved page');

  const beforeDup = JSON.stringify((await phone.learning()).days);
  const dup = await computerApi.push(days);
  check(dup.ackedIds.length === 3, 'a repeated upload is acknowledged');
  check(server.eventsOf(first.accessToken).length === 3, 'duplicate upload does not add rows');
  await phoneSync.sync();
  check(JSON.stringify((await phone.learning()).days) === beforeDup, 'duplicate upload does not double counts');

  // Interrupted pull: first page commits, the next request throws, the following sync resumes.
  const freshPhone = createAccountStore({ userId: first.user.id, deviceId: 'phone-2' });
  const resumeApi = createSessionApi(server, function () { return first.accessToken; });
  const resumeSync = createAccountSync({ store: freshPhone, api: resumeApi });
  server.pullCalls = 0;
  server.failPullOnCall = 2;
  server.maxPage = 1;
  let interrupted = false;
  try { await resumeSync.sync(); } catch (err) { interrupted = /中断|无效|拉取/.test(String(err && err.message)); }
  check(interrupted, 'a pull that breaks midway rejects this sync');
  check(await freshPhone.cursor() === 1, 'the cursor stays on the last committed page');
  check(Object.keys((await freshPhone.learning()).days).length === 1, 'only the saved page was applied');
  server.failPullOnCall = 0;
  const resumed = await resumeSync.sync();
  check(resumed.received === 2, 'the next sync continues after the saved cursor');
  check(Object.keys((await freshPhone.learning()).days).length === 3, 'resume does not drop the remaining days');
  check((await freshPhone.learning()).days['2026-12-15'].new === 3, 'the first day was not applied twice');

  // Upload failure must not block download. Backoff is scheduled from that result.
  const offline = createAccountStore({ userId: first.user.id, deviceId: 'phone-offline' });
  await offline.commitLocal([dayEvent('local-only', '2026-12-14', 1)], { v: 2 });
  server.failEveryPush = true;
  server.maxPage = 100;
  const timers = [];
  const loop = createAccountLoop({
    sync: createAccountSync({ store: offline, api: createSessionApi(server, function () { return first.accessToken; }) }),
    setTimer: function (fn, ms) { timers.push(ms); return timers.length; },
    clearTimer: function () {}
  });
  const failedUpload = await loop.kick();
  check(failedUpload.uploadError, 'upload error is reported');
  check(failedUpload.received === 3, 'download still runs after the upload failure');
  check((await offline.pending(5)).length === 1, 'the unacknowledged event stays queued');
  check(timers[0] === 1000, 'failure schedules a backoff retry');
  server.failEveryPush = false;

  // Two triggers share one in-flight sync.
  const concurrentStore = createAccountStore({ userId: first.user.id, deviceId: 'computer-2' });
  await concurrentStore.commitLocal([dayEvent('concurrent-day', '2026-12-13', 1)], { v: 2 });
  server.delayMs = 30;
  server.pushCalls = 0;
  const concurrent = createAccountSync({ store: concurrentStore, api: createSessionApi(server, function () { return first.accessToken; }) });
  const firstRun = concurrent.sync();
  const secondRun = concurrent.sync();
  check(firstRun === secondRun, 'a second sync joins the one already running');
  await firstRun;
  check(server.pushCalls === 1, 'overlapping triggers do not push twice');
  server.delayMs = 0;

  // Foreground and reconnect call the same kick.
  const doc = new EventTarget();
  doc.visibilityState = 'hidden';
  const win = new EventTarget();
  let kicks = 0;
  const triggers = bindAccountSync({
    loop: { kick: function () { kicks += 1; return Promise.resolve({ uploadError: null, remaining: false }); } },
    documentRef: doc,
    windowRef: win
  });
  doc.visibilityState = 'visible';
  doc.dispatchEvent(new Event('visibilitychange'));
  win.dispatchEvent(new Event('online'));
  await triggers.onLogin();
  check(kicks === 3, 'login, foreground, and reconnect each schedule sync');

  // Cursor mismatch is inside the transaction and does not apply a second time.
  await assert.rejects(freshPhone.applyPage({ expectedCursor: 0, nextCursor: 1, events: [dayEvent('nope', '2026-12-10', 1)] }), /游标不匹配/);
  check((await freshPhone.learning()).days['2026-12-10'] == null, 'a stale page does not write');
  const partial = createAccountStore({ userId: first.user.id, deviceId: 'partial' });
  await assert.rejects(partial.commitLocal([dayEvent('keep-me', '2026-12-11', 1), { id: '', type: 'study-day', day: '2026-12-11', new: 4 }], { v: 2 }));
  check((await partial.pending(10)).length === 0, 'a rejected batch does not leave a partial queue');

  // Isolation: the other account cannot read these rows, even if it sends this account's id.
  const stolen = await server.push(other.accessToken, {
    userId: first.user.id,
    events: [{ id: 'stolen', type: 'study-day', day: '2026-12-15', new: 9, userId: first.user.id }]
  });
  check(stolen.ackedIds.indexOf('stolen') >= 0, 'the event is stored for the session account');
  const seenByOwner = server.pull(first.accessToken, { after: 0, limit: 100, userId: other.user.id });
  check(!seenByOwner.events.some(function (event) { return event.id === 'stolen' || event.userId; }), 'the owner cannot see the other account, and no account id is returned');
  const seenByOther = server.pull(other.accessToken, { after: 0, limit: 100 });
  check(seenByOther.events.length === 1 && seenByOther.events[0].id === 'stolen', 'the writer only sees their own row');
  check(server.pull('', { after: 0, limit: 10 }).error === 'unauthorized', 'a missing session cannot read');

  // Legacy preview writes nothing. Conflicts stay put. Confirm is idempotent.
  const legacy = legacySnapshot();
  const legacyBefore = JSON.stringify(legacy);
  const device = await server.issueDevice({ role: 'original' });
  await server.push(first.accessToken, { events: [
    { id: 'card-analyse', type: 'card', bookId: 'sample', word: 'analyse', card: card('2026-12-18T00:00:00Z', 9) },
    { id: 'extra-harbour', type: 'extra', bookId: 'sample', entry: { word: 'harbour', meaning: '港口' } },
    { id: 'book-travel', type: 'custom-book', book: { id: 'custom-travel', name: '旅游', words: [
      { word: 'ticket', meaning: '票' }, { word: 'map', meaning: '地图' }, { word: 'inn', meaning: '客栈' }, { word: 'guide', meaning: '导游' }, { word: 'visa', meaning: '签证' }
    ] } },
    { id: 'day-conflict', type: 'study-day', day: '2026-12-15', new: 1, review: 0, correct: 1, wrong: 0 }
  ] });
  const writes = server.writeCount;
  const preview = await server.preview(first.accessToken, { snapshot: legacy, deviceToken: device.token, userId: 'do-not-trust' });
  check(preview.ok === true && preview.wrote === false, 'preview writes nothing');
  check(server.writeCount === writes, 'preview does not persist');
  check(JSON.stringify(legacy) === legacyBefore, 'legacy progress on the device is unchanged');
  const areas = preview.conflicts.map(function (row) { return row.area; });
  check(areas.indexOf('复习计划') >= 0 && areas.indexOf('生词') >= 0 && areas.indexOf('自建词书') >= 0 && areas.indexOf('每日记录') >= 0, 'conflicts cover schedule, new words, custom books, and days');
  check(preview.incoming.words >= 1 && preview.incoming.days === 2, 'only non-conflicting words and days are marked to import');
  const stranger = await server.preview(other.accessToken, { snapshot: legacy, deviceToken: 'not-a-device' });
  check(stranger.error === 'bind-not-allowed', 'login alone cannot bind the space');
  const noLogin = await server.preview('', { snapshot: legacy, deviceToken: device.token });
  check(noLogin.error === 'bind-not-allowed', 'a device that has not verified the account cannot bind');
  await server.revokeDevice(device.token);
  check((await server.preview(first.accessToken, { snapshot: legacy, deviceToken: device.token })).error === 'bind-not-allowed', 'a revoked device cannot bind');
  const member = await server.issueDevice({ role: 'member' });
  const memberPreview = await server.preview(first.accessToken, { snapshot: legacy, deviceToken: member.token });
  check(memberPreview.ok === true, 'a paired member of the space may preview');
  const bound = await server.confirm(first.accessToken, { snapshot: legacy, deviceToken: member.token, userId: other.user.id });
  check(bound.applied === true && bound.wrote === true, 'confirm binds once');
  const again = await server.confirm(first.accessToken, { snapshot: legacy, deviceToken: member.token });
  check(again.noop === true && again.applied === false && again.wrote === false, 'confirming again does not import twice');
  const aEventIds = server.eventsOf(first.accessToken).map(function (event) { return event.id; }).join(',');
  const bEventIds = server.eventsOf(other.accessToken).map(function (event) { return event.id; }).join(',');
  const pendingA = createAccountStore({ userId: first.user.id, deviceId: 'shared-phone' });
  await pendingA.commitLocal([dayEvent('a-only-pending', '2026-12-11', 1)], { v: 2, days: {} });
  const cross = await server.confirm(other.accessToken, {
    snapshot: legacy, deviceToken: member.token, userId: first.user.id, email: first.user.email
  });
  check(cross.error === 'space-already-bound' && cross.wrote === false && cross.applied === false, 'a second email is rejected');
  check(server.eventsOf(first.accessToken).map(function (event) { return event.id; }).join(',') === aEventIds, 'A is unchanged after the rejected bind');
  check(server.eventsOf(other.accessToken).map(function (event) { return event.id; }).join(',') === bEventIds, 'B is unchanged after the rejected bind');
  const pendingB = createAccountStore({ userId: other.user.id, deviceId: 'shared-phone' });
  check((await pendingB.pending(10)).length === 0, 'A pending events are not in B');
  check((await pendingA.pending(10)).some(function (event) { return event.id === 'a-only-pending'; }), 'A still has its own pending event');
  const view = projectEvents(server.eventsOf(first.accessToken));
  check(view.cards['sample\nanalyse'].card.reps === 9, 'the conflicting schedule was not overwritten');
  check(view.cards['sample\nmeadow'].card.reps === 1, 'a word that existed only on the device was kept');
  check(view.extras['sample\nharbour'].entry.meaning === '港口', 'the conflicting new-word gloss was not overwritten');
  check(view.books['custom-travel'].words.length === 5, 'the conflicting wordbook was not overwritten');
  check(view.days['2026-12-15'].new === 4, 'the conflicting day was not replaced; the earlier study events remain');
  check(view.days['2026-12-18'].new === 6 && view.days['2026-12-19'].new === 5, 'non-conflicting days were imported once');
  check(view.days['2026-12-16'].new === 2 && view.days['2026-12-17'].new === 1, 'the computer study days stayed as they were');
  check(JSON.stringify(legacy) === legacyBefore, 'confirm does not mutate the device snapshot');
  const otherView = projectEvents(server.eventsOf(other.accessToken));
  check(!otherView.cards['sample\nmeadow'], 'the other account cannot read the imported records');

  // Logged-out study does not open an account queue. A signed-in save enqueues a stable id.
  let backups = 0;
  const memory = new Map();
  const ctrlServer = createAccountServer({ now: function () { return Date.UTC(2026, 11, 17, 2, 0, 0); } });
  const ctrlUser = await login(ctrlServer, 'writer@example.com');
  const ctrlDevice = await ctrlServer.issueDevice({ role: 'recovered' });
  const ctrl = createAccountController({
    deviceId: 'writer-device',
    createStore: createAccountStore,
    api: createSessionApi(ctrlServer, function () { return ctrl.token(); }),
    backup: function () { backups += 1; return { ok: true, noop: backups > 1 }; },
    newId: function () { return crypto.randomUUID(); },
    loop: { kick: function () { return Promise.resolve(null); } }
  });
  const skipped = await ctrl.onLocalSave({ v: 2, books: { sample: { cards: { meadow: card('2026-12-16T00:00:00Z', 1) } } }, days: {} });
  check(skipped.skipped === true, 'studying while logged out does not enqueue');
  await ctrl.login({ accessToken: ctrlUser.accessToken, userId: ctrlUser.user.id, email: ctrlUser.user.email }, { v: 2, books: {}, customBooks: [], days: {} });
  const base = { v: 2, books: {}, customBooks: [], days: {}, studyDays: [] };
  const next = { v: 2, books: { sample: { cards: { meadow: card('2026-12-16T00:00:00Z', 1) }, extra: [{ word: 'granite', meaning: '花岗岩' }] } }, customBooks: [], days: { '2026-12-17': { new: 1, review: 0, correct: 1, wrong: 0 } }, studyDays: [] };
  const saved = await ctrl.onLocalSave(next);
  check(saved.enqueued >= 1, 'a signed-in save enqueues learning events');
  const pending = await ctrl.store().pending(10);
  check(pending.every(function (event) { return typeof event.id === 'string' && event.id; }), 'every learning event has a stable id');
  const repeated = captureDelta(base, next, function () { return 'stable-id'; });
  check(repeated.length >= 1 && repeated[0].id === 'stable-id', 'the same delta keeps the id the caller assigned');
  const report = await ctrl.preview(legacySnapshot(), ctrlDevice.token);
  check(backups === 1 && report.ok === true && report.wrote === false, 'preview backs up first and writes nothing');
  const denied = await ctrl.preview(legacySnapshot(), '');
  check(denied.error === 'bind-not-allowed' && backups === 2, 'an unauthorized device still does not get a bind');
  const boundOnce = await ctrl.confirm(legacySnapshot(), ctrlDevice.token);
  check(boundOnce.applied === true, 'the signed-in account can bind its own device');
  const drifted = legacySnapshot();
  drifted.days['2026-12-20'] = { new: 2, review: 1, correct: 2, wrong: 0 };
  const boundAgain = await ctrl.confirm(drifted, ctrlDevice.token);
  check(boundAgain.noop === true && boundAgain.wrote === false, 'confirming again after the snapshot changes does not re-import');
  const aAfter = ctrlServer.eventsOf(ctrlUser.accessToken).map(function (event) { return event.id; }).join(',');
  const bUser = await login(ctrlServer, 'other-writer@example.com');
  await ctrl.logout();
  await ctrl.login({ accessToken: bUser.accessToken, userId: bUser.user.id, email: bUser.user.email }, { v: 2, books: {}, customBooks: [], days: {} });
  check((await ctrl.store().pending(10)).length === 0, 'logging in as B does not take A pending queue');
  const aStill = await createAccountStore({ userId: ctrlUser.user.id, deviceId: 'writer-device' }).pending(10);
  check(aStill.map(function (event) { return event.id; }).join(',') === pending.map(function (event) { return event.id; }).join(','), 'A pending queue stays on A');
  await ctrl.preview(legacySnapshot(), ctrlDevice.token);
  const rejectedBind = await ctrl.confirm(legacySnapshot(), ctrlDevice.token);
  check(rejectedBind.error === 'space-already-bound' && rejectedBind.wrote === false, 'B cannot bind a space owned by A');
  check(ctrlServer.eventsOf(ctrlUser.accessToken).map(function (event) { return event.id; }).join(',') === aAfter, 'A data stays after B is rejected');
  check(ctrlServer.eventsOf(bUser.accessToken).length === 0, 'B did not receive A records');

  const html = previewHtml(SAMPLE_PREVIEW);
  check(html.includes('生词') && html.includes('复习计划') && html.includes('自建词书') && html.includes('每日记录'), 'preview copy lists the five groups');
  check(html.includes('不会用一边覆盖另一边') && html.includes('预览没有写入'), 'preview copy refuses overwrite');
  const ui = fs.readFileSync(path.join(ROOT, 'account-ui.mjs'), 'utf8');
  check(ui.includes('发送验证码') && ui.includes('验证并登录') && ui.includes('不登录也可以照常背单词'), 'settings copy is Simplified Chinese');
  const boot = fs.readFileSync(path.join(ROOT, 'account-boot.js'), 'utf8');
  const loopSrc = fs.readFileSync(path.join(ROOT, 'account-loop.mjs'), 'utf8');
  check(boot.includes('bindAccountSync') && boot.includes('onStartup') && boot.includes('createAccountSync'), 'the page starts sync after login is restored');
  check(loopSrc.includes('visibilitychange') && loopSrc.includes("'online'"), 'foreground and reconnect schedule sync');
  check(boot.includes('demoAccount') && ui.includes('不会发送邮件'), 'demo mode does not send mail');
  check(boot.includes("get('accountTest')") && boot.includes('createBrowserAccountMock'), 'test mode is explicit');
  const testFn = boot.slice(boot.indexOf('function bootTest'), boot.indexOf('function bootLive'));
  const liveFn = boot.slice(boot.indexOf('function bootLive'));
  check(testFn.includes('accountTest: true') && testFn.includes('account-browser-mock.mjs'), 'test mode loads the in-browser mock');
  check(!testFn.includes('__account-mock') && !testFn.includes('fetch(') && !/supabase\.co/i.test(testFn), 'test mode does not call a backend or Supabase');
  check(!liveFn.includes('createBrowserAccountMock') && !liveFn.includes('account-browser-mock'), 'production boot does not start the mock');
  let localThrew = false;
  try { createLocalMockApi({ base: 'https://example.supabase.co', getToken: function () { return ''; } }); }
  catch (e) { localThrew = true; }
  check(localThrew, 'the local client refuses a supabase host');
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const fixed = randomId({ randomUUID: function () { return '11111111-1111-4111-8111-111111111111'; } });
  check(fixed === '11111111-1111-4111-8111-111111111111', 'randomUUID is used when it exists');
  let n = 1;
  const ids = [];
  for (let i = 0; i < 8; i++) {
    ids.push(randomId({
      getRandomValues: function (buf) {
        for (let b = 0; b < buf.length; b++) buf[b] = (n + b * 3) & 255;
        n += 19;
      }
    }));
  }
  check(ids.every(function (id) { return uuidRe.test(id); }), 'getRandomValues fallback is a v4 uuid');
  check(new Set(ids).size === ids.length, 'fallback ids are unique');
  const mathId = randomId({});
  check(uuidRe.test(mathId), 'Math.random fallback is a v4 uuid when randomUUID is absent');
  const mockSrc = fs.readFileSync(path.join(ROOT, 'tools/account-mock-server.mjs'), 'utf8');
  check(mockSrc.includes('process.env.PORT') && mockSrc.includes('process.env.HOST'), 'mock server honors PORT and HOST');
  check(!/location:\s*http:\/\/127\.0\.0\.1/i.test(mockSrc), 'mock server does not redirect to 127.0.0.1');
  check(!/crypto\.randomUUID/.test(fs.readFileSync(path.join(ROOT, 'account-boot.js'), 'utf8')), 'boot does not call randomUUID directly');
  check(ui.includes('将绑定到：') && ui.includes('已经绑定到另一个账号'), 'the confirm screen names the email and the rejection');

  let captured = null;
  const remote = createSupabaseAccountApi({
    url: 'https://example.test',
    anonKey: 'public-anon',
    getToken: function () { return 'session-token'; },
    fetchImpl: async function (url, init) {
      captured = { url: url, body: JSON.parse(init.body), auth: init.headers.authorization };
      return { ok: true, status: 200, json: async function () { return { ackedIds: ['e1'], events: [], nextCursor: 0, hasMore: false }; } };
    }
  });
  await remote.push([{ id: 'e1', type: 'study-day', day: '2026-12-15', new: 1, userId: 'victim', accountId: 'victim' }]);
  check(captured.auth === 'Bearer session-token', 'the call carries the session');
  check(!Object.prototype.hasOwnProperty.call(captured.body, 'p_user_id'), 'the RPC has no account id argument');
  check(captured.body.p_events[0].userId == null && captured.body.p_events[0].accountId == null, 'event account fields are stripped');

  const otp = createSupabaseEmailOtp({
    url: 'https://example.test',
    anonKey: 'public-anon',
    fetchImpl: async function (url, init) {
      const body = JSON.parse(init.body);
      if (url.endsWith('/auth/v1/otp')) {
        check(body.create_user === true, 'first verification is allowed to create the user');
        return { ok: true, status: 200, json: async function () { return {}; } };
      }
      check(body.type === 'email' || body.type === 'signup', 'verify uses the email OTP type');
      return { ok: true, status: 200, json: async function () { return { access_token: 'session-token', refresh_token: 'refresh-token', user: { id: '11111111-1111-1111-1111-111111111111', email: body.email } }; } };
    }
  });
  await otp.request('learner@example.com');
  const session = await otp.verify('learner@example.com', '123456');
  check(session.userId && session.accessToken === 'session-token', 'verify returns the server session');

  const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  check(index.includes('account-boot.js?v=7') && index.includes('style.css?v=40') && index.includes('sw.js?v=69'), 'page pins were bumped');
  check(index.includes("new URL('./', document.baseURI)") && index.includes('leaf.indexOf'), 'the page keeps a relative directory for subpath hosting');
  check(!/src="\//.test(index) && !/href="\//.test(index), 'page assets stay relative');
  check(sw.includes("const CACHE = 'dog-verb-shell-v79'") && sw.includes('./account-sync.mjs?v=1') && sw.includes('./account-browser-mock.mjs?v=1'), 'shell cache includes the account sync files');
  check(sw.includes("caches.match('./index.html')") && !sw.includes("caches.match('/index.html')"), 'navigation fallback stays inside the worker directory');
  check(!fs.readFileSync(path.join(ROOT, 'sync-app.js'), 'utf8').includes('account-boot'), 'pairing flow file was not rewritten');
  check(ui.includes('清空测试数据') && ui.includes('已经绑定到 '), 'test mode can reset, and a second confirm says it did not import again');

  await checkBrowserMock({ createBrowserAccountMock, createAccountController, createAccountStore, randomId });

  console.log('account-sync tests ok: ' + passed + ' checks passed');
}

async function checkBrowserMock(deps) {
  const createBrowserAccountMock = deps.createBrowserAccountMock;
  const createAccountController = deps.createAccountController;
  const createAccountStore = deps.createAccountStore;
  const randomId = deps.randomId;
  let refused = false;
  try { await createBrowserAccountMock(); }
  catch (e) { refused = true; }
  check(refused, 'mock refuses to start without accountTest');
  refused = false;
  try { await createBrowserAccountMock({ accountTest: false }); }
  catch (e) { refused = true; }
  check(refused, 'mock refuses accountTest false');
  globalThis.location = { search: '' };
  refused = false;
  try { await createBrowserAccountMock({ accountTest: true }); }
  catch (e) { refused = true; }
  check(refused, 'mock never activates outside accountTest');
  delete globalThis.location;
  globalThis.location = { search: '?accountTest=1' };

  let hold = null;
  const mem = { state: null };
  const storage = {
    load: async function () { return mem.state ? JSON.parse(JSON.stringify(mem.state)) : null; },
    save: async function (state) {
      if (hold) await hold;
      mem.state = JSON.parse(JSON.stringify(state));
    },
    clear: async function () { mem.state = null; }
  };
  let token = '';
  const mock = await createBrowserAccountMock({
    accountTest: true,
    storage: storage,
    getToken: function () { return token; }
  });
  const device = await mock.bootstrap();
  check(device.deviceToken && mem.state && mem.state.deviceSecrets.length === 1, 'device token is persisted');
  await mock.requestOtp('a@example.com');
  const session = await mock.verifyOtp('a@example.com', '000000');
  check(session.email === 'a@example.com' && session.userId && session.accessToken, 'login a@example.com/000000');
  token = session.accessToken;
  const reopened = await createBrowserAccountMock({
    accountTest: true,
    storage: storage,
    getToken: function () { return token; }
  });
  const still = await reopened.pull({ after: 0, limit: 10 });
  check(still.events.length === 0 && still.nextCursor === 0 && still.hasMore === false, 'reload keeps the session');

  let release;
  hold = new Promise(function (resolve) { release = resolve; });
  let settled = false;
  const pendingPush = mock.push([{ id: 'day-a', type: 'study-day', day: '2026-12-17', new: 1, review: 0, correct: 1, wrong: 0 }]);
  pendingPush.then(function () { settled = true; }, function () { settled = true; });
  await new Promise(function (resolve) { setTimeout(resolve, 40); });
  check(settled === false, 'push does not ack before persist');
  release();
  hold = null;
  const acked = await pendingPush;
  check(acked.ackedIds.length === 1 && acked.ackedIds[0] === 'day-a', 'push returns ackedIds after persist');
  check(JSON.stringify(mem.state).indexOf('day-a') !== -1, 'acked event is already in the saved state');

  await mock.push([
    { id: 'day-b', type: 'study-day', day: '2026-12-18', new: 1, review: 0, correct: 1, wrong: 0 },
    { id: 'day-c', type: 'study-day', day: '2026-12-19', new: 1, review: 0, correct: 1, wrong: 0 }
  ]);
  const firstPage = await mock.pull({ after: 0, limit: 1 });
  check(firstPage.events.length === 1 && firstPage.hasMore === true && firstPage.nextCursor > 0, 'pull pages with a cursor');
  const secondPage = await mock.pull({ after: firstPage.nextCursor, limit: 1 });
  check(secondPage.events.length === 1 && secondPage.events[0].id !== firstPage.events[0].id && secondPage.nextCursor > firstPage.nextCursor, 'the next page continues after the cursor');
  const rest = await mock.pull({ after: secondPage.nextCursor, limit: 10 });
  check(rest.hasMore === false && rest.events.length === 1, 'the last page reports hasMore false');

  const preview = await mock.preview(legacySnapshot(), device.deviceToken);
  check(preview.ok === true && preview.wrote === false && preview.targetEmail === 'a@example.com', 'preview names account A and writes nothing');
  const bound = await mock.confirm(legacySnapshot(), device.deviceToken);
  check(bound.applied === true && bound.wrote === true, 'the first confirm imports once');
  const aIds = mock.debug().accounts.filter(function (row) { return row.email === 'a@example.com'; })[0].eventIds.slice();
  const again = await mock.confirm(legacySnapshot(), device.deviceToken);
  check(again.noop === true && again.applied === false && again.wrote === false, 'a second confirm does not import again');
  const aIdsAgain = mock.debug().accounts.filter(function (row) { return row.email === 'a@example.com'; })[0].eventIds;
  check(aIdsAgain.join(',') === aIds.join(','), 'event ids stay the same after the second confirm');

  const empty = { v: 2, books: {}, customBooks: [], days: {} };
  const studied = { v: 2, books: {}, customBooks: [], days: { '2026-12-21': { new: 1, review: 0, correct: 1, wrong: 0 } } };
  const ctrl = createAccountController({
    deviceId: 'browser-device',
    createStore: createAccountStore,
    api: mock,
    backup: function () { return { ok: true }; },
    newId: function () { return randomId(); },
    onSession: function (sess) { token = sess ? sess.accessToken : ''; }
  });
  await ctrl.login({ accessToken: session.accessToken, userId: session.userId, email: session.email }, empty);
  await ctrl.onLocalSave(studied);
  const aPending = await ctrl.store().pending(10);
  check(aPending.length === 1, 'A has a pending upload');
  await mock.requestOtp('b@example.com');
  const bSession = await mock.verifyOtp('b@example.com', '000000');
  await ctrl.login({ accessToken: bSession.accessToken, userId: bSession.userId, email: bSession.email }, empty);
  check((await ctrl.store().pending(10)).length === 0, 'B does not receive A pending uploads');
  const aStore = await createAccountStore({ userId: session.userId, deviceId: 'browser-device' });
  const aStill = await aStore.pending(10);
  check(aStill.map(function (event) { return event.id; }).join(',') === aPending.map(function (event) { return event.id; }).join(','), 'A pending stays on A');
  await ctrl.preview(legacySnapshot(), device.deviceToken);
  const rejected = await ctrl.confirm(legacySnapshot(), device.deviceToken);
  check(rejected.error === 'space-already-bound' && rejected.wrote === false, 'B is rejected');
  const bIds = (mock.debug().accounts.filter(function (row) { return row.email === 'b@example.com'; })[0] || { eventIds: [] }).eventIds;
  aIds.forEach(function (id) { check(bIds.indexOf(id) === -1, 'B must not receive A event ' + id); });
  const aFinal = mock.debug().accounts.filter(function (row) { return row.email === 'a@example.com'; })[0].eventIds;
  check(aFinal.join(',') === aIds.join(','), 'legacy progress on A stays untouched');

  await mock.reset();
  check(mock.debug().accounts.length === 0 && mem.state == null, 'reset clears the test data');

  await new Promise(function (resolve, reject) {
    const req = indexedDB.deleteDatabase('dogverb-account-test-mock');
    req.onsuccess = function () { resolve(); };
    req.onerror = function () { reject(req.error); };
    req.onblocked = function () { resolve(); };
  });
  delete globalThis.location;
  globalThis.location = { search: '?accountTest=1' };
  let idbToken = '';
  const idbMock = await createBrowserAccountMock({
    accountTest: true,
    getToken: function () { return idbToken; }
  });
  await idbMock.requestOtp('a@example.com');
  const idbSession = await idbMock.verifyOtp('a@example.com', '000000');
  idbToken = idbSession.accessToken;
  await idbMock.push([{ id: 'kept', type: 'study-day', day: '2026-12-17', new: 1, review: 0, correct: 1, wrong: 0 }]);
  const idbAgain = await createBrowserAccountMock({
    accountTest: true,
    getToken: function () { return idbToken; }
  });
  const kept = await idbAgain.pull({ after: 0, limit: 10 });
  check(kept.events.length === 1 && kept.events[0].id === 'kept', 'IndexedDB keeps the mock across a reload');

  const realIdb = globalThis.indexedDB;
  globalThis.indexedDB = undefined;
  const bag = new Map();
  globalThis.localStorage = {
    getItem: function (key) { return bag.has(key) ? bag.get(key) : null; },
    setItem: function (key, value) { bag.set(key, String(value)); },
    removeItem: function (key) { bag.delete(key); }
  };
  let lsToken = '';
  const lsMock = await createBrowserAccountMock({
    accountTest: true,
    getToken: function () { return lsToken; }
  });
  await lsMock.requestOtp('a@example.com');
  const lsSession = await lsMock.verifyOtp('a@example.com', '000000');
  lsToken = lsSession.accessToken;
  check(bag.has('foxVocab.accountTestMock.v1'), 'localStorage is the fallback namespace');
  globalThis.indexedDB = realIdb;
  await new Promise(function (resolve, reject) {
    const req = indexedDB.deleteDatabase('dogverb-account-test-mock');
    req.onsuccess = function () { resolve(); };
    req.onerror = function () { reject(req.error); };
    req.onblocked = function () { resolve(); };
  });
  const fromFallback = await createBrowserAccountMock({
    accountTest: true,
    getToken: function () { return lsToken; }
  });
  const fallbackPull = await fromFallback.pull({ after: 0, limit: 5 });
  check(fallbackPull.events.length === 0 && fallbackPull.hasMore === false, 'a reopened fallback session is still valid');
  delete globalThis.location;
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
