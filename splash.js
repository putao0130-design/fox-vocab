/* Dog Verb 开屏：每次打开都播一段 10 秒视频，叠在 App 之上（App 在下面照常启动）。
   竖屏播 9x16，横屏播 16x9。点「跳过」立刻进入；播完自动进入；点屏幕其他地方取消静音。
   视频加载失败 / 离线无缓存 / 自动播放被拒 / 卡住：直接进入 App，不会卡住或黑屏。 */
(function (root) {
  'use strict';
  var SRC_PORTRAIT = 'assets/splash/DogVerb_splash-final-10s_v3_9x16.mp4';
  var SRC_LANDSCAPE = 'assets/splash/DogVerb_splash-final-10s_v3_16x9.mp4';
  var START_MS = 2500;   // 这么久还没开始播放就放弃
  var STALL_MS = 2500;   // 播放中缓冲（waiting）卡住这么久就放弃
  var CAP_MS = 11500;    // 开始播放后的绝对上限（视频 10 秒）

  function pickSrc(w, h) { return h > w ? SRC_PORTRAIT : SRC_LANDSCAPE; }

  function start(env) {
    var doc = env.document, win = env.window;
    var setT = env.setTimeout, clearT = env.clearTimeout;
    var body = doc && doc.body;
    if (!body) return null;
    var done = false, startTimer = 0, stallTimer = 0, capTimer = 0, playing = false;

    var box = doc.createElement('div');
    box.id = 'dv-splash';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', '开屏动画');
    var video = doc.createElement('video');
    video.className = 'dv-splash-video';
    video.muted = true;
    video.defaultMuted = true;
    video.autoplay = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('muted', '');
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

    function dismiss() {
      if (done) return;
      done = true;
      clearT(startTimer); clearT(stallTimer); clearT(capTimer);
      try { video.pause(); } catch (e) {}
      try { video.removeAttribute('src'); if (video.load) video.load(); } catch (e) {}
      if (box.remove) box.remove(); else if (box.parentNode) box.parentNode.removeChild(box);
    }

    skip.addEventListener('click', function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      dismiss();
    });
    box.addEventListener('click', function (ev) {
      if (done) return;
      var t = ev && ev.target;
      if (t === skip || (t && t.closest && t.closest('.dv-splash-skip'))) return;
      video.muted = false;
      try {
        var p = video.play();
        if (p && p.catch) p.catch(function () { /* 取消静音失败也继续静音播 */ });
      } catch (e) {}
    });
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
      if (pr && pr.catch) pr.catch(dismiss);
    } catch (e) { dismiss(); }
    return { dismiss: dismiss, box: box, video: video, skip: skip, isDone: function () { return done; } };
  }

  var api = { pickSrc: pickSrc, start: start, SRC_PORTRAIT: SRC_PORTRAIT, SRC_LANDSCAPE: SRC_LANDSCAPE, START_MS: START_MS, STALL_MS: STALL_MS, CAP_MS: CAP_MS };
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
