// Settings panel for optional email OTP and the legacy migration preview.
// Copy is Simplified Chinese. Demo mode never calls the network.

export const SAMPLE_PREVIEW = {
  ok: true,
  wrote: false,
  migrationId: 'legacy:sample',
  summary: {
    words: { local: 4, account: 2, same: 1, onlyLocal: 2, onlyAccount: 0, conflicts: 1 },
    schedule: { conflicts: 1 },
    newWords: { local: 2, account: 1, onlyLocal: 1, conflicts: 1 },
    customBooks: { local: 1, account: 1, onlyLocal: 0, conflicts: 1 },
    days: { local: 3, account: 1, onlyLocal: 2, conflicts: 1 }
  },
  incoming: { words: 2, newWords: 1, customBooks: 0, days: 2 },
  conflicts: [
    { area: '复习计划', key: 'analyse', localText: '到期 2026-12-20 · 复习 4 次', accountText: '到期 2026-12-18 · 复习 2 次' },
    { area: '生词', key: 'harbour', localText: '港湾', accountText: '港口' },
    { area: '自建词书', key: '旅游', localText: '旅游 · 3 个词', accountText: '旅游 · 5 个词' },
    { area: '每日记录', key: '2026-12-15', localText: '新词 8 · 复习 5 · 对 12 · 错 1', accountText: '新词 3 · 复习 1 · 对 4 · 错 0' }
  ]
};

function esc(text) {
  return String(text == null ? '' : text).replace(/[&<>"']/g, function (ch) {
    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
  });
}

export function previewHtml(report) {
  const summary = (report && report.summary) || {};
  const words = summary.words || {};
  const schedule = summary.schedule || {};
  const fresh = summary.newWords || {};
  const books = summary.customBooks || {};
  const days = summary.days || {};
  const conflicts = (report && report.conflicts) || [];
  const incoming = (report && report.incoming) || {};
  const rows = [
    ['单词', '本机 ' + (words.local || 0) + '，账号 ' + (words.account || 0) + '，相同 ' + (words.same || 0) + '，仅本机 ' + (words.onlyLocal || 0) + '，冲突 ' + (words.conflicts || 0)],
    ['复习计划', '冲突 ' + (schedule.conflicts || 0) + '。冲突的卡片不会互相覆盖。'],
    ['生词', '本机 ' + (fresh.local || 0) + '，账号 ' + (fresh.account || 0) + '，仅本机 ' + (fresh.onlyLocal || 0) + '，冲突 ' + (fresh.conflicts || 0)],
    ['自建词书', '本机 ' + (books.local || 0) + '，账号 ' + (books.account || 0) + '，仅本机 ' + (books.onlyLocal || 0) + '，冲突 ' + (books.conflicts || 0)],
    ['每日记录', '本机 ' + (days.local || 0) + ' 天，账号 ' + (days.account || 0) + ' 天，仅本机 ' + (days.onlyLocal || 0) + '，冲突 ' + (days.conflicts || 0)]
  ];
  const lines = rows.map(function (row) {
    return '<div class="acct-line"><b>' + esc(row[0]) + '</b><span>' + esc(row[1]) + '</span></div>';
  }).join('');
  const conflictHtml = conflicts.length
    ? conflicts.map(function (row) {
      return '<div class="acct-conflict"><b>' + esc(row.area) + ' · ' + esc(row.key) + '</b><div>本机：' + esc(row.localText || '') + '</div><div>账号：' + esc(row.accountText || '') + '</div><div class="hint">两边不一样，不会用一边覆盖另一边。</div></div>';
    }).join('')
    : '<div class="hint">没有冲突。</div>';
  const bring = '确认后只会补上账号里还没有的内容：单词 ' + (incoming.words || 0) + '，生词 ' + (incoming.newWords || 0) + '，自建词书 ' + (incoming.customBooks || 0) + '，每日记录 ' + (incoming.days || 0) + '。';
  return '<div class="acct-preview"><div class="ctitle">迁移预览</div><p class="hint">预览没有写入。' + esc(bring) + '</p>' + lines + '<div class="ctitle">冲突</div>' + conflictHtml + '</div>';
}

function panelHtml() {
  return '<div id="account-sync" class="acct-block"><div class="ctitle">邮箱登录</div>' +
    '<p class="hint">可选。不登录也可以照常背单词，原来的配对码同步保持不变。第一次验证会创建账号，之后用同一个邮箱登录。</p>' +
    '<div id="account-sync-status" class="hint"></div>' +
    '<label class="field">邮箱<input id="account-email" type="email" autocomplete="username" inputmode="email" placeholder="name@example.com"></label>' +
    '<button type="button" class="ghost" id="account-send">发送验证码</button>' +
    '<label class="field">验证码<input id="account-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="6 位验证码"></label>' +
    '<div class="row"><button type="button" class="primary" id="account-verify">验证并登录</button><button type="button" class="ghost" id="account-logout" hidden>退出登录</button></div>' +
    '<div id="account-migrate"><div class="ctitle">迁移原来的学习进度</div>' +
    '<p class="hint">要先登录，并且这台设备已经是原学习空间里授权的设备。会先做一份不可覆盖的本机备份。预览只展示，不会写入。两边不一样的地方记为冲突，不会用一边覆盖另一边。一个学习空间只能绑定一个账号。同一个账号再次确认不会重复导入；换一个邮箱会被拒绝，原来的进度不会改动。</p>' +
    '<div id="account-bind-target" class="hint"></div>' +
    '<div class="row"><button type="button" class="ghost" id="account-preview">备份并预览</button><button type="button" class="primary" id="account-confirm" disabled>确认绑定</button></div>' +
    '<div id="account-preview-box"></div>' +
    '<button type="button" class="ghost" id="account-reset" hidden>清空测试数据</button></div></div>';
}

export function mountAccountPanel(root, hooks) {
  const slot = root.getElementById ? root.getElementById('sync-slot') : null;
  if (!slot) return null;
  let host = slot.querySelector('#account-sync');
  if (!host) {
    const card = slot.querySelector('.card') || slot;
    const wrap = root.createElement('div');
    wrap.innerHTML = panelHtml();
    host = wrap.firstChild;
    card.appendChild(host);
  }
  const status = host.querySelector('#account-sync-status');
  const email = host.querySelector('#account-email');
  const code = host.querySelector('#account-code');
  const previewBox = host.querySelector('#account-preview-box');
  const confirmBtn = host.querySelector('#account-confirm');
  const logoutBtn = host.querySelector('#account-logout');
  const target = host.querySelector('#account-bind-target');
  const demo = !!(hooks && hooks.demo);
  const testMode = !!(hooks && hooks.testMode);
  function say(text) { if (status) status.textContent = text; }
  function sessionEmail() {
    if (hooks && typeof hooks.sessionEmail === 'function') return hooks.sessionEmail() || '';
    return '';
  }
  function showTarget(email) {
    if (!target) return;
    target.textContent = email
      ? ('将绑定到：' + email + '。请确认这就是你要使用的账号。一个学习空间只能绑定这一个账号。')
      : '';
  }
  function showSession(sess) {
    if (logoutBtn) logoutBtn.hidden = !sess;
    if (sess && email) email.value = sess.email || email.value;
    say(sess ? ('已登录 ' + (sess.email || '')) : '还没有登录。不登录也可以照常学习。');
  }
  function liveSession() {
    if (hooks && typeof hooks.currentSession === 'function') return hooks.currentSession() || null;
    return (hooks && hooks.session) || null;
  }
  function paintLive() {
    if (demo) return;
    const sess = liveSession();
    if (sess && sess.email) showSession(sess);
  }
  if (demo) {
    say('示例数据。不会发送邮件，也不会连接现有学习空间。');
    if (previewBox) previewBox.innerHTML = previewHtml(SAMPLE_PREVIEW);
    if (confirmBtn) confirmBtn.disabled = true;
  } else if (testMode) {
    say('本地测试模式。账号只保存在这个浏览器里，不会发请求，也不会连接 Supabase。验证码固定是 000000。');
    const resetBtn = host.querySelector('#account-reset');
    if (resetBtn) {
      resetBtn.hidden = false;
      resetBtn.onclick = async function () {
        say('正在清空测试账号');
        if (hooks.resetTest) await hooks.resetTest();
      };
    }
  }
  host.querySelector('#account-send').onclick = async function () {
    if (demo) { say('示例模式不会发送邮件，也不会连接现有的学习空间。'); return; }
    if (testMode) {
      try {
        await hooks.requestOtp(email.value);
        say('本地测试模式不会发信。请输入 000000。');
      } catch (err) { say(err && err.message ? err.message : '验证码没有发出'); }
      return;
    }
    try {
      say('正在发送验证码');
      await hooks.requestOtp(email.value);
      say('验证码已发出。第一次验证会创建账号，之后同一个邮箱直接登录。');
    } catch (err) { say(err && err.message ? err.message : '验证码没有发出'); }
  };
  host.querySelector('#account-verify').onclick = async function () {
    if (demo) { say('示例模式不会登录，也不会写入进度。下面是一份样本预览。'); return; }
    try {
      say('正在验证');
      const sess = await hooks.verifyOtp(email.value, code.value);
      if (code) code.value = '';
      showSession(sess);
    } catch (err) { say(err && err.message ? err.message : '验证码不正确'); }
  };
  logoutBtn.onclick = async function () {
    if (hooks.logout) await hooks.logout();
    showSession(null);
    if (confirmBtn) confirmBtn.disabled = true;
    showTarget('');
    if (previewBox && !demo) previewBox.innerHTML = '';
  };
  host.querySelector('#account-preview').onclick = async function () {
    if (demo) {
      if (previewBox) previewBox.innerHTML = previewHtml(SAMPLE_PREVIEW);
      say('这是样本预览，没有写入。');
      return;
    }
    try {
      say('正在备份并生成预览');
      const report = await hooks.preview();
      if (!report || report.ok === false) {
        say(report && report.error === 'backup-failed' ? '备份没有写成，预览没有开始' : '还不能绑定。需要已登录，并且这台设备是原学习空间里授权的设备。');
        if (confirmBtn) confirmBtn.disabled = true;
        return;
      }
      if (previewBox) previewBox.innerHTML = previewHtml(report);
      const who = report.targetEmail || sessionEmail();
      showTarget(who);
      if (confirmBtn) confirmBtn.disabled = false;
      say((report.conflicts && report.conflicts.length ? '预览好了。有冲突的项目不会互相覆盖。' : '预览好了。预览没有写入。') + (who ? ' 将绑定到 ' + who + '。' : ''));
    } catch (err) { say(err && err.message ? err.message : '预览没有完成'); }
  };
  confirmBtn.onclick = async function () {
    if (demo) { say('示例模式不会绑定，也不会导入。'); return; }
    const who = sessionEmail();
    try {
      const result = await hooks.confirm();
      if (result && result.error === 'space-already-bound') {
        say('这个学习空间已经绑定到另一个账号，不能再绑到 ' + (who || '当前邮箱') + '。原来的进度没有改动。');
        return;
      }
      if (result && (result.noop || result.error === 'preview-stale')) {
        say('已经绑定到 ' + (result.targetEmail || who || '这个账号') + '，没有再次导入。');
        return;
      }
      if (result && result.applied) {
        say('已绑定到 ' + (result.targetEmail || who || '这个账号') + '。冲突项保持原样，没有互相覆盖。');
        return;
      }
      say(result && result.error === 'backup-failed' ? '备份没有写成，没有绑定。' : (result && result.error === 'preview-first' ? '请先备份并预览，再确认绑定。' : '没有绑定。'));
    } catch (err) { say(err && err.message ? err.message : '没有绑定'); }
  };
  paintLive();
  if (!liveSession() && !demo && !testMode) say('还没有登录。不登录也可以照常学习。');
  if (hooks && typeof hooks.watchSession === 'function') hooks.watchSession(paintLive);
  return host;
}
