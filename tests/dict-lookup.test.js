// 查词：词书命中优先、离线词典命中、找不到。分片不进 SHELL，由 service worker 运行时缓存。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const DL = require('../dict-lookup.js');
const ROOT = path.join(__dirname, '..');

const thin = { word: 'credit', ipa: '/x/', pos: 'n.', meaning: '薄', examples: [] };
const rich = { word: 'credit', ipa: '/ˈkredɪt/', pos: 'n.', meaning: '信用', examples: ['You need credit.'], senses: [{ pos: 'n.', gloss: '信用' }], affix: 'cred' };
const withExample = { word: 'credit', ipa: '/ˈkredɪt/', pos: 'n.', meaning: '信用；信任', examples: ['Pay on credit.'] };
const rows = [
  ['credit', '/ˈkredɪt/', 'n.', '词典里的信用'],
  ['serendipitous', '/ˌserənˈdɪpɪtəs/', 'adj.', '偶然发现的'],
  ['serendipity', '/ˌserənˈdɪpɪtɪ/', 'n.', '偶然发现珍宝的运气']
];

const book = DL.lookup('Credit', [[thin], [withExample], [rich]], rows);
assert.strictEqual(book.kind, 'book');
assert.strictEqual(book.entry, rich, 'senses + affix + examples beat a thinner copy and the dictionary');
assert.strictEqual(book.shardMissing, false);
assert.strictEqual(DL.offlineNote(book), '');
assert.ok(DL.richness(withExample) > DL.richness(thin));

const dict = DL.lookup('serendipity', [[{ word: 'credit', meaning: '信用', examples: ['e'] }]], rows);
assert.strictEqual(dict.kind, 'dict');
assert.strictEqual(dict.entry.word, 'serendipity');
assert.strictEqual(dict.entry.meaning, '偶然发现珍宝的运气');
assert.strictEqual(dict.entry.ipa, '/ˌserənˈdɪpɪtɪ/');
assert.deepStrictEqual(dict.entry.examples, []);

const miss = DL.lookup('xyzzyqqq', [[{ word: 'credit', meaning: '信用', examples: [] }]], rows);
assert.strictEqual(miss.kind, 'miss');
assert.strictEqual(miss.entry, null);
assert.strictEqual(miss.shardMissing, false);
assert.strictEqual(DL.offlineNote(miss), '');

const hinted = DL.lookup('serendipiti', [], rows);
assert.strictEqual(hinted.kind, 'miss');
assert.strictEqual(hinted.hint, 'serendipity');

const offline = DL.lookup('serendipity', [], null);
assert.strictEqual(offline.kind, 'miss');
assert.strictEqual(offline.shardMissing, true);
assert.strictEqual(DL.offlineNote(offline), '离线时只能查词书里和已缓存的词');
const offlineBook = DL.lookup('credit', [[withExample]], null);
assert.strictEqual(offlineBook.kind, 'book');
assert.strictEqual(DL.offlineNote(offlineBook), '');

const suggestions = DL.suggest('serend', [[{ word: 'credit', meaning: '信用' }]], rows, 8);
assert.ok(suggestions.some(item => item.word === 'serendipity'));
assert.ok(suggestions.some(item => item.word === 'serendipitous'));
assert.ok(!suggestions.some(item => item.word === 'credit'));
const preferBook = DL.suggest('cre', [[{ word: 'credit', meaning: '词书义', examples: ['e'] }]], rows, 8);
const creditSug = preferBook.find(item => item.word === 'credit');
assert.ok(creditSug && creditSug.source === 'book' && creditSug.meaning === '词书义');

const shards = {};
const shardWin = { __registerDictShard: (id, list) => { shards[id] = list; } };
const dictDir = path.join(ROOT, 'data', 'dict');
const files = fs.readdirSync(dictDir).filter(name => /^[a-z]\.js$/.test(name));
assert.strictEqual(files.length, 26);
let total = 0;
for (const name of files) {
  const text = fs.readFileSync(path.join(dictDir, name), 'utf8');
  assert.ok(text.startsWith('/* ECDICT © Linwei (skywind3000), MIT.'), name);
  vm.runInNewContext(text, { window: shardWin });
  const id = name[0];
  assert.ok(Array.isArray(shards[id]) && shards[id].length, name);
  for (let i = 1; i < shards[id].length; i++) assert.ok(shards[id][i - 1][0] < shards[id][i][0], name);
  total += shards[id].length;
}
assert.ok(total >= 50000 && total <= 100000, 'headwords ' + total);
const real = DL.lookup('serendipity', [], shards.s);
assert.strictEqual(real.kind, 'dict');
assert.ok(real.entry.meaning.includes('偶然'));
const realMiss = DL.lookup('xyzzyqqq', [], shards.z);
assert.strictEqual(realMiss.kind, 'miss');
assert.strictEqual(realMiss.entry, null);
const realBook = DL.lookup('credit', [[rich]], shards.c);
assert.strictEqual(realBook.kind, 'book');
assert.strictEqual(realBook.entry, rich);
const realSug = DL.suggest('serend', [], shards.s, 8);
assert.ok(realSug.some(item => item.word === 'serendipity'));

const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
assert.ok(appJs.includes('detail(w)') || appJs.includes('detail(entry)') || appJs.includes('return detail('));
assert.ok(appJs.includes('加入生词本') && appJs.includes('oxfordlearnersdictionaries.com/definition/english/') && appJs.includes('collinsdictionary.com/dictionary/english/'));
assert.ok(appJs.includes('offlineNote') && appJs.includes("const DICT_CACHE = 'dog-verb-dict-v1'"));
assert.ok(appJs.includes('function coreBlock') && appJs.includes('coreBlock(w)'), 'search results go through detail(), which includes the core block');
assert.ok(html.indexOf('splash.js?v=2') > html.indexOf('<body>') && html.indexOf('splash.js?v=2') < html.indexOf('<nav id="nav"'));
assert.ok(html.indexOf('dict-lookup.js?v=1') < html.indexOf('app.js?v=59'));
const shell = sw.slice(sw.indexOf('const SHELL'), sw.indexOf('self.addEventListener'));
assert.ok(!shell.includes('data/dict'), 'dict shards are not precached');
assert.ok(sw.includes("const DICT_CACHE = 'dog-verb-dict-v1'"));
assert.ok(sw.includes('key !== DICT_CACHE'));

function loadSw() {
  const listeners = {};
  const pages = Object.create(null);
  const fetchCalls = [];
  const cache = {
    put: async function (req, res) {
      pages[req.url] = await res.text();
    },
    match: async function (req) {
      if (!Object.prototype.hasOwnProperty.call(pages, req.url)) return undefined;
      const body = pages[req.url];
      return { ok: true, status: 200, text: async function () { return body; }, clone: function () { return this; } };
    }
  };
  let fetchImpl = async function () { return { ok: true, status: 200, text: async function () { return 'SHARD'; }, clone: function () { return { ok: true, text: async function () { return 'SHARD'; } }; } }; };
  const self = { addEventListener: function (type, fn) { (listeners[type] = listeners[type] || []).push(fn); } };
  vm.runInNewContext(sw, {
    self: self, caches: { open: async function () { return cache; }, match: cache.match, keys: async function () { return []; }, delete: async function () { return true; } },
    fetch: function (req, init) { fetchCalls.push({ req: req, init: init }); return fetchImpl(req, init); },
    URL: URL, Promise: Promise, Response: Response, Object: Object, console: console
  }, { filename: 'sw.js' });
  return {
    fetchCalls: fetchCalls,
    pages: pages,
    setFetch: function (fn) { fetchImpl = fn; },
    dispatch: function (request) {
      let pending = null;
      (listeners.fetch || []).forEach(function (fn) { fn({ request: request, respondWith: function (p) { pending = Promise.resolve(p); } }); });
      return pending;
    }
  };
}

(async function () {
  const runtime = loadSw();
  const url = 'https://example.test/fox-vocab/data/dict/s.js?v=1';
  const req = { method: 'GET', mode: 'cors', url: url, destination: '' };
  runtime.setFetch(async function () {
    return { ok: true, status: 200, clone: function () { return { text: async function () { return 'window.__registerDictShard("s",[]);'; } }; }, text: async function () { return 'window.__registerDictShard("s",[]);'; } };
  });
  const first = await runtime.dispatch(req);
  assert.strictEqual(await first.text(), 'window.__registerDictShard("s",[]);');
  assert.strictEqual(runtime.fetchCalls.length, 1);
  assert.strictEqual(runtime.pages[url], 'window.__registerDictShard("s",[]);');
  const second = await runtime.dispatch(req);
  assert.strictEqual(await second.text(), 'window.__registerDictShard("s",[]);');
  assert.strictEqual(runtime.fetchCalls.length, 1, 'a cached shard is served without another request');
  const failed = loadSw();
  failed.setFetch(async function () { throw new Error('offline'); });
  const missRes = await failed.dispatch(req);
  assert.strictEqual(missRes.status, 504);
  console.log('dict-lookup tests ok;', total, 'headwords');
})().catch(err => { console.error(err); process.exit(1); });
