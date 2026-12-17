// Wires login, local saves, and legacy preview around the sync core.
// Logged-out saves do not touch the account store.

import { randomId } from './account-id.mjs';
import { captureDelta, mergeLearningIntoState } from './account-migrate.mjs';

export function createAccountController(deps) {
  let session = null;
  let store = null;
  let lastPlan = null;

  function currentStore() {
    if (!session) return null;
    if (!store || store.userId !== session.userId) {
      store = deps.createStore({ userId: session.userId, deviceId: deps.deviceId });
    }
    return store;
  }

  async function prime(state) {
    const box = currentStore();
    if (!box) return;
    if ((await box.base()) == null && state) await box.setBase(state);
  }

  return {
    session: function () { return session; },
    store: function () { return currentStore(); },
    plan: function () { return lastPlan; },
    async restore(saved, state) {
      if (!saved || !saved.accessToken || !saved.userId) return null;
      session = { accessToken: saved.accessToken, refreshToken: saved.refreshToken || '', email: saved.email || '', userId: saved.userId };
      store = null;
      await prime(state);
      return session;
    },
    async login(next, state) {
      if (!next || !next.accessToken || !next.userId) throw new Error('登录没有完成');
      session = {
        accessToken: next.accessToken,
        refreshToken: next.refreshToken || '',
        email: next.email || '',
        userId: next.userId
      };
      store = null;
      await prime(state);
      if (deps.onSession) deps.onSession(session);
      if (deps.triggers) return deps.triggers.onLogin();
      return null;
    },
    async logout() {
      session = null;
      store = null;
      lastPlan = null;
      if (deps.onSession) deps.onSession(null);
    },
    token: function () { return session ? session.accessToken : ''; },
    async onLocalSave(state) {
      if (!session) return { skipped: true };
      try {
        const box = currentStore();
        const before = await box.base();
        if (before == null) {
          await box.setBase(state);
          return { skipped: true, primed: true };
        }
        const events = captureDelta(before, state, deps.newId || function () { return randomId(); });
        if (!events.length) return { enqueued: 0 };
        await box.commitLocal(events, state);
        if (deps.loop) deps.loop.kick();
        return { enqueued: events.length };
      } catch (err) {
        return { skipped: true, error: err };
      }
    },
    async preview(snapshot, deviceToken) {
      if (!session) return { ok: false, error: 'bind-not-allowed', wrote: false };
      const backup = await deps.backup();
      const prep = globalThis.VocabSyncPrep;
      const failed = prep && typeof prep.precloudBackupWriteFailed === 'function'
        ? prep.precloudBackupWriteFailed(backup)
        : (!backup || backup.ok === false);
      if (failed) {
        return { ok: false, error: 'backup-failed', wrote: false, backup: backup || null };
      }
      const result = await deps.api.preview(snapshot, deviceToken);
      if (result && result.ok) lastPlan = { snapshot: snapshot, deviceToken: deviceToken, migrationId: result.migrationId };
      return result;
    },
    async confirm(snapshot, deviceToken) {
      if (!session) return { ok: false, error: 'bind-not-allowed', wrote: false, applied: false };
      if (!lastPlan) return { ok: false, error: 'preview-first', wrote: false, applied: false };
      // A later local edit must not turn a second confirm into a false failure.
      // The server no-ops when this account already owns the space.
      const result = await deps.api.confirm(snapshot, deviceToken);
      if (result && (result.applied || result.noop)) {
        lastPlan = {
          snapshot: snapshot,
          deviceToken: deviceToken,
          migrationId: (result && result.migrationId) || lastPlan.migrationId
        };
      }
      return result;
    },
    async afterSync(result, readState, applyRemote, pairingOn) {
      if (!result || !result.received || pairingOn) return { applied: false };
      const box = currentStore();
      if (!box || typeof readState !== 'function' || typeof applyRemote !== 'function') return { applied: false };
      const learning = await box.learning();
      const merged = mergeLearningIntoState(readState(), learning);
      return applyRemote(merged) || { applied: false };
    }
  };
}
