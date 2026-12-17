// In-memory account server. The account id comes only from the verified session.
// A user id on the request body is ignored. This is the tested stand-in for the
// unapplied SQL functions, which derive the same id from auth.uid().

import { randomId } from './account-id.mjs';
import { buildLegacyPlan, migrationIdFor, projectEvents, stripAccountFields } from './account-migrate.mjs';

const TRUSTED = { original: 1, recovered: 1, member: 1 };
const OTP_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 60 * 60 * 1000;

function bytesToHex(bytes) {
  return Array.from(bytes).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
}

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return bytesToHex(new Uint8Array(buf));
}

function delay(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

export function createAccountServer(opts) {
  const clock = (opts && opts.now) || function () { return Date.UTC(2026, 11, 17, 1, 0, 0); };
  const usersByEmail = new Map();
  const sessions = new Map();
  const codes = new Map();
  const devices = new Map();
  const eventsByUser = new Map();
  const seqByUser = new Map();
  const binds = new Map();
  const spaceOwners = new Map();
  const deviceSecrets = [];
  const fixedCode = opts && opts.fixedCode;
  if (opts && opts.state) restoreState(opts.state);
  const server = {
    delayMs: 0,
    maxPage: 0,
    failNextPush: false,
    failEveryPush: false,
    failPullOnCall: 0,
    pushCalls: 0,
    pullCalls: 0,
    writeCount: (opts && opts.state && opts.state.writeCount) || 0,
    now: function () { return clock(); },
    async requestOtp(email) {
      const key = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)) return { ok: false, error: 'bad-email' };
      // Tests read this through debugCode. Production delivery is Supabase Auth email OTP.
      const token = fixedCode || String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
      codes.set(key, { code: token, expiresAt: server.now() + OTP_TTL_MS });
      return { ok: true, sent: true };
    },
    debugCode(email) {
      const row = codes.get(String(email || '').trim().toLowerCase());
      return row ? row.code : null;
    },
    verifyOtp(email, code) {
      const key = String(email || '').trim().toLowerCase();
      const row = codes.get(key);
      if (!row || row.expiresAt <= server.now() || String(code || '') !== row.code) return { ok: false, error: 'bad-code' };
      codes.delete(key);
      let user = usersByEmail.get(key);
      let created = false;
      if (!user) {
        user = { id: randomId(), email: key };
        usersByEmail.set(key, user);
        created = true;
      }
      const accessToken = randomToken();
      sessions.set(accessToken, { userId: user.id, email: user.email, expiresAt: server.now() + SESSION_TTL_MS });
      return { ok: true, created: created, accessToken: accessToken, user: { id: user.id, email: user.email } };
    },
    async issueDevice({ role, revokedAt, ttlMs } = {}) {
      const token = randomToken();
      const hash = await sha256(token);
      const row = {
        spaceId: randomId(),
        deviceId: randomId(),
        role: role || 'original',
        revokedAt: revokedAt || null,
        expiresAt: server.now() + (ttlMs || 30 * 24 * 60 * 60 * 1000)
      };
      devices.set(hash, row);
      deviceSecrets.push({ token: token, hash: hash });
      return { token: token, spaceId: row.spaceId, deviceId: row.deviceId, role: row.role };
    },
    async revokeDevice(token) {
      const row = await deviceRow(token);
      if (row) row.revokedAt = server.now();
    },
    userFrom(token) {
      const row = token ? sessions.get(token) : null;
      if (!row || row.expiresAt <= server.now()) return null;
      return { userId: row.userId, email: row.email };
    },
    async push(token, body) {
      server.pushCalls += 1;
      if (server.delayMs) await delay(server.delayMs);
      if (server.failEveryPush || server.failNextPush) {
        server.failNextPush = false;
        throw new Error('上传没有写上');
      }
      const user = server.userFrom(token);
      if (!user) return { error: 'unauthorized' };
      const list = body && Array.isArray(body.events) ? body.events : null;
      if (!list) return { error: 'bad-events' };
      const bucket = eventsByUser.get(user.userId) || [];
      const next = bucket.slice();
      let seq = seqByUser.get(user.userId) || 0;
      const acked = [];
      list.forEach(function (raw) {
        const ev = stripAccountFields(raw);
        if (!ev || typeof ev.id !== 'string' || !ev.id || ev.id.length > 80) return;
        const found = next.some(function (row) { return row.id === ev.id; });
        if (!found) {
          seq += 1;
          if (!Number.isSafeInteger(seq)) throw new Error('游标溢出');
          next.push({ id: ev.id, seq: seq, event: ev });
        }
        acked.push(ev.id);
      });
      const added = next.length - bucket.length;
      seqByUser.set(user.userId, seq);
      eventsByUser.set(user.userId, next);
      if (added) server.writeCount += added;
      return { ackedIds: acked };
    },
    pull(token, query) {
      server.pullCalls += 1;
      if (server.failPullOnCall && server.pullCalls === server.failPullOnCall) throw new Error('拉取中断');
      const user = server.userFrom(token);
      if (!user) return { error: 'unauthorized' };
      const after = query && query.after;
      if (!Number.isSafeInteger(after) || after < 0) return { error: 'bad-cursor' };
      let limit = query && query.limit;
      if (!Number.isSafeInteger(limit) || limit < 1) limit = 1;
      if (limit > 100) limit = 100;
      if (server.maxPage) limit = Math.min(limit, server.maxPage);
      const rows = (eventsByUser.get(user.userId) || []).filter(function (row) { return row.seq > after; })
        .sort(function (a, b) { return a.seq - b.seq; });
      const page = rows.slice(0, limit);
      const hasMore = rows.length > page.length;
      const nextCursor = page.length ? page[page.length - 1].seq : after;
      return { events: page.map(function (row) { return row.event; }), nextCursor: nextCursor, hasMore: hasMore };
    },
    eventsOf(token) {
      const user = server.userFrom(token);
      if (!user) return [];
      return (eventsByUser.get(user.userId) || []).map(function (row) { return row.event; });
    },
    async preview(token, body) {
      const gate = await gateBind(token, body);
      if (gate.error) return { ok: false, error: gate.error, wrote: false };
      const learning = projectEvents(server.eventsOf(token));
      const plan = buildLegacyPlan(body && body.snapshot, learning);
      const migrationId = await migrationIdFor(body.snapshot);
      return {
        ok: true, wrote: false, migrationId: migrationId, spaceId: gate.device.spaceId,
        summary: plan.summary, conflicts: plan.conflicts,
        incoming: {
          words: plan.imported.cards.length,
          newWords: plan.imported.extras.length,
          customBooks: plan.imported.books.length,
          days: plan.imported.days.length
        },
        targetEmail: gate.user.email
      };
    },
    async confirm(token, body) {
      const beforeWrites = server.writeCount;
      const beforeEvents = (eventsByUser.get(server.userFrom(token) && server.userFrom(token).userId) || []).length;
      const gate = await gateBind(token, body);
      if (gate.error) return { ok: false, error: gate.error, wrote: false, applied: false };
      const snapshot = body.snapshot;
      const migrationId = await migrationIdFor(snapshot);
      const spaceId = gate.device.spaceId;
      const owner = spaceOwners.get(spaceId);
      // The account is the session user. A body email or user id cannot retarget the bind.
      if (owner && owner.userId === gate.user.userId) {
        return {
          ok: true, applied: false, noop: true, wrote: false, migrationId: owner.migrationId || migrationId,
          conflicts: owner.conflicts || [], targetEmail: gate.user.email
        };
      }
      if (owner) {
        return { ok: false, error: 'space-already-bound', wrote: false, applied: false, targetEmail: gate.user.email };
      }
      spaceOwners.set(spaceId, { userId: gate.user.userId, email: gate.user.email, migrationId: migrationId, pending: true });
      const learning = projectEvents(server.eventsOf(token));
      const plan = buildLegacyPlan(snapshot, learning);
      const event = {
        id: 'bind:' + migrationId,
        type: 'legacy-bind',
        migrationId: migrationId,
        spaceId: spaceId,
        imported: plan.imported,
        conflicts: plan.conflicts
      };
      let pushed;
      try {
        pushed = await server.push(token, { events: [event], userId: 'ignored', email: 'ignored@example.com' });
      } catch (err) {
        if (spaceOwners.get(spaceId) && spaceOwners.get(spaceId).pending) spaceOwners.delete(spaceId);
        throw err;
      }
      if (!pushed || !pushed.ackedIds || pushed.ackedIds.indexOf(event.id) < 0) {
        if (spaceOwners.get(spaceId) && spaceOwners.get(spaceId).pending) spaceOwners.delete(spaceId);
        return { ok: false, error: 'bind-failed', wrote: server.writeCount !== beforeWrites, applied: false };
      }
      const record = { userId: gate.user.userId, email: gate.user.email, migrationId: migrationId, conflicts: plan.conflicts, at: server.now() };
      spaceOwners.set(spaceId, record);
      binds.set(gate.user.userId + '\n' + migrationId, record);
      server.writeCount += 1;
      if ((eventsByUser.get(gate.user.userId) || []).length < beforeEvents) {
        return { ok: false, error: 'bind-failed', wrote: false, applied: false };
      }
      return { ok: true, applied: true, noop: false, wrote: true, migrationId: migrationId, conflicts: plan.conflicts, targetEmail: gate.user.email };
    },
    exportState() {
      return {
        users: Array.from(usersByEmail.entries()),
        sessions: Array.from(sessions.entries()),
        codes: Array.from(codes.entries()),
        devices: Array.from(devices.entries()),
        deviceSecrets: deviceSecrets.slice(),
        events: Array.from(eventsByUser.entries()),
        seq: Array.from(seqByUser.entries()),
        binds: Array.from(binds.entries()),
        spaceOwners: Array.from(spaceOwners.entries()),
        writeCount: server.writeCount
      };
    }
  };

  function restoreState(state) {
    function fill(map, entries) {
      (entries || []).forEach(function (pair) { map.set(pair[0], pair[1]); });
    }
    fill(usersByEmail, state.users);
    fill(sessions, state.sessions);
    fill(codes, state.codes);
    fill(devices, state.devices);
    fill(eventsByUser, state.events);
    fill(seqByUser, state.seq);
    fill(binds, state.binds);
    fill(spaceOwners, state.spaceOwners);
    (state.deviceSecrets || []).forEach(function (row) { deviceSecrets.push(row); });
  }

  async function deviceRow(token) {
    if (!token || typeof token !== 'string') return null;
    const row = devices.get(await sha256(token));
    if (!row || row.revokedAt || row.expiresAt <= server.now()) return null;
    if (!TRUSTED[row.role]) return null;
    return row;
  }

  async function gateBind(token, body) {
    const user = server.userFrom(token);
    if (!user) return { error: 'bind-not-allowed' };
    const device = await deviceRow(body && body.deviceToken);
    if (!device) return { error: 'bind-not-allowed' };
    if (!body || !body.snapshot || typeof body.snapshot !== 'object') return { error: 'bad-snapshot' };
    return { user: user, device: device };
  }

  return server;
}
