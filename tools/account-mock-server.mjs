// Optional HTTP stand-in for account sync. The page in ?accountTest=1 does not
// call it; that mode keeps the same contract inside the browser. This process
// still serves the repo and /__account-mock/* for anything that posts here.
// It never calls Supabase. State is written to a JSON file. The fixed code is 000000.
//
//   node tools/account-mock-server.mjs
//   Computer: http://127.0.0.1:8765/?accountTest=1#settings
//   Phone: an HTTPS tunnel in front of this process, then
//   https://<tunnel-host>/?accountTest=1#settings
// The tunnel is same-origin. This file does not redirect to a fixed host.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAccountServer } from '../account-server.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const port = Number(arg('--port', process.env.PORT || '8765'));
const host = arg('--host', process.env.HOST || '0.0.0.0');
const statePath = path.resolve(arg('--state', path.join(root, 'tools', '.account-mock-state.json')));

function loadState() {
  try { return JSON.parse(fs.readFileSync(statePath, 'utf8')); }
  catch (e) { return null; }
}

const server = createAccountServer({
  now: function () { return Date.now(); },
  fixedCode: '000000',
  state: loadState()
});

function save() {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(server.exportState()));
}

let devicePromise = null;
async function deviceToken() {
  if (!devicePromise) {
    const saved = loadState();
    const secret = saved && saved.deviceSecrets && saved.deviceSecrets[0];
    if (secret && secret.token) devicePromise = Promise.resolve(secret.token);
    else devicePromise = server.issueDevice({ role: 'original' }).then(function (row) { save(); return row.token; });
  }
  return devicePromise;
}

function send(res, status, body) {
  const raw = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  });
  res.end(raw);
}

function bearer(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(\S+)/i.exec(header);
  return match ? match[1] : '';
}

async function handleApi(req, res, name, body) {
  if (name === 'bootstrap') {
    send(res, 200, { deviceToken: await deviceToken() });
    return;
  }
  if (name === 'otp') {
    send(res, 200, await server.requestOtp(body.email));
    save();
    return;
  }
  if (name === 'verify') {
    const verified = server.verifyOtp(body.email, body.code);
    if (!verified.ok) { send(res, 400, verified); return; }
    save();
    send(res, 200, {
      accessToken: verified.accessToken,
      email: verified.user.email,
      userId: verified.user.id,
      created: verified.created
    });
    return;
  }
  const token = bearer(req);
  if (name === 'push') {
    const result = await server.push(token, { events: body.events });
    save();
    send(res, result && result.error ? 401 : 200, result);
    return;
  }
  if (name === 'pull') {
    const result = server.pull(token, { after: body.after, limit: body.limit });
    send(res, result && result.error ? 401 : 200, result);
    return;
  }
  if (name === 'preview') {
    const result = await server.preview(token, { snapshot: body.snapshot, deviceToken: body.deviceToken });
    send(res, 200, result);
    return;
  }
  if (name === 'confirm') {
    const result = await server.confirm(token, { snapshot: body.snapshot, deviceToken: body.deviceToken });
    save();
    send(res, 200, result);
    return;
  }
  if (name === 'debug') {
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
    send(res, 200, { accounts: accounts, owners: owners });
    return;
  }
  send(res, 404, { error: 'not-found' });
}

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json'
};

function serveFile(res, urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0]);
  const rel = clean === '/' ? '/index.html' : clean;
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root)) { res.writeHead(403); res.end('no'); return; }
  fs.readFile(file, function (err, data) {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, {
      'content-type': types[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-store'
    });
    res.end(data);
  });
}

const httpServer = http.createServer(function (req, res) {
  // Base is only for parsing the path. It is not a redirect or a public origin.
  const url = new URL(req.url || '/', 'http://localhost');
  if (url.pathname.indexOf('/__account-mock/') === 0) {
    const name = url.pathname.slice('/__account-mock/'.length);
    let raw = '';
    req.on('data', function (chunk) { raw += chunk; });
    req.on('end', function () {
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (e) { send(res, 400, { error: 'bad-json' }); return; }
      handleApi(req, res, name, body).catch(function (err) { send(res, 500, { error: err && err.message || 'error' }); });
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end('no'); return; }
  serveFile(res, url.pathname);
});

httpServer.listen(port, host, function () {
  console.log('account mock listening on ' + host + ':' + port);
  console.log('computer http://127.0.0.1:' + port + '/?accountTest=1#settings');
  console.log('phone needs an HTTPS tunnel to this port, then https://<tunnel-host>/?accountTest=1#settings');
  console.log('state ' + statePath);
});
