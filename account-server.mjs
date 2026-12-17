// In-memory account server. The account id comes only from the verified session.
// A user id on the request body is ignored. This is the tested stand-in for the
// unapplied SQL functions, which derive the same id from auth.uid().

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
  const server = {
    delayMs: 0,
    maxPage: 0,
    failNextPush: false,
    failEveryPush: false,
    failPullOnCall: 0,
    pushCalls: 0,
    pullCalls: 0,
    writeCount: 0,
    now: function () { return clock(); },
    async requestOtp(email) {
      const key = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)) return { ok: false, error: 'bad-email' };
      // Tests read this through debugCode. Production delivery is Supabase Auth email OTP.
      const token = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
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
        user = { id: crypto.randomUUID(), email: key };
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
        spaceId: crypto.randomUUID(),
        deviceId: crypto.randomUUID(),
        role: role || 'original',
        revokedAt: revokedAt || null,
        expiresAt: server.now() + (ttlMs || 30 * 24 * 60 * 60 * 1000)
      };
      devices.set(hash, row);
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
        }
      };
    },
    async confirm(token, body) {
      const before = server.writeCount;
      const gate = await gateBind(token, body);
      if (gate.error) return { ok: false, error: gate.error, wrote: false, applied: false };
      const snapshot = body.snapshot;
      const migrationId = await migrationIdFor(snapshot);
      const bindKey = gate.user.userId + '\n' + migrationId;
      if (binds.has(bindKey)) {
        return { ok: true, applied: false, noop: true, wrote: false, migrationId: migrationId, conflicts: binds.get(bindKey).conflicts };
      }
      const learning = projectEvents(server.eventsOf(token));
      const plan = buildLegacyPlan(snapshot, learning);
      const event = {
        id: 'bind:' + migrationId,
        type: 'legacy-bind',
        migrationId: migrationId,
        spaceId: gate.device.spaceId,
        imported: plan.imported,
        conflicts: plan.conflicts
      };
      const pushed = await server.push(token, { events: [event], userId: 'ignored' });
      if (!pushed || !pushed.ackedIds || pushed.ackedIds.indexOf(event.id) < 0) {
        return { ok: false, error: 'bind-failed', wrote: server.writeCount !== before, applied: false };
      }
      binds.set(bindKey, { migrationId: migrationId, spaceId: gate.device.spaceId, conflicts: plan.conflicts, at: server.now() });
      server.writeCount += 1;
      return { ok: true, applied: true, noop: false, wrote: true, migrationId: migrationId, conflicts: plan.conflicts };
    }
  };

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
