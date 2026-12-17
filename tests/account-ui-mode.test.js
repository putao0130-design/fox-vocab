// Browser check for the local account-test mode. It starts the mock server and
// fails if any request goes to supabase.co. Chrome is optional: without it, the
// node suite still covers the bind rule.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const SHOT_DIR = process.env.ACCOUNT_UI_SHOT_DIR || process.env.ARTIFACT_DIR || os.tmpdir();
fs.mkdirSync(SHOT_DIR, { recursive: true });
function shot(name) { return path.join(SHOT_DIR, name); }

const ROOT = path.join(__dirname, '..');
const PORT = 8777;
const STATE = path.join('/tmp', 'dogverb-account-mock-' + PORT + '.json');
const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome-stable';

function waitFor(stream, text, child) {
  return new Promise(function (resolve, reject) {
    let buf = '';
    const timer = setTimeout(function () { reject(new Error('mock server did not start\n' + buf)); }, 8000);
    function onData(chunk) {
      buf += chunk;
      if (buf.indexOf(text) !== -1) { clearTimeout(timer); resolve(buf); }
    }
    stream.on('data', onData);
    child.on('exit', function (code) {
      clearTimeout(timer);
      reject(new Error('mock exited ' + code + '\n' + buf));
    });
  });
}

async function main() {
  if (!fs.existsSync(CHROME)) {
    console.log('account-ui-mode skipped: no Chrome at ' + CHROME);
    return;
  }
  let puppeteer;
  try { puppeteer = require('puppeteer-core'); }
  catch (e) {
    console.log('account-ui-mode skipped: puppeteer-core is not installed');
    return;
  }
  try { fs.unlinkSync(STATE); } catch (e) { /* fresh file */ }
  const child = spawn(process.execPath, [
    path.join(ROOT, 'tools', 'account-mock-server.mjs'),
    '--port', String(PORT),
    '--state', STATE
  ], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', function (chunk) { stderr += chunk; });
  try {
    await waitFor(child.stdout, 'account mock listening', child);
    const browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: 'new',
      args: ['--no-sandbox', '--disable-gpu']
    });
    const page = await browser.newPage();
    const hosts = [];
    page.on('request', function (req) {
      try { hosts.push(new URL(req.url()).host); } catch (e) { hosts.push(req.url()); }
    });
    page.on('pageerror', function (err) { console.log('PAGEERROR', err.message); });
    page.on('console', function (msg) { if (msg.type() === 'error') console.log('CONSOLE', msg.text()); });
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
    await page.evaluateOnNewDocument(function () {
      if (localStorage.getItem('foxVocab.v2')) return;
      localStorage.setItem('foxVocab.v2', JSON.stringify({
        v: 2, bookId: 'ielts-toefl-core', settings: { dailyNew: 20, autoPlay: false },
        books: {}, customBooks: [], days: {}, studyDays: [],
        fox: { food: 0, xp: 0, hunger: 80, lastCheck: '2026-12-17', fed: 0, name: '小狗' },
        noticeSeen: '9.0'
      }));
    });
    const url = 'http://127.0.0.1:' + PORT + '/?accountTest=1#settings';
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const skip = await page.$('.dv-splash-skip');
    if (skip) await skip.click();
    await page.waitForSelector('#account-email', { timeout: 20000 });
    await page.click('#account-email', { clickCount: 3 });
    await page.type('#account-email', 'a@example.com');
    await page.$eval('#account-send', function (el) { el.click(); });
    await page.waitForFunction(function () {
      return document.querySelector('#account-sync-status').textContent.indexOf('000000') !== -1;
    });
    await page.click('#account-code', { clickCount: 3 });
    await page.type('#account-code', '000000');
    await page.$eval('#account-verify', function (el) { el.click(); });
    await page.waitForFunction(function () {
      return document.querySelector('#account-sync-status').textContent.indexOf('a@example.com') !== -1;
    });
    await page.waitForFunction(function () { return !!localStorage.getItem('foxVocab.accountTestDevice'); });
    await page.$eval('#account-preview', function (el) { el.click(); });
    try {
      await page.waitForFunction(function () {
        const node = document.querySelector('#account-bind-target');
        const text = node ? node.textContent : '';
        return text.indexOf('将绑定到：') !== -1 && text.indexOf('a@example.com') !== -1;
      }, { timeout: 8000 });
    } catch (err) {
      const dump = await page.evaluate(function () {
        return JSON.stringify({
          href: location.href,
          view: document.body && document.body.dataset.view,
          hasSlot: !!document.getElementById('sync-slot'),
          text: (document.body && document.body.innerText || '').slice(0, 800)
        });
      });
      console.log('BIND DUMP\n' + dump);
      throw err;
    }
    await page.evaluate(function () { document.getElementById('account-bind-target').scrollIntoView({ block: 'center' }); });
    await page.screenshot({ path: shot('account-bind-confirm-mobile.png') });
    await page.$eval('#account-confirm', function (el) { el.click(); });
    await page.waitForFunction(function () {
      return document.querySelector('#account-sync-status').textContent.indexOf('已绑定到') !== -1;
    });
    const afterFirst = await page.evaluate(function () {
      return fetch('/__account-mock/debug').then(function (res) { return res.json(); });
    });
    const aFirst = afterFirst.accounts.filter(function (row) { return row.email === 'a@example.com'; })[0];
    await page.$eval('#account-confirm', function (el) { el.click(); });
    await page.waitForFunction(function () {
      return document.querySelector('#account-sync-status').textContent.indexOf('没有再次导入') !== -1;
    });
    const afterSecond = await page.evaluate(function () {
      return fetch('/__account-mock/debug').then(function (res) { return res.json(); });
    });
    const aSecond = afterSecond.accounts.filter(function (row) { return row.email === 'a@example.com'; })[0];
    assert.deepStrictEqual(aSecond.eventIds, aFirst.eventIds, 'a second confirm must not import again');

    async function expectSignedIn() {
      await page.waitForFunction(function () {
        const status = document.querySelector('#account-sync-status');
        const logout = document.querySelector('#account-logout');
        return status && status.textContent.indexOf('已登录') !== -1
          && status.textContent.indexOf('a@example.com') !== -1
          && status.textContent.indexOf('还没有登录') === -1
          && logout && logout.hidden === false;
      }, { timeout: 20000 });
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    const skipReload = await page.$('.dv-splash-skip');
    if (skipReload) await skipReload.click();
    await expectSignedIn();
    await page.evaluate(function () { return window.__go('home'); });
    await page.evaluate(function () { return window.__go('settings'); });
    await expectSignedIn();

    await page.$eval('#account-logout', function (el) { el.click(); });
    await page.waitForFunction(function () {
      return document.querySelector('#account-sync-status').textContent.indexOf('还没有登录') !== -1;
    });
    await page.evaluate(function () { return window.__go('learn'); });
    await page.waitForSelector('#qc', { timeout: 20000 });
    const learned = await page.$eval('#qc', function (el) {
      return el.getAttribute('data-follow') || el.getAttribute('data-word');
    });
    if (await page.$('#inp')) {
      await page.focus('#inp');
      await page.keyboard.type(learned, { delay: 15 });
    }
    await page.waitForSelector('#show', { timeout: 20000 });
    await page.$eval('#show', function (el) { el.click(); });
    await page.waitForSelector('#known');
    await page.$eval('#known', function (el) { el.click(); });
    await page.waitForFunction(function (word) {
      const state = window.__dogverbReadState();
      const books = state && state.books || {};
      return Object.keys(books).some(function (id) { return books[id].cards && books[id].cards[word]; });
    }, {}, learned);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const skip2 = await page.$('.dv-splash-skip');
    if (skip2) await skip2.click();
    await page.waitForFunction(function (word) {
      const state = window.__dogverbReadState && window.__dogverbReadState();
      const books = state && state.books || {};
      return Object.keys(books).some(function (id) { return books[id].cards && books[id].cards[word]; });
    }, { timeout: 20000 }, learned);

    await page.evaluate(function () { return window.__go('settings'); });
    try {
      await page.waitForSelector('#account-email', { timeout: 20000 });
    } catch (err) {
      const dump = await page.evaluate(function () {
        return (document.body && document.body.innerText || '').slice(0, 600);
      });
      console.log('SETTINGS DUMP\n' + dump);
      throw err;
    }
    await page.click('#account-email', { clickCount: 3 });
    await page.type('#account-email', 'b@example.com');
    await page.$eval('#account-send', function (el) { el.click(); });
    await page.waitForFunction(function () {
      return document.querySelector('#account-sync-status').textContent.indexOf('000000') !== -1;
    });
    await page.click('#account-code', { clickCount: 3 });
    await page.type('#account-code', '000000');
    await page.$eval('#account-verify', function (el) { el.click(); });
    await page.waitForFunction(function () {
      return document.querySelector('#account-sync-status').textContent.indexOf('b@example.com') !== -1;
    });
    await page.waitForFunction(function () { return !!localStorage.getItem('foxVocab.accountTestDevice'); });
    await page.$eval('#account-preview', function (el) { el.click(); });
    await page.waitForSelector('#account-confirm:not([disabled])');
    await page.$eval('#account-confirm', function (el) { el.click(); });
    await page.waitForFunction(function () {
      const text = document.querySelector('#account-sync-status').textContent;
      return text.indexOf('已经绑定到另一个账号') !== -1 && text.indexOf('原来的进度没有改动') !== -1;
    });
    await page.evaluate(function () { document.getElementById('account-sync-status').scrollIntoView({ block: 'center' }); });
    await page.screenshot({ path: shot('account-bind-rejected-mobile.png') });
    const afterB = await page.evaluate(function () {
      return fetch('/__account-mock/debug').then(function (res) { return res.json(); });
    });
    const aFinal = afterB.accounts.filter(function (row) { return row.email === 'a@example.com'; })[0];
    const bFinal = afterB.accounts.filter(function (row) { return row.email === 'b@example.com'; })[0];
    assert.deepStrictEqual(aFinal.eventIds, aSecond.eventIds, 'A records stay put');
    const bIds = (bFinal && bFinal.eventIds) || [];
    aFinal.eventIds.forEach(function (id) { assert.ok(bIds.indexOf(id) === -1, 'B must not receive A event ' + id); });
    const leaked = hosts.filter(function (host) { return host.indexOf('supabase.co') !== -1; });
    assert.deepStrictEqual(leaked, [], 'test mode requested ' + leaked.join(','));
    await browser.close();
    console.log('account-ui-mode tests ok; learned ' + learned);
  } finally {
    child.kill();
  }
  if (stderr) console.log(stderr);
}

main().catch(function (err) {
  console.error(err);
  process.exit(1);
});
