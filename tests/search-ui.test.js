// 搜索条走学习卡的 detail()，离线时词书仍能打开，分片没缓存就只提示、不抛错。
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const dir = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');

function boot(setup) {
  const html = read('index.html').replace(/<script src=.*<\/script>/g, '');
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/' });
  const w = dom.window;
  const store = {};
  Object.defineProperty(w, 'localStorage', { value: { getItem: k => store[k] ?? null, setItem: (k, v) => store[k] = String(v), removeItem: k => delete store[k] } });
  w.alert = () => {}; w.scrollTo = () => {};
  w.Audio = function (src) { this.src = src; this.play = () => Promise.resolve(); this.pause = () => {}; };
  w.__bookLoader = file => { w.eval(read(String(file).split('?')[0])); return Promise.resolve(); };
  if (setup) setup(w);
  for (const f of ['vendor/ts-fsrs.umd.js', 'data/books-index.js', 'data/example-zh.js', 'data/t2s.js', 'data/senses.js', 'data/core.js', 'core.js', 'dict-lookup.js', 'app.js']) w.eval(read(f));
  return w.__ready.then(() => w);
}
const q = (w, s) => w.document.querySelector(s);
async function waitFor(fn, label) {
  for (let i = 0; i < 80; i++) {
    if (fn()) return;
    await new Promise(r => setTimeout(r, 25));
  }
  throw new Error(label || 'timeout');
}

(async () => {
  const errors = [];
  let w = await boot(win => {
    win.console.error = (...args) => { errors.push(args.map(String).join(' ')); };
    win.fetch = url => {
      const name = String(url).split('?')[0].split('/').pop();
      const file = path.join(dir, 'data', 'dict', name);
      if (!fs.existsSync(file)) return Promise.resolve({ ok: false, status: 404, text: async () => '' });
      return Promise.resolve({ ok: true, status: 200, text: async () => fs.readFileSync(file, 'utf8') });
    };
  });
  assert.ok(q(w, '#lookup-q'), 'search field is on the home screen');
  assert.strictEqual(q(w, '#lookup-q').getAttribute('placeholder'), '搜索任意英文单词');
  q(w, '#lookup-q').value = 'serend';
  q(w, '#lookup-q').dispatchEvent(new w.Event('input', { bubbles: true }));
  await waitFor(() => q(w, '#lookup-suggest') && q(w, '#lookup-suggest').textContent.includes('serendipity'), 'serend suggestions');
  assert.ok(q(w, '#lookup-suggest button[data-w="serendipity"]'));
  q(w, '#lookup-suggest button[data-w="serendipity"]').click();
  await waitFor(() => q(w, '.detail .dhead') && q(w, '.detail .dhead').textContent.includes('serendipity'), 'dict detail');
  assert.ok(q(w, '.detail').textContent.includes('偶然'), q(w, '.detail').textContent.slice(0, 180));
  assert.ok(q(w, 'a[href="https://www.oxfordlearnersdictionaries.com/definition/english/serendipity"][target="_blank"]'));
  assert.ok(q(w, 'a[href="https://www.collinsdictionary.com/dictionary/english/serendipity"][target="_blank"]'));
  assert.ok(q(w, '#lookup-say') && q(w, '#lookup-add') && q(w, '#lookup-add').textContent.includes('加入生词本'));
  q(w, '#lookup-say').click();
  assert.strictEqual(w.__lastSpoken.url, 'https://dict.youdao.com/dictvoice?audio=serendipity&type=1');

  w.__go('lookup', 'credit');
  await waitFor(() => q(w, '.detail .dhead') && q(w, '.detail .dhead').textContent.includes('credit'), 'book detail');
  await waitFor(() => !w.__loadedBooks().includes('ielts-toefl-full') && !w.__loadedBooks().includes('kaoyan'), 'search unloads other books');
  assert.ok(q(w, '.detail').textContent.includes('信用'));
  assert.ok(q(w, '.ex'), 'book result reuses the study-card example block');
  q(w, '#lookup-add').click();
  assert.ok((w.__state().books['ielts-toefl-core'].today || []).includes('credit'));
  assert.ok(!w.__loadedBooks().includes('ielts-toefl-full'), 'search does not leave another book open');

  w.__go('lookup', 'xyzzyqqq');
  await waitFor(() => q(w, '#lookup-miss'), 'miss state');
  assert.ok(q(w, '#lookup-miss').textContent.includes('没有找到这个词'));
  assert.ok(q(w, '#lookup-miss').textContent.includes('xyzzyqqq'));
  assert.ok(!q(w, '#lookup-offline'));
  assert.deepStrictEqual(errors, []);
  w.close();

  errors.length = 0;
  const loads = [];
  w = await boot(win => {
    win.console.error = (...args) => { errors.push(args.map(String).join(' ')); };
    Object.defineProperty(win.navigator, 'onLine', { configurable: true, get: () => false });
    win.fetch = () => Promise.reject(new Error('offline'));
    win.__bookLoader = file => { loads.push(file); win.eval(read(String(file).split('?')[0])); return Promise.resolve(); };
  });
  const loadedAfterBoot = loads.slice();
  w.__go('lookup', 'credit');
  await waitFor(() => q(w, '.detail') && q(w, '.detail').textContent.includes('信用'), 'offline book hit');
  assert.ok(!q(w, '#lookup-offline'), 'a book hit does not show the offline dict note');
  assert.deepStrictEqual(loads, loadedAfterBoot, 'offline book search does not request other books');
  w.__go('lookup', 'serendipity');
  await waitFor(() => q(w, '#lookup-offline'), 'offline dict miss');
  assert.strictEqual(q(w, '#lookup-offline').textContent, '离线时只能查词书里和已缓存的词');
  assert.ok(q(w, '#lookup-q'), 'search field still usable');
  assert.ok(q(w, '#nav'), 'nav still there');
  assert.deepStrictEqual(loads, loadedAfterBoot);
  assert.deepStrictEqual(errors, []);
  w.__go('home');
  assert.ok(q(w, '#lookup-q') && q(w, '#newword'));
  console.log('search-ui tests ok');
  w.close();
  process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
