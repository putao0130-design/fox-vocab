// Client api. push/pull send the session token only. They never send an account id
// for the server to trust. Supabase RPC names match supabase/migrations/002_dogverb_account_sync.sql.

import { stripAccountFields } from './account-migrate.mjs';

function cleanEvents(events) {
  return (events || []).map(stripAccountFields);
}

export function createSessionApi(server, getToken) {
  async function token() {
    const value = typeof getToken === 'function' ? await getToken() : getToken;
    if (!value) throw new Error('未登录');
    return value;
  }
  return {
    async push(events) {
      const result = await server.push(await token(), { events: cleanEvents(events), userId: 'do-not-trust' });
      if (result && result.error) throw new Error(result.error);
      return { ackedIds: result && result.ackedIds };
    },
    async pull(query) {
      const result = await server.pull(await token(), {
        after: query && query.after,
        limit: query && query.limit,
        userId: 'do-not-trust'
      });
      if (result && result.error) throw new Error(result.error);
      return result;
    },
    async preview(snapshot, deviceToken) {
      return server.preview(await token(), { snapshot: snapshot, deviceToken: deviceToken, userId: 'do-not-trust' });
    },
    async confirm(snapshot, deviceToken) {
      return server.confirm(await token(), { snapshot: snapshot, deviceToken: deviceToken, userId: 'do-not-trust' });
    }
  };
}

async function readJson(res) {
  try { return await res.json(); } catch (e) { return {}; }
}

export function createLocalMockApi({ base, getToken, fetchImpl }) {
  const root = String(base || '').replace(/\/$/, '');
  if (/supabase\.co/i.test(root)) throw new Error('本地测试不能连接 Supabase');
  const fetchFn = fetchImpl || globalThis.fetch;
  async function post(path, body) {
    const token = typeof getToken === 'function' ? await getToken() : getToken;
    const res = await fetchFn(root + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: token ? 'Bearer ' + token : ''
      },
      body: JSON.stringify(body || {})
    });
    const data = await readJson(res);
    if (!res.ok) throw new Error((data && data.error) || '本地测试服务没有连上');
    return data;
  }
  return {
    push(events) { return post('/push', { events: cleanEvents(events) }); },
    pull(query) { return post('/pull', { after: query && query.after, limit: query && query.limit }); },
    preview(snapshot, deviceToken) { return post('/preview', { snapshot: snapshot, deviceToken: deviceToken }); },
    confirm(snapshot, deviceToken) { return post('/confirm', { snapshot: snapshot, deviceToken: deviceToken }); },
    requestOtp(email) { return post('/otp', { email: email }); },
    verifyOtp(email, code) { return post('/verify', { email: email, code: code }); },
    bootstrap() { return post('/bootstrap', {}); }
  };
}

export function createSupabaseAccountApi({ url, anonKey, getToken, fetchImpl, onUnauthorized }) {
  const fetchFn = fetchImpl || globalThis.fetch;
  async function rpc(name, args, attempt) {
    const accessToken = typeof getToken === 'function' ? await getToken() : getToken;
    if (!accessToken) throw new Error('未登录');
    const res = await fetchFn(String(url).replace(/\/$/, '') + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        authorization: 'Bearer ' + accessToken,
        'content-type': 'application/json'
      },
      body: JSON.stringify(args)
    });
    if (res.status === 401 && attempt !== 2 && onUnauthorized) {
      const next = await onUnauthorized();
      if (next) return rpc(name, args, 2);
    }
    const data = await readJson(res);
    if (!res.ok) throw new Error((data && data.error) || '账号服务暂时不可用');
    return data;
  }
  return {
    push(events) { return rpc('dogverb_account_push', { p_events: cleanEvents(events) }); },
    pull(query) { return rpc('dogverb_account_pull', { p_after: query && query.after, p_limit: query && query.limit }); },
    preview(snapshot, deviceToken) {
      return rpc('dogverb_account_preview', { p_device_token: deviceToken || '', p_snapshot: snapshot || {} });
    },
    confirm(snapshot, deviceToken) {
      return rpc('dogverb_account_confirm', { p_device_token: deviceToken || '', p_snapshot: snapshot || {} });
    }
  };
}

export function createSupabaseEmailOtp({ url, anonKey, fetchImpl }) {
  const fetchFn = fetchImpl || globalThis.fetch;
  const root = String(url).replace(/\/$/, '');
  const headers = {
    apikey: anonKey,
    authorization: 'Bearer ' + anonKey,
    'content-type': 'application/json'
  };
  return {
    async request(email) {
      const res = await fetchFn(root + '/auth/v1/otp', {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({ email: String(email || '').trim(), create_user: true })
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error((data && (data.msg || data.error_description || data.error)) || '验证码没有发出');
      return { sent: true };
    },
    async verify(email, code) {
      const address = String(email || '').trim();
      const token = String(code || '').trim();
      let last = null;
      for (const type of ['email', 'signup']) {
        const res = await fetchFn(root + '/auth/v1/verify', {
          method: 'POST',
          headers: headers,
          body: JSON.stringify({ email: address, token: token, type: type })
        });
        const data = await readJson(res);
        if (res.ok && data && data.access_token && data.user && data.user.id) {
          return {
            accessToken: data.access_token,
            refreshToken: data.refresh_token || '',
            email: data.user.email || address,
            userId: data.user.id
          };
        }
        last = data;
      }
      throw new Error((last && (last.msg || last.error_description || last.error)) || '验证码不正确');
    },
    async refresh(refreshToken) {
      const res = await fetchFn(root + '/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        headers: headers,
        body: JSON.stringify({ refresh_token: refreshToken })
      });
      const data = await readJson(res);
      if (!res.ok || !data.access_token || !data.user) throw new Error('登录已过期');
      return {
        accessToken: data.access_token,
        refreshToken: data.refresh_token || refreshToken,
        email: data.user.email || '',
        userId: data.user.id
      };
    }
  };
}
