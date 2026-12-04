/* Dog Verb 开屏：每次打开都播一段 10 秒视频，叠在 App 之上（App 在下面照常启动）。
   竖屏播 9x16，横屏播 16x9。先尝试有声播放；被自动播放策略拦截时改静音播，用户点屏幕或按键再开声。
   点「跳过」立刻进入；播完自动进入。视频加载失败 / 离线无缓存 / 静音播放也被拒 / 卡住：直接进入 App，不会卡住或黑屏。 */
(function (root) {
  'use strict';
  var SRC_PORTRAIT = 'assets/splash/DogVerb_splash-final-10s_v3_9x16.mp4';
  var SRC_LANDSCAPE = 'assets/splash/DogVerb_splash-final-10s_v3_16x9.mp4';
  var START_MS = 2500;   // 这么久还没开始播放就放弃（覆盖有声尝试和静音回退）
  var STALL_MS = 2500;   // 播放中缓冲（waiting）卡住这么久就放弃
  var CAP_MS = 11500;    // 开始播放后的绝对上限（视频 10 秒）

  function pickSrc(w, h) { return h > w ? SRC_PORTRAIT : SRC_LANDSCAPE; }

  function isAutoplayBlock(err) {
    if (!err) return false;
    var name = err.name || '';
    var msg = String(err.message || err);
    if (name === 'NotAllowedError') return true;
    return /NotAllowedError|autoplay|user gesture|user didn't interact|not allowed/i.test(name + ' ' + msg);
  }

  function isSkipTarget(t, skip) {
    return t === skip || (t && t.closest && t.closest('.dv-splash-skip'));
  }

  function start(env) {
    var doc = env.document, win = env.window;
    var setT = env.setTimeout, clearT = env.clearTimeout;
    var body = doc && doc.body;
    if (!body) return null;
    var done = false, startTimer = 0, stallTimer = 0, capTimer = 0, playing = false, usedMutedFallback = false;

    var box = doc.createElement('div');
    box.id = 'dv-splash';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', '开屏动画');
    var video = doc.createElement('video');
    video.className = 'dv-splash-video';
    video.muted = false;
    video.defaultMuted = false;
    video.autoplay = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('autoplay', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('aria-hidden', 'true');
    var src = pickSrc(win.innerWidth, win.innerHeight);
    video.setAttribute('src', src);
    var skip = doc.createElement('button');
    skip.type = 'button';
    skip.className = 'dv-splash-skip';
    skip.textContent = '跳过';
    box.appendChild(video);
    box.appendChild(skip);

    function unmute() {
      if (done) return;
      video.muted = false;
      video.defaultMuted = false;
      try { video.removeAttribute('muted'); } catch (e) {}
      try {
        var p = video.play();
        if (p && p.catch) p.catch(function () { /* 取消静音失败也继续静音播 */ });
      } catch (e) {}
    }

    function onPointerDown(ev) {
      if (done) return;
      if (isSkipTarget(ev && ev.target, skip)) return;
      unmute();
    }

    function onKeyDown(ev) {
      if (done) return;
      if (isSkipTarget(ev && ev.target, skip)) return;
      unmute();
    }

    function dismiss() {
      if (done) return;
      done = true;
      clearT(startTimer); clearT(stallTimer); clearT(capTimer);
      try { if (box.removeEventListener) box.removeEventListener('pointerdown', onPointerDown); } catch (e) {}
      try { if (box.removeEventListener) box.removeEventListener('click', onPointerDown); } catch (e) {}
      try { if (doc.removeEventListener) doc.removeEventListener('keydown', onKeyDown); } catch (e) {}
      try { if (win && win.removeEventListener) win.removeEventListener('keydown', onKeyDown); } catch (e) {}
      try { video.pause(); } catch (e) {}
      try { video.removeAttribute('src'); if (video.load) video.load(); } catch (e) {}
      if (box.remove) box.remove(); else if (box.parentNode) box.parentNode.removeChild(box);
    }

    function playMutedFallback() {
      if (done) return;
      usedMutedFallback = true;
      try { box.setAttribute('data-muted-fallback', '1'); } catch (e) {}
      video.muted = true;
      video.defaultMuted = true;
      try { video.setAttribute('muted', ''); } catch (e) {}
      try {
        var p = video.play();
        if (p && p.catch) p.catch(function () { if (!done) dismiss(); });
      } catch (e) { if (!done) dismiss(); }
    }

    function onFirstPlayRejected(err) {
      if (done) return;
      if (isAutoplayBlock(err)) playMutedFallback();
      else dismiss();
    }

    skip.addEventListener('click', function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      dismiss();
    });
    box.addEventListener('pointerdown', onPointerDown);
    box.addEventListener('click', onPointerDown);
    if (doc.addEventListener) doc.addEventListener('keydown', onKeyDown);
    if (win && win.addEventListener) win.addEventListener('keydown', onKeyDown);
    video.addEventListener('ended', dismiss);
    video.addEventListener('error', dismiss);
    video.addEventListener('playing', function () {
      if (done) return;
      clearT(startTimer); clearT(stallTimer);
      if (!playing) { playing = true; capTimer = setT(dismiss, CAP_MS); }
    });
    video.addEventListener('waiting', function () {
      if (done || !playing) return;
      clearT(stallTimer);
      stallTimer = setT(dismiss, STALL_MS);
    });

    startTimer = setT(dismiss, START_MS);
    if (body.firstChild && body.insertBefore) body.insertBefore(box, body.firstChild); else body.appendChild(box);
    try {
      var pr = video.play();
      if (pr && pr.catch) pr.catch(onFirstPlayRejected);
    } catch (e) { onFirstPlayRejected(e); }
    return {
      dismiss: dismiss, box: box, video: video, skip: skip,
      isDone: function () { return done; },
      usedMutedFallback: function () { return usedMutedFallback; }
    };
  }

  var api = { pickSrc: pickSrc, start: start, isAutoplayBlock: isAutoplayBlock, SRC_PORTRAIT: SRC_PORTRAIT, SRC_LANDSCAPE: SRC_LANDSCAPE, START_MS: START_MS, STALL_MS: STALL_MS, CAP_MS: CAP_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    try {
      start({ document: root.document, window: root, setTimeout: root.setTimeout.bind(root), clearTimeout: root.clearTimeout.bind(root) });
    } catch (e) {
      var el = root.document && root.document.getElementById('dv-splash');
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
  }
})(typeof window !== 'undefined' ? window : this);
