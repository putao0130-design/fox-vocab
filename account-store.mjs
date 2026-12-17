// Per-account IndexedDB log. applyPage checks the cursor, dedupes event ids,
// folds learning events, and stores the new cursor in one transaction.
import { applyLearningEvent, clone, emptyLearning } from './account-migrate.mjs';

function databaseName(userId, deviceId) {
  return 'dogverb-account-v1:' + String(userId) + ':' + String(deviceId || 'local');
}

function requestToPromise(request) {
  return new Promise(function (resolve, reject) {
    request.onsuccess = function () { resolve(request.result); };
    request.onerror = function () { reject(request.error || new Error('indexedDB')); };
  });
}

function runTransaction(db, names, mode, work) {
  return new Promise(function (resolve, reject) {
    const tx = db.transaction(names, mode);
    let reason = null;
    let settled = false;
    function finish(err) {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve();
    }
    tx.oncomplete = function () { finish(null); };
    tx.onabort = function () { finish(reason || tx.error || new Error('事务已中止')); };
    tx.onerror = function () { reason = reason || tx.error || new Error('事务失败'); };
    const stores = {};
    names.forEach(function (name) { stores[name] = tx.objectStore(name); });
    try {
      work(stores, function fail(err) {
        reason = err || new Error('事务已中止');
        try { tx.abort(); } catch (e) { finish(reason); }
      });
    } catch (err) {
      reason = err;
      try { tx.abort(); } catch (e) { finish(reason); }
    }
  });
}

export function createAccountStore({ userId, deviceId, indexedDB: indexedDBImpl } = {}) {
  if (!userId || typeof userId !== 'string') throw new Error('账号存储需要已验证的用户');
  const idb = indexedDBImpl || globalThis.indexedDB;
  if (!idb) throw new Error('indexedDB 不可用');
  const name = databaseName(userId, deviceId);
  let opening = null;

  function open() {
    if (opening) return opening;
    opening = new Promise(function (resolve, reject) {
      const request = idb.open(name, 1);
      request.onupgradeneeded = function () {
        const db = request.result;
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
        if (!db.objectStoreNames.contains('applied')) db.createObjectStore('applied', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('pending')) {
          db.createObjectStore('pending', { keyPath: 'queueKey', autoIncrement: true });
        }
        if (!db.objectStoreNames.contains('learning')) db.createObjectStore('learning');
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { opening = null; reject(request.error || new Error('打不开本地账号库')); };
    });
    return opening;
  }

  async function metaGet(key) {
    const db = await open();
    return requestToPromise(db.transaction('meta', 'readonly').objectStore('meta').get(key));
  }

  return {
    userId: userId,
    deviceId: deviceId || 'local',
    async cursor() {
      const value = await metaGet('cursor');
      const n = value == null ? 0 : value;
      if (!Number.isSafeInteger(n) || n < 0) throw new Error('本地游标损坏');
      return n;
    },
    async learning() {
      const db = await open();
      const value = await requestToPromise(db.transaction('learning', 'readonly').objectStore('learning').get('state'));
      return value || emptyLearning();
    },
    async base() {
      const value = await metaGet('base');
      return value == null ? null : value;
    },
    async setBase(state) {
      const db = await open();
      await runTransaction(db, ['meta'], 'readwrite', function (stores) {
        stores.meta.put(clone(state), 'base');
      });
    },
    async pending(n) {
      const limit = Number.isSafeInteger(n) && n > 0 ? n : 0;
      const db = await open();
      const rows = await requestToPromise(db.transaction('pending', 'readonly').objectStore('pending').getAll());
      return (rows || []).slice().sort(function (a, b) { return a.queueKey - b.queueKey; })
        .slice(0, limit)
        .map(function (row) { return clone(row.event); });
    },
    async ack(ids) {
      const wanted = new Set((ids || []).filter(function (id) { return typeof id === 'string' && id; }));
      if (!wanted.size) return { removed: 0 };
      const db = await open();
      let removed = 0;
      await runTransaction(db, ['pending'], 'readwrite', function (stores, fail) {
        const request = stores.pending.getAll();
        request.onerror = function () { fail(request.error); };
        request.onsuccess = function () {
          (request.result || []).forEach(function (row) {
            if (!row || !row.event || !wanted.has(row.event.id)) return;
            stores.pending.delete(row.queueKey);
            removed += 1;
          });
        };
      });
      return { removed: removed };
    },
    async commitLocal(events, nextBase) {
      const list = (events || []).map(clone);
      const db = await open();
      await runTransaction(db, ['pending', 'applied', 'meta'], 'readwrite', function (stores, fail) {
        const pendingReq = stores.pending.getAll();
        pendingReq.onerror = function () { fail(pendingReq.error); };
        pendingReq.onsuccess = function () {
          const appliedReq = stores.applied.getAll();
          appliedReq.onerror = function () { fail(appliedReq.error); };
          appliedReq.onsuccess = function () {
            const seen = new Set();
            (pendingReq.result || []).forEach(function (row) { if (row && row.event && row.event.id) seen.add(row.event.id); });
            (appliedReq.result || []).forEach(function (row) { if (row && row.id) seen.add(row.id); });
            for (let i = 0; i < list.length; i++) {
              const ev = list[i];
              if (!ev || typeof ev.id !== 'string' || !ev.id) { fail(new Error('事件缺少稳定编号')); return; }
              if (seen.has(ev.id)) continue;
              seen.add(ev.id);
              stores.pending.add({ event: ev });
            }
            if (nextBase !== undefined) stores.meta.put(clone(nextBase), 'base');
          };
        };
      });
    },
    async applyPage({ expectedCursor, nextCursor, events } = {}) {
      if (!Number.isSafeInteger(expectedCursor) || expectedCursor < 0) throw new Error('游标无效');
      if (!Number.isSafeInteger(nextCursor) || nextCursor < expectedCursor) throw new Error('游标无效');
      const page = Array.isArray(events) ? events.map(clone) : null;
      if (!page) throw new Error('云端返回了无效的同步游标');
      if (page.length > 0 && nextCursor === expectedCursor) throw new Error('游标无效');
      for (let i = 0; i < page.length; i++) {
        if (!page[i] || typeof page[i].id !== 'string' || !page[i].id) throw new Error('事件缺少稳定编号');
      }
      const db = await open();
      await runTransaction(db, ['meta', 'applied', 'learning'], 'readwrite', function (stores, fail) {
        const curReq = stores.meta.get('cursor');
        curReq.onerror = function () { fail(curReq.error); };
        curReq.onsuccess = function () {
          const current = curReq.result == null ? 0 : curReq.result;
          if (current !== expectedCursor) { fail(new Error('游标不匹配')); return; }
          const allReq = stores.applied.getAll();
          allReq.onerror = function () { fail(allReq.error); };
          allReq.onsuccess = function () {
            const stateReq = stores.learning.get('state');
            stateReq.onerror = function () { fail(stateReq.error); };
            stateReq.onsuccess = function () {
              const have = new Set((allReq.result || []).map(function (row) { return row && row.id; }));
              let state = stateReq.result || emptyLearning();
              const fresh = [];
              for (let i = 0; i < page.length; i++) {
                const ev = page[i];
                if (have.has(ev.id)) continue;
                have.add(ev.id);
                fresh.push(ev);
              }
              fresh.forEach(function (ev) { stores.applied.put(ev); });
              fresh.forEach(function (ev) { state = applyLearningEvent(state, ev); });
              stores.learning.put(state, 'state');
              stores.meta.put(nextCursor, 'cursor');
            };
          };
        };
      });
      return { cursor: nextCursor };
    }
  };
}
