// 开屏：方向选择、先有声再静音回退、跳过、播完/出错/超时自动进入、指针/按键取消静音、SW 对视频放行、contain 留边。
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const splash = require('../splash.js');
const ROOT = path.join(__dirname, '..');

function makeEl(tag) {
  const l = {}, attrs = {};
  const el = {
    tagName: tag.toUpperCase(), children: [], get firstChild() { return this.children[0] || null; }, parentNode: null, id: '', className: '', muted: false,
    defaultMuted: false, paused: true, playCalls: 0, pauseCalls: 0, playImpl: null,
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    removeAttribute(k) { delete attrs[k]; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
    addEventListener(t, f) { (l[t] = l[t] || []).push(f); },
    removeEventListener(t, f) { l[t] = (l[t] || []).filter(x => x !== f); },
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

function rejectFirstThenOk(x) {
  let n = 0;
  x.playImpl = () => {
    n++;
    if (n === 1) return Promise.reject(notAllowed());
    return Promise.resolve();
  };
}
function notAllowed() {
  const err = new Error('NotAllowedError');
  err.name = 'NotAllowedError';
  return err;
}
function env(w, h) {
  const body = makeEl('body');
  const timers = []; let now = 0;
  const dl = {}, wl = {};
  const doc = {
    body, createElement: makeEl,
    addEventListener(t, f) { (dl[t] = dl[t] || []).push(f); },
    removeEventListener(t, f) { dl[t] = (dl[t] || []).filter(x => x !== f); },
    fire(t, ev) { (dl[t] || []).slice().forEach(f => f(Object.assign({ target: doc, type: t }, ev || {}))); }
  };
  const win = {
    innerWidth: w, innerHeight: h,
    addEventListener(t, f) { (wl[t] = wl[t] || []).push(f); },
    removeEventListener(t, f) { wl[t] = (wl[t] || []).filter(x => x !== f); },
    fire(t, ev) { (wl[t] || []).slice().forEach(f => f(Object.assign({ target: win, type: t }, ev || {}))); }
  };
  const e = {
    document: doc, window: win,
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
  e.docListeners = dl;
  e.winListeners = wl;
  return e;
}
const flush = () => new Promise(r => setImmediate(r));

(async () => {
  // 方向选择
  assert.strictEqual(splash.pickSrc(390, 844), splash.SRC_PORTRAIT);
  assert.strictEqual(splash.pickSrc(1440, 900), splash.SRC_LANDSCAPE);
  assert.strictEqual(splash.pickSrc(800, 800), splash.SRC_LANDSCAPE, 'square counts as landscape');
  assert.ok(/9x16\.mp4$/.test(splash.SRC_PORTRAIT) && /16x9\.mp4$/.test(splash.SRC_LANDSCAPE));
  assert.ok(splash.isAutoplayBlock({ name: 'NotAllowedError', message: 'play' }));
  assert.ok(!splash.isAutoplayBlock({ name: 'NotSupportedError', message: 'no codec' }));

  // 挂载：先尝试有声（无 muted 属性）、playsinline/autoplay，先于 App 内容插入
  let e = env(390, 844);
  e.body.appendChild(makeEl('nav'));
  let s = splash.start(e);
  assert.strictEqual(e.body.children[0], s.box, 'overlay is first in body');
  assert.strictEqual(s.box.id, 'dv-splash');
  assert.strictEqual(s.video.getAttribute('src'), splash.SRC_PORTRAIT);
  assert.strictEqual(s.video.muted, false);
  assert.ok(!s.video.hasAttribute('muted'), 'first attempt is unmuted');
  assert.ok(s.video.hasAttribute('playsinline') && s.video.hasAttribute('autoplay') && s.video.hasAttribute('webkit-playsinline'));
  assert.strictEqual(s.skip.textContent, '跳过');
  assert.strictEqual(s.video.playCalls, 1);
  assert.ok(!s.usedMutedFallback());
  assert.strictEqual(splash.start(env(1440, 900)).video.getAttribute('src'), splash.SRC_LANDSCAPE);

  // 点跳过：立刻进入，节点移除，按键监听也卸掉
  s.skip.fire('click');
  assert.ok(s.isDone() && !e.body.children.includes(s.box) && s.box.parentNode === null);
  assert.strictEqual(s.video.getAttribute('src'), null, 'src released');
  assert.ok(!(e.docListeners.keydown || []).length, 'keydown listener removed on dismiss');

  // 有声成功后点屏幕：保持有声继续播，不进入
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
  s.video.playImpl = () => Promise.reject(notAllowed());
  s.box.fire('click', { target: s.box }); await flush();
  assert.ok(!s.isDone());

  // pointerdown 在开屏（非跳过）上取消静音
  e = env(390, 844);
  e.document.createElement = tag => {
    const x = makeEl(tag);
    if (tag === 'video') rejectFirstThenOk(x);
    return x;
  };
  s = splash.start(e); await flush();
  assert.ok(s.usedMutedFallback() && !s.isDone());
  assert.strictEqual(s.video.muted, true);
  assert.ok(s.video.hasAttribute('muted'));
  s.video.playCalls = 0;
  s.box.fire('pointerdown', { target: s.box });
  assert.strictEqual(s.video.muted, false, 'pointerdown unmutes');
  assert.strictEqual(s.video.playCalls, 1);
  assert.ok(!s.isDone());

  // keydown 取消静音（静音回退之后）
  e = env(390, 844);
  e.document.createElement = tag => {
    const x = makeEl(tag);
    if (tag === 'video') rejectFirstThenOk(x);
    return x;
  };
  s = splash.start(e); await flush();
  assert.ok(s.usedMutedFallback() && s.video.muted);
  s.video.playCalls = 0;
  e.document.fire('keydown', { target: e.document, key: ' ' });
  assert.strictEqual(s.video.muted, false, 'keydown unmutes');
  assert.strictEqual(s.video.playCalls, 1);
  assert.ok(!s.isDone());

  // pointerdown 落在跳过上：不取消静音；随后 click 立刻进入
  e = env(390, 844);
  e.document.createElement = tag => {
    const x = makeEl(tag);
    if (tag === 'video') rejectFirstThenOk(x);
    return x;
  };
  s = splash.start(e); await flush();
  assert.ok(s.usedMutedFallback() && s.video.muted);
  s.video.playCalls = 0;
  s.box.fire('pointerdown', { target: s.skip });
  assert.strictEqual(s.video.muted, true, 'pointerdown on skip does not unmute');
  assert.strictEqual(s.video.playCalls, 0);
  s.skip.fire('click', { target: s.skip });
  assert.ok(s.isDone() && !e.body.children.includes(s.box));

  // 播完自动进入
  e = env(390, 844); s = splash.start(e); s.video.fire('playing'); e.advance(10000);
  assert.ok(!s.isDone()); s.video.fire('ended'); assert.ok(s.isDone() && !e.body.children.includes(s.box));

  // video error
  e = env(390, 844); s = splash.start(e); s.video.fire('error'); assert.ok(s.isDone());

  // NotAllowedError：静音回退，不关闭开屏
  e = env(390, 844);
  e.document.createElement = tag => {
    const x = makeEl(tag);
    if (tag === 'video') rejectFirstThenOk(x);
    return x;
  };
  s = splash.start(e); await flush();
  assert.ok(!s.isDone(), 'NotAllowedError falls back, does not dismiss');
  assert.ok(s.usedMutedFallback());
  assert.strictEqual(s.video.muted, true);
  assert.ok(s.video.hasAttribute('muted'));
  assert.ok(s.video.playCalls >= 2, 'unmuted attempt then muted fallback');

  // 有声和静音都被拒：进入 App
  e = env(390, 844);
  e.document.createElement = tag => {
    const x = makeEl(tag);
    if (tag === 'video') x.playImpl = () => Promise.reject(notAllowed());
    return x;
  };
  s = splash.start(e); await flush();
  // both attempts used the same rejecting playImpl
  assert.ok(s.isDone() && !e.body.children.includes(s.box), 'both play() rejected → dismiss');
  assert.ok(s.usedMutedFallback());

  // 第一次非自动播放策略错误：直接进入（不走静音回退）
  e = env(390, 844);
  e.document.createElement = tag => {
    const x = makeEl(tag);
    if (tag === 'video') {
      x.playImpl = () => {
        const err = new Error('no codec');
        err.name = 'NotSupportedError';
        return Promise.reject(err);
      };
    }
    return x;
  };
  s = splash.start(e); await flush();
  assert.ok(s.isDone());
  assert.ok(!s.usedMutedFallback(), 'non-autoplay rejection dismisses without muted fallback');

  // play() 同步抛出 NotAllowedError：静音回退
  e = env(390, 844);
  e.document.createElement = tag => {
    const x = makeEl(tag);
    if (tag === 'video') {
      let n = 0;
      x.playImpl = () => {
        n++;
        if (n === 1) throw notAllowed();
        return Promise.resolve();
      };
    }
    return x;
  };
  s = splash.start(e); await flush();
  assert.ok(!s.isDone() && s.usedMutedFallback() && s.video.muted);

  // play() 同步抛出其它错误：进入
  e = env(390, 844);
  e.document.createElement = tag => { const x = makeEl(tag); if (tag === 'video') x.playImpl = () => { throw new Error('boom'); }; return x; };
  s = splash.start(e); assert.ok(s.isDone()); assert.ok(!s.usedMutedFallback());

  // 2.5s 内没开始播放：进入（覆盖两次尝试）
  e = env(390, 844);
  e.document.createElement = tag => {
    const x = makeEl(tag);
    if (tag === 'video') x.playImpl = () => new Promise(() => { /* hanging play */ });
    return x;
  };
  s = splash.start(e);
  e.advance(splash.START_MS - 1); assert.ok(!s.isDone()); e.advance(2); assert.ok(s.isDone());

  // 开始播放后清掉启动超时；绝对上限 11.5s
  e = env(390, 844); s = splash.start(e); e.advance(1000); s.video.fire('playing');
  e.advance(5000); assert.ok(!s.isDone(), 'start timer cleared once playing');
  e.advance(splash.CAP_MS - 5000 + 1); assert.ok(s.isDone(), 'absolute cap dismisses');

  // 第一次被拒后启动超时仍在：不会因第一次拒绝而关闭
  e = env(390, 844);
  e.document.createElement = tag => {
    const x = makeEl(tag);
    if (tag === 'video') {
      let n = 0;
      x.playImpl = () => { n++; if (n === 1) return Promise.reject(notAllowed()); return new Promise(() => {}); };
    }
    return x;
  };
  s = splash.start(e); await flush();
  assert.ok(!s.isDone() && s.usedMutedFallback());
  e.advance(splash.START_MS - 1); assert.ok(!s.isDone(), 'start timeout still covers muted fallback');
  e.advance(2); assert.ok(s.isDone());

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
  assert.ok(html.indexOf('splash.js?v=2') > html.indexOf('<body>') && html.indexOf('splash.js?v=2') < html.indexOf('<nav id="nav"'));
  assert.ok(sw.includes('./splash.js?v=2'));
  assert.ok(html.includes('style.css?v=37') && sw.includes('./style.css?v=37'));
  assert.ok(html.includes('sw.js?v=47') && sw.includes("const CACHE = 'dog-verb-shell-v57'"));
  assert.ok(!/SHELL = \[[\s\S]*\.mp4[\s\S]*\];/.test(sw.split('self.addEventListener')[0].split('const SHELL')[1]), 'mp4 not precached');
  assert.ok(css.includes('#dv-splash{position:fixed;inset:0') && css.includes('object-fit:contain') && !/#dv-splash[\s\S]*object-fit:cover/.test(css));
  assert.ok(css.includes('#FFFCF7') && css.includes('env(safe-area-inset-top)') && css.includes('env(safe-area-inset-right)'));
  for (const f of ['DogVerb_splash-final-10s_v3_9x16.mp4', 'DogVerb_splash-final-10s_v3_16x9.mp4']) assert.ok(fs.statSync(path.join(ROOT, 'assets/splash', f)).size > 1e6);
  assert.ok(splash.SRC_PORTRAIT.includes('assets/splash/') && fs.existsSync(path.join(ROOT, splash.SRC_PORTRAIT)) && fs.existsSync(path.join(ROOT, splash.SRC_LANDSCAPE)));
  // 钉子：开屏仍是 splash.js?v=2，且在导航之前。sync-app.js 不动。
  assert.ok(html.includes('sync-app.js?v=42') && html.includes('app.js?v=51"') && html.includes('sync-prep.js?v=34'));
  console.log('splash.test.js ok');
})().catch(err => { console.error(err); process.exit(1); });
