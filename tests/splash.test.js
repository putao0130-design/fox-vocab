// 开屏：方向选择、跳过、播完/出错/超时/play 被拒自动进入、点屏幕取消静音、SW 对视频放行。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const splash = require('../splash.js');
const ROOT = path.join(__dirname, '..');

function makeEl(tag) {
  const l = {}, attrs = {};
  const el = {
    tagName: tag.toUpperCase(), children: [], get firstChild() { return this.children[0] || null; }, parentNode: null, id: '', className: '', muted: false,
    paused: true, playCalls: 0, pauseCalls: 0, playImpl: null,
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    removeAttribute(k) { delete attrs[k]; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
    addEventListener(t, f) { (l[t] = l[t] || []).push(f); },
    fire(t, ev) { (l[t] || []).slice().forEach(f => f(Object.assign({ target: el, type: t }, ev || {}))); },
    appendChild(c) { c.parentNode = el; el.children.push(c); return c; },
    insertBefore(c) { c.parentNode = el; el.children.unshift(c); return c; },
    remove() { if (el.parentNode) { el.parentNode.children = el.parentNode.children.filter(x => x !== el); el.parentNode = null; } },
    closest(sel) { return sel === '.dv-splash-skip' && el.className === 'dv-splash-skip' ? el : null; },
    play() { el.playCalls++; return el.playImpl ? el.playImpl() : Promise.resolve(); },
    pause() { el.pauseCalls++; },
    load() {}
  };
  return el;
}
function env(w, h, opts) {
  opts = opts || {};
  const body = makeEl('body');
  const timers = []; let now = 0;
  const doc = { body, createElement: makeEl };
  const e = {
    document: doc, window: { innerWidth: w, innerHeight: h },
    setTimeout(f, ms) { const t = { f, at: now + ms, on: true }; timers.push(t); return t; },
    clearTimeout(t) { if (t) t.on = false; }
  };
  e.advance = function (ms) {
    const end = now + ms;
    for (;;) {
      const due = timers.filter(t => t.on && t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      due.on = false; now = due.at; due.f();
    }
    now = end;
  };
  e.body = body;
  return e;
}
const flush = () => new Promise(r => setImmediate(r));

(async () => {
  // 方向选择
  assert.strictEqual(splash.pickSrc(390, 844), splash.SRC_PORTRAIT);
  assert.strictEqual(splash.pickSrc(1440, 900), splash.SRC_LANDSCAPE);
  assert.strictEqual(splash.pickSrc(800, 800), splash.SRC_LANDSCAPE, 'square counts as landscape');
  assert.ok(/9x16\.mp4$/.test(splash.SRC_PORTRAIT) && /16x9\.mp4$/.test(splash.SRC_LANDSCAPE));

  // 挂载：muted/playsinline/autoplay，先于 App 内容插入
  let e = env(390, 844);
  e.body.appendChild(makeEl('nav'));
  let s = splash.start(e);
  assert.strictEqual(e.body.children[0], s.box, 'overlay is first in body');
  assert.strictEqual(s.box.id, 'dv-splash');
  assert.strictEqual(s.video.getAttribute('src'), splash.SRC_PORTRAIT);
  assert.ok(s.video.muted && s.video.hasAttribute('muted') && s.video.hasAttribute('playsinline') && s.video.hasAttribute('autoplay') && s.video.hasAttribute('webkit-playsinline'));
  assert.strictEqual(s.skip.textContent, '跳过');
  assert.strictEqual(s.video.playCalls, 1);
  assert.strictEqual(splash.start(env(1440, 900)).video.getAttribute('src'), splash.SRC_LANDSCAPE);

  // 点跳过：立刻进入，节点移除
  s.skip.fire('click');
  assert.ok(s.isDone() && !e.body.children.includes(s.box) && s.box.parentNode === null);
  assert.strictEqual(s.video.getAttribute('src'), null, 'src released');

  // 点屏幕（非跳过）：取消静音继续播，不进入
  e = env(390, 844); s = splash.start(e);
  s.video.fire('playing');
  s.video.playCalls = 0;
  s.box.fire('click', { target: s.box });
  assert.strictEqual(s.video.muted, false); assert.strictEqual(s.video.playCalls, 1); assert.ok(!s.isDone());
  s.video.muted = true;
  s.box.fire('click', { target: s.video });
  assert.strictEqual(s.video.muted, false);
  // 点跳过按钮冒泡到 box 也不取消静音
  s.video.muted = true;
  s.box.fire('click', { target: s.skip });
  assert.strictEqual(s.video.muted, true, 'tap on skip does not unmute');
  // 取消静音时 play() 被拒也不关闭开屏
  s.video.playImpl = () => Promise.reject(new Error('NotAllowed'));
  s.box.fire('click', { target: s.box }); await flush();
  assert.ok(!s.isDone());

  // 播完自动进入
  e = env(390, 844); s = splash.start(e); s.video.fire('playing'); e.advance(10000);
  assert.ok(!s.isDone()); s.video.fire('ended'); assert.ok(s.isDone() && !e.body.children.includes(s.box));

  // video error
  e = env(390, 844); s = splash.start(e); s.video.fire('error'); assert.ok(s.isDone());

  // play() 被拒
  e = env(390, 844);
  e.document.createElement = tag => { const x = makeEl(tag); if (tag === 'video') x.playImpl = () => Promise.reject(new Error('NotAllowedError')); return x; };
  s = splash.start(e); await flush(); assert.ok(s.isDone() && !e.body.children.includes(s.box));

  // play() 同步抛错
  e = env(390, 844);
  e.document.createElement = tag => { const x = makeEl(tag); if (tag === 'video') x.playImpl = () => { throw new Error('boom'); }; return x; };
  s = splash.start(e); assert.ok(s.isDone());

  // 2.5s 内没开始播放：进入
  e = env(390, 844); s = splash.start(e);
  e.advance(splash.START_MS - 1); assert.ok(!s.isDone()); e.advance(2); assert.ok(s.isDone());

  // 开始播放后清掉启动超时；绝对上限 11.5s
  e = env(390, 844); s = splash.start(e); e.advance(1000); s.video.fire('playing');
  e.advance(5000); assert.ok(!s.isDone(), 'start timer cleared once playing');
  e.advance(splash.CAP_MS - 5000 + 1); assert.ok(s.isDone(), 'absolute cap dismisses');

  // 播放中缓冲卡住：进入；恢复则不进入
  e = env(390, 844); s = splash.start(e); s.video.fire('playing'); e.advance(3000);
  s.video.fire('waiting'); e.advance(2000); s.video.fire('playing'); e.advance(2000); assert.ok(!s.isDone(), 'recovered stall keeps playing');
  s.video.fire('waiting'); e.advance(splash.STALL_MS + 1); assert.ok(s.isDone(), 'stall dismisses');

  // 无 body：不崩
  assert.strictEqual(splash.start({ document: { body: null }, window: {}, setTimeout() {}, clearTimeout() {} }), null);

  // 接线：index.html / sw.js / style.css
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(html.indexOf('splash.js?v=1') > html.indexOf('<body>') && html.indexOf('splash.js?v=1') < html.indexOf('<nav id="nav"'));
  assert.ok(sw.includes('./splash.js?v=1'));
  assert.ok(!/SHELL = \[[\s\S]*\.mp4[\s\S]*\];/.test(sw.split('self.addEventListener')[0].split('const SHELL')[1]), 'mp4 not precached');
  assert.ok(css.includes('#dv-splash{position:fixed;inset:0') && css.includes('object-fit:cover') && css.includes('#FFFCF7') && css.includes('env(safe-area-inset-top)') && css.includes('env(safe-area-inset-right)'));
  for (const f of ['DogVerb_splash-final-10s_v3_9x16.mp4', 'DogVerb_splash-final-10s_v3_16x9.mp4']) assert.ok(fs.statSync(path.join(ROOT, 'assets/splash', f)).size > 1e6);
  assert.ok(splash.SRC_PORTRAIT.includes('assets/splash/') && fs.existsSync(path.join(ROOT, splash.SRC_PORTRAIT)) && fs.existsSync(path.join(ROOT, splash.SRC_LANDSCAPE)));
  // 钉子：sync-app.js 不动
  assert.ok(html.includes('sync-app.js?v=42') && html.includes('app.js?v=48"'));
  console.log('splash.test.js ok');
})().catch(err => { console.error(err); process.exit(1); });
