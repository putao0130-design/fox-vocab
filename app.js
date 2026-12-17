// 学新词本轮队列。纯函数：新词按传入顺序入队（词书原序，不洗牌）。
// 只有「再插入」的位置用 rng（rng() ∈ [0, 1)），测试可注入固定 rng。
//
// 忘了：插到后面第 2–5 张（含端点），下标不超过队尾。
// 难：用本轮已出示卡片的平均用时，估计 5–8 分钟后的下标。
//     平均用时 = (now - startedAt) / shown。还没有用时（elapsed 为 0）时按每张 20 秒。
//     剩余队列的估计时长不足 5 分钟，就在剩余队列里（含队尾）随机放，不排到本轮之后。
// 记得：在队尾排一次确认。确认答对移出本轮；答错按忘了再插入。
// 简单、太熟了：移出本轮。
//
// 同一词两次出现至少隔 2 张其它卡（下标 >= 2）。剩下的卡不够时放到队尾，不再重试。
// 一张其它卡都没有时不再插回，直接移出，避免自己紧挨自己死循环。
// 连续忘了满 3 次：下一张放到队尾（parked）。这张队尾卡再被判忘了，就移出本轮，避免把会话拖住。
// 同一词最多再排 8 次，超出则移出。因此整轮只按忘了或只按难也会结束。
const LearnQueue = (function () {
  const AGAIN = 1, HARD = 2, GOOD = 3, EASY = 4;
  const MIN_GAP = 2;
  const MAX_EXTRAS = 8;
  const DEFAULT_CARD_MS = 20000;
  const HARD_MIN_MS = 5 * 60 * 1000;
  const HARD_MAX_MS = 8 * 60 * 1000;

  function copyItem(item) {
    return { word: item.word, kind: item.kind, streak: item.streak || 0, extras: item.extras || 0, parked: !!item.parked };
  }
  function create(words, now) {
    const list = Array.isArray(words) ? words : [];
    const queue = [];
    for (let i = 0; i < list.length; i++) {
      if (list[i] == null || list[i] === '') continue;
      queue.push({ word: String(list[i]), kind: 'intro', streak: 0, extras: 0, parked: false });
    }
    return { startedAt: now == null ? 0 : +now, shown: 0, queue: queue };
  }
  function unit(rng) {
    let u = Number(typeof rng === 'function' ? rng() : Math.random());
    if (!isFinite(u) || u < 0) u = 0;
    if (u > 1) u = 1;
    return u;
  }
  function intRange(rng, lo, hi) {
    const span = hi - lo + 1;
    return lo + Math.min(span - 1, Math.floor(unit(rng) * span));
  }
  // 下标夹到 [0, length]。够两张其它卡时抬到至少 2；不够就放到队尾。
  function clampGap(queue, index) {
    const max = queue.length;
    if (!isFinite(index) || index < 0) index = 0;
    if (index > max) index = max;
    if (index < MIN_GAP) index = max >= MIN_GAP ? MIN_GAP : max;
    return index;
  }
  function pullWord(queue, word) {
    const out = [];
    for (let i = 0; i < queue.length; i++) if (queue[i].word !== word) out.push(queue[i]);
    return out;
  }
  function hardIndex(round, now, rng) {
    const shown = round.shown || 0;
    const started = round.startedAt == null ? now : round.startedAt;
    const elapsed = Math.max(0, now - started);
    const avg = shown > 0 && elapsed > 0 ? elapsed / shown : DEFAULT_CARD_MS;
    const remainMs = round.queue.length * avg;
    const u = unit(rng);
    if (remainMs < HARD_MIN_MS) return Math.min(round.queue.length, Math.floor(u * (round.queue.length + 1)));
    const delay = HARD_MIN_MS + u * (HARD_MAX_MS - HARD_MIN_MS);
    let index = Math.round(delay / avg);
    if (index > round.queue.length) index = round.queue.length;
    if (index < 0) index = 0;
    return index;
  }
  function schedule(next, item, index) {
    next.queue.splice(index, 0, item);
    return { round: next, event: { type: 'schedule', kind: item.kind, index: index, word: item.word, streak: item.streak, parked: !!item.parked } };
  }
  function graduate(next, word, rating, known, reason) {
    return { round: next, event: { type: 'graduate', word: word, rating: rating, known: !!known, reason: reason } };
  }
  function grade(round, action, rng) {
    const src = round && Array.isArray(round.queue) ? round : create([], 0);
    const now = action && action.now != null ? +action.now : src.startedAt;
    const next = { startedAt: src.startedAt, shown: src.shown || 0, queue: src.queue.map(copyItem) };
    if (!next.queue.length) return graduate(next, '', GOOD, false, 'empty');
    next.shown += 1;
    const cur = next.queue.shift();
    const known = !!(action && action.known);
    let rating = action && action.rating != null ? (action.rating | 0) : 0;
    if (cur.kind === 'confirm') {
      const pass = !!(action && (action.correct === true || (action.correct !== false && (known || rating === GOOD || rating === EASY))));
      if (pass) return graduate(next, cur.word, GOOD, known, 'confirm');
      rating = AGAIN;
    }
    if (known || rating === EASY) return graduate(next, cur.word, EASY, known, known ? 'known' : 'easy');
    const forgot = rating === AGAIN;
    if (forgot && cur.parked) return graduate(next, cur.word, AGAIN, false, 'parked');
    const streak = forgot ? (cur.streak || 0) + 1 : 0;
    const extras = (cur.extras || 0) + 1;
    if (extras > MAX_EXTRAS) return graduate(next, cur.word, forgot ? AGAIN : (rating || HARD), false, 'cap');
    next.queue = pullWord(next.queue, cur.word);
    if (rating === GOOD) {
      const index = next.queue.length === 0 ? 0 : clampGap(next.queue, next.queue.length);
      return schedule(next, { word: cur.word, kind: 'confirm', streak: 0, extras: extras, parked: false }, index);
    }
    // 没有其它词可隔开：再插入就会紧挨自己。
    if (!next.queue.length) return graduate(next, cur.word, forgot ? AGAIN : rating, false, 'stall');
    let index = forgot && streak >= 3 ? next.queue.length : (forgot ? intRange(rng, 2, 5) : hardIndex(next, now, rng));
    index = clampGap(next.queue, index);
    const parked = !!(forgot && streak >= 3);
    return schedule(next, { word: cur.word, kind: 'repeat', streak: streak, extras: extras, parked: parked }, index);
  }
  return { create: create, grade: grade, AGAIN: AGAIN, HARD: HARD, GOOD: GOOD, EASY: EASY, MIN_GAP: MIN_GAP, MAX_EXTRAS: MAX_EXTRAS, DEFAULT_CARD_MS: DEFAULT_CARD_MS, HARD_MIN_MS: HARD_MIN_MS, HARD_MAX_MS: HARD_MAX_MS };
})();
if (typeof window !== 'undefined') window.LearnQueue = LearnQueue;
if (typeof module !== 'undefined' && module.exports) module.exports = LearnQueue;

(function () {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  const C = window.VocabCore, KEY = 'foxVocab.v2', OLD_KEY = 'foxVocab.v1', BACKUP_KEY = 'foxVocab.v1.backup';
  const INDEX = window.VOCAB_BOOK_INDEX || [];
  const LOADED = {}; // id -> book
  let ieltsBook = null; // 雅思专项词书对象。每日学习只拿它做成员判断，不放进 LOADED，避免其它页的查词把这本词书当成已打开的词典。
  window.__registerBook = b => {
    LOADED[b.id] = b;
    if (b && b.id === 'ielts') { ieltsBook = b; applyDaysPatch(b); }
  };
function applyDaysPatch(book) {
  const patch = window.__IELTS_DAYS_PATCH || [];
  const index = {};
  (book.words || []).forEach(w => { index[String(w.word).toLowerCase()] = w; });
  for (const p of patch) {
    const key = String(p.word).toLowerCase();
    const ex = index[key];
    if (ex) {
      if (!ex.ipa && p.ipa) ex.ipa = p.ipa;
      if (p.pos) ex.pos = p.pos;
      if (p.meaning) ex.meaning = p.meaning;
      if (p.affix) ex.affix = p.affix;
      if (Array.isArray(p.senses) && p.senses.length) ex.senses = p.senses;
      // ex.examples 不覆盖、不删除
    } else {
      const entry = {
        word: p.word,
        ipa: p.ipa || '',
        pos: p.pos || '',
        meaning: p.meaning || '',
        examples: []
      };
      if (p.affix) entry.affix = p.affix;
      if (Array.isArray(p.senses) && p.senses.length) entry.senses = p.senses;
      book.words.push(entry);
      index[key] = entry;
    }
  }
}
  const $app = document.getElementById('app');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const now = () => Date.now(), today = () => C.dayKey(now());

  // ---------- 词书按需加载 ----------
  const pending = {};
  function defaultLoader(file) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = file; s.onload = res; s.onerror = () => rej(new Error('load ' + file)); document.head.appendChild(s); }); }
  function customOf(id) { return (S.customBooks || []).find(b => b.id === id); }
  function asCustomBook(c) { return { id: c.id, name: c.name, description: c.description || '自定义词书', words: c.words, custom: true }; }
  function loadBook(id) {
    const custom = customOf(id);
    if (custom) return Promise.resolve(asCustomBook(custom));
    if (LOADED[id]) return Promise.resolve(LOADED[id]);
    const meta = INDEX.find(b => b.id === id) || INDEX[0];
    if (!LOADED[meta.id] && meta.id === 'ielts' && ieltsBook) { LOADED.ielts = ieltsBook; return Promise.resolve(ieltsBook); }
    if (LOADED[meta.id]) return Promise.resolve(LOADED[meta.id]);
    if (!pending[meta.id]) {
      let book = null;
      pending[meta.id] = (window.__bookLoader || defaultLoader)(meta.file).then(() => {
        book = book || LOADED[meta.id];
        if (!book) throw new Error('book missing');
        return book;
      }).finally(() => delete pending[meta.id]);
      if (LOADED[meta.id]) book = LOADED[meta.id];
    }
    return pending[meta.id];
  }
  window.__loadedBooks = () => Object.keys(LOADED);

  // ---------- 存储 ----------
  function defaultState() {
    return { v: 2, bookId: INDEX[0] && INDEX[0].id, settings: { dailyNew: 20, autoPlay: true }, books: {}, customBooks: [], days: {}, studyDays: [],
      fox: { food: 0, xp: 0, hunger: 80, lastCheck: today(), fed: 0, name: '小狗', agePeak: 0, foodDay: '', foodGain: 0, dayXpDay: '', xpCalibrated: false }, noticeSeen: '' };
  }
  function normalize(s) {
    const d = defaultState(); const o = Object.assign(d, s);
    o.settings = Object.assign(defaultState().settings, s.settings || {});
    o.fox = Object.assign(defaultState().fox, s.fox || {});
    if (o.fox.name === '小狐') o.fox.name = '小狗';
    o.customBooks = (Array.isArray(s.customBooks) ? s.customBooks : []).map(normalizeCustom).filter(Boolean);
    const known = INDEX.some(b => b.id === o.bookId) || o.customBooks.some(b => b.id === o.bookId);
    if (!known) o.bookId = d.bookId;
    return o;
  }
  function normalizeWordEntry(raw) {
    const src = typeof raw === 'string' ? { word: raw } : (raw || {});
    const word = String(src.word || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (!/^[a-z][a-z' .-]{0,48}$/.test(word)) return null;
    const examples = Array.isArray(src.examples) ? src.examples.map(String).filter(Boolean).slice(0, 3) : [];
    return { word, ipa: String(src.ipa || ''), pos: String(src.pos || ''), meaning: String(src.meaning || '').slice(0, 120), examples };
  }
  function normalizeCustom(b) {
    if (!b || typeof b !== 'object') return null;
    const id = String(b.id || '');
    if (!/^custom-[a-z0-9-]{4,}$/i.test(id)) return null;
    const seen = new Set(); const words = [];
    for (const raw of b.words || []) {
      const e = normalizeWordEntry(raw);
      if (!e || seen.has(e.word)) continue;
      seen.add(e.word); words.push(e);
    }
    return { id, name: String(b.name || '我的词书').trim().slice(0, 40) || '我的词书', description: '自定义词书', words };
  }
  function parseWordList(text) {
    const out = [];
    for (let line of String(text || '').split(/\r?\n/)) {
      line = line.trim();
      if (!line || line.startsWith('#') || line.startsWith('//')) continue;
      line = line.replace(/^\d+[\.\)、:：]\s*/, '');
      let word = '', meaning = '';
      const parts = line.split(/\t|\s*[|｜]\s*|\s+[-—–:：]\s+/);
      if (parts.length >= 2 && /^[A-Za-z]/.test(parts[0])) { word = parts[0]; meaning = parts.slice(1).join(' '); }
      else {
        const m = line.match(/^([A-Za-z][A-Za-z' .-]*?)(?:\s{2,}|\s+)([\u4e00-\u9fff].*)$/);
        if (m) { word = m[1]; meaning = m[2]; } else word = line;
      }
      out.push({ word, meaning: meaning.trim() });
    }
    return out;
  }
  function newCustomId() { return 'custom-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function syncCurrentBook() { const c = customOf(S.bookId); if (c && BOOK && BOOK.custom) BOOK = asCustomBook(c); }
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 2) return normalize(s); } catch (e) { }
    try {
      const raw = localStorage.getItem(OLD_KEY);
      if (raw) { const old = JSON.parse(raw); if (old && old.v === 1) { if (!localStorage.getItem(BACKUP_KEY)) localStorage.setItem(BACKUP_KEY, raw); const s = normalize(C.migrate(old)); localStorage.setItem(KEY, JSON.stringify(s)); return s; } }
    } catch (e) { console.error('migration failed', e); }
    return defaultState();
  }
  let S = load();
  function save() {
    localStorage.setItem(KEY, JSON.stringify(S));
    try {
      if (typeof window.__dogverbAfterSave === 'function') window.__dogverbAfterSave(S);
    } catch (e) { /* sync must not block learning */ }
  }
  let BOOK = null;
  const book = () => BOOK;
  function bs() { const id = BOOK.id; if (!S.books[id]) S.books[id] = { cards: {}, sentences: {} }; return S.books[id]; }
  function cards() { return bs().cards; }
  function dayStat(k) { k = k || today(); if (!S.days[k]) S.days[k] = { new: 0, review: 0, correct: 0, wrong: 0 }; return S.days[k]; }
  function markStudied() { const k = today(); if (!S.studyDays.includes(k)) S.studyDays.push(k); }
  S.fox = C.applyHunger(S.fox, S.studyDays, today()); save();

  function bookExtras() {
    if (!BOOK) return [];
    const b = S.books[BOOK.id];
    const raw = b && Array.isArray(b.extra) ? b.extra : [];
    const seen = new Set(BOOK.words.map(w => w.word));
    const out = [];
    for (const rawE of raw) {
      const e = normalizeWordEntry(rawE);
      if (!e || !e.meaning || seen.has(e.word)) continue;
      seen.add(e.word); out.push(e);
    }
    return out;
  }
  const W = () => BOOK.words.concat(bookExtras());
  const byWord = w => W().find(x => x.word === w);
  const learned = () => W().filter(w => cards()[w.word]);
  function todayQueue() {
    if (!BOOK) return [];
    const b = S.books[BOOK.id];
    const pins = b && Array.isArray(b.today) ? b.today : [];
    const cs = cards(); const out = []; const seen = new Set();
    for (const word of pins) {
      const w = byWord(String(word || '').toLowerCase());
      if (!w || cs[w.word] || seen.has(w.word)) continue;
      seen.add(w.word); out.push(w);
    }
    return out;
  }
  function unlearned() {
    const pins = todayQueue(); const seen = new Set(pins.map(w => w.word));
    return pins.concat(W().filter(w => !cards()[w.word] && !seen.has(w.word)));
  }
  const dueList = () => { const cs = cards(), t = now(); return W().filter(w => C.isDue(cs[w.word], t)).sort((a, b) => cs[a.word].due - cs[b.word].due); };
  const masteredCount = () => { const cs = cards(); return W().filter(w => cs[w.word] && cs[w.word].mastered).length; };
  const quotaLeft = () => Math.max(0, S.settings.dailyNew - dayStat().new);
  const newLeftToday = () => Math.max(quotaLeft(), todayQueue().length);

  // ---------- 英音发音：有道 type=1，失败时用 en-GB 语音合成 ----------
  let lastAudio = null;
  let speakGen = 0;
  const liveAudios = new Set();
  const speakTimers = [];
  function clearSpeakTimers() {
    while (speakTimers.length) clearTimeout(speakTimers.pop());
  }
  function queueSpeak(fn, ms) {
    const id = setTimeout(() => {
      const i = speakTimers.indexOf(id);
      if (i >= 0) speakTimers.splice(i, 1);
      fn();
    }, ms);
    speakTimers.push(id);
    return id;
  }
  // 硬中止：pause + clear src + load（保留 b06d795 abort）。另清 1.2s TTS 监视定时器。
  // 仅 pause 挡不住「play 仍在 pending / 有道还在拉」的晚到开播（今日回顾 T6）。
  function killAudioEl(a) {
    if (!a) return;
    try { a.onended = null; a.onerror = null; } catch (e) { /* ignore */ }
    if (a._dvWatch != null) {
      clearTimeout(a._dvWatch);
      const i = speakTimers.indexOf(a._dvWatch);
      if (i >= 0) speakTimers.splice(i, 1);
      a._dvWatch = null;
    }
    try { a.pause(); } catch (e) { /* ignore */ }
    try {
      if (typeof a.removeAttribute === 'function') a.removeAttribute('src');
      a.src = '';
      if (typeof a.load === 'function') a.load();
    } catch (e) { /* ignore */ }
    liveAudios.delete(a);
  }
  function stopSpeech() {
    speakGen++;
    clearSpeakTimers();
    if (lastAudio) { killAudioEl(lastAudio); lastAudio = null; }
    if (liveAudios.size) {
      for (const a of [...liveAudios]) killAudioEl(a);
      liveAudios.clear();
    }
    if ('speechSynthesis' in window) {
      try { speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    }
  }
  function tts(word) {
    if (!('speechSynthesis' in window)) return false;
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(word); u.lang = 'en-GB'; const v = C.pickVoice(speechSynthesis.getVoices()); if (v) u.voice = v; u.rate = 0.9; speechSynthesis.speak(u); return true; } catch (e) { return false; }
  }
  // then：本遍结束后的回调（用于首次见面连播）。pause 换片前清掉 onerror，避免 AbortError 误走 TTS。
  function speak(word, then) {
    window.__lastSpoken = { word, url: C.audioUrl(word) };
    const gen = speakGen;
    try {
      if (lastAudio) killAudioEl(lastAudio);
      const a = new Audio(C.audioUrl(word)); lastAudio = a; liveAudios.add(a); let fell = false;
      const stale = () => gen !== speakGen || lastAudio !== a;
      const clearWatch = () => {
        if (a._dvWatch != null) {
          clearTimeout(a._dvWatch);
          const i = speakTimers.indexOf(a._dvWatch);
          if (i >= 0) speakTimers.splice(i, 1);
          a._dvWatch = null;
        }
      };
      const done = () => {
        if (stale()) { killAudioEl(a); return; }
        clearWatch();
        liveAudios.delete(a);
        if (typeof then === 'function') then();
      };
      const fb = () => {
        if (fell || stale()) { killAudioEl(a); return; }
        fell = true;
        clearWatch();
        liveAudios.delete(a);
        // 卸掉 mp3，避免晚到的 play 与 TTS 叠播（同 killAudioEl：pause + clear src + load）。
        try { a.onended = null; a.onerror = null; } catch (e) { /* ignore */ }
        try { a.pause(); } catch (e) { /* ignore */ }
        try {
          if (typeof a.removeAttribute === 'function') a.removeAttribute('src');
          a.src = '';
          if (typeof a.load === 'function') a.load();
        } catch (e) { /* ignore */ }
        const ok = tts(word);
        if (typeof then === 'function') queueSpeak(then, ok ? 1100 : 0);
      };
      a.onerror = fb;
      a.onended = done;
      a.addEventListener('loadedmetadata', () => {
        if (fell || stale()) { killAudioEl(a); return; }
        const d = a.duration;
        if (!Number.isFinite(d) || !(d >= 0.3)) fb();
      });
      // 晚到的 playing：stop 之后才真正开播时立刻杀掉。
      a.addEventListener('playing', () => { if (stale() || fell) killAudioEl(a); });
      // 1.2s 仍 paused → TTS（听音默写偶发有道挂起）。stopSpeech/killAudioEl 会清掉此定时器。
      a._dvWatch = setTimeout(() => {
        const i = speakTimers.indexOf(a._dvWatch);
        if (i >= 0) speakTimers.splice(i, 1);
        a._dvWatch = null;
        if (fell || stale()) { killAudioEl(a); return; }
        if (a.paused) fb();
      }, 1200);
      speakTimers.push(a._dvWatch);
      const p = a.play();
      if (p && p.then) {
        p.then(() => { if (stale() || fell) killAudioEl(a); }).catch(err => {
          if (err && err.name === 'AbortError') return;
          if (stale() || fell) { killAudioEl(a); return; }
          fb();
        });
      }
      return true;
    } catch (e) {
      const ok = tts(word);
      if (typeof then === 'function') queueSpeak(then, ok ? 1100 : 0);
      return ok;
    }
  }
  function speakTimes(word, times) {
    let left = Math.max(1, times | 0);
    const one = () => {
      left--;
      speak(word, left > 0 ? one : null);
    };
    one();
  }
  window.__speak = speak;
  window.__stopSpeech = stopSpeech;
  // times：学新词首次见面连播遍数。默认 1，保持看词选意等原有一次自动播。
  const auto = (w, times) => {
    if (!S.settings.autoPlay) return;
    stopSpeech();
    const n = times == null ? 1 : Math.max(1, times | 0);
    queueSpeak(() => speakTimes(w, n), 150);
  };
  // data-speak：避免词头含撇号时 inline onclick 把 JS 字符串截断。
  const sayBtn = w => `<button type="button" class="say" data-speak="${esc(w)}" title="英音发音" aria-label="英音发音">🔊</button>`;

  // 学习经验加分：新学 +XP_NEW，到期复习答对 +XP_REVIEW，掌握再加 XP_MASTER，每日首次学习 +XP_DAILY
  function awardStudyXp(kind) {
    const k = today();
    let add = 0;
    if (kind === 'new') add += C.XP_NEW;
    if (kind === 'advance' || kind === 'mastered') add += C.XP_REVIEW;
    if (kind === 'mastered') add += C.XP_MASTER;
    if (S.fox.dayXpDay !== k) { add += C.XP_DAILY; S.fox.dayXpDay = k; }
    S.fox.xp = (S.fox.xp || 0) + add;
    return add;
  }
  function takeFood(n) {
    const r = C.addFood(S.fox, n, today());
    S.fox = r.fox;
    return r;
  }

  // 记录答题，喂给 FSRS
  function record(w, rating) {
    if (typeof rating === 'boolean') rating = rating ? C.Rating.Good : C.Rating.Again;
    const cs = cards(); const card = cs[w.word]; let msg = '';
    const d = dayStat(); rating > 1 ? d.correct++ : d.wrong++; markStudied();
    if (!card) { save(); return '（未学词，不计入复习计划）'; }
    const wasDue = C.isDue(card, now());
    const r = C.grade(card, rating, now()); cs[w.word] = r.card;
    d.answers = (d.answers || 0) + 1;
    if (wasDue) {
      d.seenR = d.seenR || {};
      if (!d.seenR[w.word]) { d.seenR[w.word] = 1; d.review++; }
    }
    const nxt = '下次复习：' + C.fmtInterval(r.card.due - now()) + '后';
    if (r.event === 'advance') {
      if (r.card.scheduled_days >= 1) {
        const fr = takeFood(1);
        if (fr.added) msg = '复习成功，获得 ' + fr.added + ' 份狗粮 🦴；';
        if (fr.capped) msg += '今天粮够了；';
      }
      awardStudyXp('advance');
      msg += nxt;
    }
    else if (r.event === 'mastered') {
      const fr = takeFood(5);
      msg = '🎉 已掌握（复习间隔 ≥ ' + C.MASTER_DAYS + ' 天）！';
      if (fr.added) msg += '获得 ' + fr.added + ' 份狗粮 🦴；';
      if (fr.capped) msg += '今天粮够了；';
      awardStudyXp('mastered');
      msg += nxt;
    }
    else if (r.event === 'lapse') { awardStudyXp('touch'); msg = '答错了，记忆强度下调：' + nxt; }
    else { awardStudyXp('touch'); msg = '（未到复习时间的额外练习，不改变复习计划）'; }
    save(); return msg;
  }

  // ---------- 小工具：动效 ----------
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function confetti() {
    if (reduced() || !document.body) return;
    const box = document.createElement('div'); box.className = 'confetti';
    const cols = ['#F0BB51', '#A27650', '#4B423E', '#F7F3EE', '#A36D43'];
    for (let i = 0; i < 46; i++) { const p = document.createElement('i'); p.style.left = Math.random() * 100 + '%'; p.style.background = cols[i % cols.length]; p.style.animationDelay = Math.random() * .4 + 's'; p.style.setProperty('--x', (Math.random() * 160 - 80) + 'px'); p.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg'); box.appendChild(p); }
    document.body.appendChild(box); setTimeout(() => box.remove(), 2200);
  }
  function flash(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function toast(html) { const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = html; document.body.appendChild(t); setTimeout(() => t.remove(), 2200); }

  // 窄屏键盘坞：输入框留在题目里。body.kb-open 只在填空/造句框正聚焦，且键盘真的挡住一段高度时加上。
  // 设置和词书里的粘贴框（#bpaste、#apaste）以及其他输入框就算 inset 超过 80px 也不加 kb-open，底栏不跟着闪。
  // 同步只改 CSS 变量和这一个 class，数值没变就不写。不搬节点，也不在同步里聚焦或滚动页面。
  // 刚聚焦、点提交、长按例句，以及一两帧的 inset 抖动都保持原样，避免 iOS 把键盘拆掉。
  const IME_GRACE = 200;
  const IME_JITTER = 12;
  const IME_OPEN = 120;
  const IME_HOLD = 80;
  let imeQueued = false, imeTimer = 0, insetTimer = 0, kbWanted = false, heldIme = 0, imePressHold = 0;
  let paintedOpen = false, paintedInset = 0, paintedDock = '0px';
  function narrowScreen() { return !!(window.matchMedia && window.matchMedia('(max-width: 759px)').matches); }
  function fieldBusy() {
    const el = document.activeElement;
    if (!el || el.nodeType !== 1) return false;
    // Pairing / recovery fields live in #sync-slot. On Safari, Edge, and
    // HarmonyOS browsers the cursor commonly stays in #sync-join after submit
    // (this is the default path, not a Chrome special case). That leftover
    // focus must not defer a just-fetched merge, or join can show 已连接 on
    // stale local state. The id list is a fallback if Element.closest is missing.
    if (el.closest && el.closest('#sync-slot')) return false;
    if (el.id === 'sync-join' || el.id === 'sync-recover' || el.id === 'sync-code' || el.id === 'sync-secret') return false;
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
  }
  function typingEl(el) {
    if (!el || el.nodeType !== 1) return false;
    // 只认题目卡片里的填空框和造句框。粘贴词表、搜索、指定单词、设置数字框都不算。
    if (el.id === 'inp' && el.closest && el.closest('.typerow')) return true;
    return el.tagName === 'TEXTAREA' && el.id === 's';
  }
  function rowButton(el) {
    return !!(el && el.nodeType === 1 && el.tagName === 'BUTTON' && el.closest && el.closest('#ime-dock .typerow'));
  }
  function imeHeldNow() {
    const el = document.activeElement;
    return typingEl(el) || rowButton(el);
  }
  function tokenPressing() { return imePressHold > 0; }
  function scheduleIme() {
    if (imeQueued) return;
    imeQueued = true;
    const raf = window.requestAnimationFrame || (fn => setTimeout(fn, 16));
    raf(() => { imeQueued = false; syncIme(); });
  }
  function clearInsetHold() {
    if (insetTimer) { clearTimeout(insetTimer); insetTimer = 0; }
  }
  function releaseIme() {
    if (imeTimer) { clearTimeout(imeTimer); imeTimer = 0; }
    clearInsetHold();
    kbWanted = false;
    heldIme = 0;
    syncIme();
  }
  function settleImeFocus(grace) {
    if (imeTimer) clearTimeout(imeTimer);
    imeTimer = setTimeout(() => {
      imeTimer = 0;
      if (imeHeldNow() || tokenPressing()) { kbWanted = true; scheduleIme(); return; }
      if (!kbWanted) return;
      kbWanted = false;
      heldIme = 0;
      scheduleIme();
    }, grace);
  }
  function onImeFocusIn() {
    if (imeTimer) { clearTimeout(imeTimer); imeTimer = 0; }
    if (imeHeldNow()) { kbWanted = true; scheduleIme(); return; }
    if (kbWanted) settleImeFocus(IME_GRACE);
  }
  function onImeFocusOut() { settleImeFocus(IME_GRACE); }
  function readInset() {
    const vv = window.visualViewport;
    if (!vv || typeof vv.height !== 'number') return 0;
    // 不把上一次的高度传进 imeBottom。iOS 把这一帧吃成 0 时，由下面的滞回保住，避免焦点一到就把坞打开。
    const next = Math.round(C.imeBottom(window.innerHeight, vv.height, vv.offsetTop || 0, 0));
    return next > 0 ? next : 0;
  }
  function paintIme(open, inset) {
    if (open === paintedOpen && inset === paintedInset && (!open || paintedDock !== '0px')) return;
    const root = document.documentElement;
    if (inset !== paintedInset) {
      root.style.setProperty('--ime-bottom', inset + 'px');
      paintedInset = inset;
    }
    if (open !== paintedOpen) {
      document.body.classList.toggle('kb-open', open);
      paintedOpen = open;
    }
    if (!open) {
      if (paintedDock !== '0px') {
        root.style.setProperty('--dock-h', '0px');
        paintedDock = '0px';
      }
      return;
    }
    const dock = document.getElementById('ime-dock');
    const dockH = dock && dock.getBoundingClientRect ? (Math.ceil(dock.getBoundingClientRect().height) || 0) : 0;
    const dockPx = dockH + 'px';
    if (dockPx !== paintedDock) {
      root.style.setProperty('--dock-h', dockPx);
      paintedDock = dockPx;
    }
  }
  function armInsetHold() {
    if (insetTimer) return;
    insetTimer = setTimeout(() => {
      insetTimer = 0;
      if (tokenPressing()) return;
      heldIme = 0;
      scheduleIme();
    }, IME_GRACE);
  }
  function syncIme() {
    const wanted = !!(kbWanted && narrowScreen());
    if (!wanted) {
      clearInsetHold();
      heldIme = 0;
      paintIme(false, 0);
      return;
    }
    const measured = readInset();
    if (paintedOpen && measured > 0 && Math.abs(measured - paintedInset) < IME_JITTER) {
      clearInsetHold();
      heldIme = paintedInset;
      return;
    }
    const bar = paintedOpen ? IME_HOLD : IME_OPEN;
    if (measured >= bar) {
      clearInsetHold();
      heldIme = measured;
      paintIme(true, measured);
      return;
    }
    // 长按例句单词时不要收起坞，否则句子一跳，iOS 会取消这次长按。
    if (tokenPressing() && paintedOpen) return;
    if (paintedOpen && heldIme >= IME_HOLD) {
      armInsetHold();
      return;
    }
    heldIme = 0;
    paintIme(false, 0);
  }
  function bindIme() {
    const vv = window.visualViewport;
    if (vv) { vv.addEventListener('resize', scheduleIme); vv.addEventListener('scroll', scheduleIme); }
    window.addEventListener('resize', scheduleIme);
    window.addEventListener('scroll', scheduleIme);
    document.addEventListener('focusin', onImeFocusIn);
    document.addEventListener('focusout', onImeFocusOut);
    scheduleIme();
  }

  // ---------- 四阶段小狗 PNG ----------
  function stageIdx(months) { return months >= 12 ? 3 : months >= 6 ? 2 : months >= 2 ? 1 : 0; }
  const STAGE_NAMES = ['幼崽', '少年', '青年', '成犬'];
  const PET_SRC = ['assets/dog-s0.png?v=45','assets/dog-s1.png?v=45','assets/dog-s2.png?v=45','assets/dog-s3.png?v=45'];
  function dogSVG(stage, hunger, cls) {
    const st = Math.max(0, Math.min(3, stage | 0));
    const sad = hunger < 20, hungry = hunger < 50;
    const mood = sad ? 'sad' : hungry ? 'hungry' : 'happy';
    const extra = cls || '';
    const src = PET_SRC[st];
    const sleep = st === 0 ? 'sleep ' : '';
    return `<img class="dogsvg dogimg s${st} ${mood} ${sleep}${extra}" src="${src}" alt="小狗${STAGE_NAMES[st]}" width="1024" height="1024" decoding="async">`;
  }
  window.__dogSVG = dogSVG;

  const LIE_SRC = 'assets/dog-p1.png?v=47';
  const HERO_ACTS = ['ear', 'spin', 'lie'];
  const HERO_ACT_MS = { ear: 550, spin: 900, lie: 3000 };
  let heroIdleTimer = 0, heroActTimer = 0, heroClickTimer = 0, heroPressTimer = 0;
  let heroLastAct = '', heroBusy = false, heroHeld = false;
  function clearHeroTimers() {
    clearTimeout(heroIdleTimer); heroIdleTimer = 0;
    clearTimeout(heroActTimer); heroActTimer = 0;
    clearTimeout(heroClickTimer); heroClickTimer = 0;
    clearTimeout(heroPressTimer); heroPressTimer = 0;
  }
  function heroPet(hunger) {
    const sad = hunger < 20, hungry = hunger < 50;
    const mood = sad ? 'sad' : hungry ? 'hungry' : 'happy';
    return `<div class="heropet" id="heropet"><div class="dogstage"><img class="dogimg sit ${mood}" src="${PET_SRC[1]}" alt="小狗${STAGE_NAMES[1]}" width="512" height="512" decoding="async"><img class="dogimg lie" src="${LIE_SRC}" alt="" width="512" height="512" decoding="async" aria-hidden="true"><span class="stars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span></div><div class="dogshadow" aria-hidden="true"></div></div>`;
  }
  const PETTING_LINES = ['摸头要摸三下才灵', '今天也一起背单词吧', '耳朵痒痒的', '该吃饭啦', '困了…'];
  let heroLastBubble = '', heroPointerDown = false, heroClickLockUntil = 0, heroAwaitingSecond = false, heroPendingSingle = false;
  function heroBubblePool() {
    const d = dayStat(), due = dueList().length, left = newLeftToday();
    const pool = [
      '好饿呀…背几个单词给我换点狗粮吧 🥺',
      '今天的目标完成啦！你真的超棒 ✨',
      '打卡成功！明天也要来看我哦 🧡',
      '学习好认真，我都长大了一点点！',
      '肚子咕咕叫了…今天一起学习好吗？',
      '还有 ' + due + ' 个词在等你复习，趁热打铁！',
      '已经学了 ' + d.new + ' 个新词，再坚持 ' + left + ' 个就完成啦！',
      '今天学 ' + left + ' 个新词，我们一起长大吧！'
    ].concat(PETTING_LINES);
    const g = String(greeting()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (g && pool.indexOf(g) < 0) pool.unshift(g);
    return pool.filter((s, i, a) => a.indexOf(s) === i);
  }
  function bindHeroPet() {
    clearHeroTimers();
    heroBusy = false; heroHeld = false;
    heroPointerDown = false; heroAwaitingSecond = false; heroPendingSingle = false;
    const root = $app.querySelector('.herofox');
    const pet = $app.querySelector('#heropet');
    const bubble = root && root.querySelector('.bubble');
    if (!root || !pet) return;
    const clsOf = { ear: 'act-ear', spin: 'act-spin', lie: 'act-lie' };
    function stripActs() { pet.classList.remove('act-ear', 'act-spin', 'act-lie', 'act-lie-hold', 'act-lie-up'); }
    function scheduleIdle() {
      clearTimeout(heroIdleTimer);
      if (reduced()) return;
      const ms = 8000 + Math.floor(Math.random() * 4001);
      heroIdleTimer = setTimeout(function () {
        if (reduced() || document.body.dataset.view !== 'home' || !pet.isConnected) return;
        if (heroBusy || heroHeld) { scheduleIdle(); return; }
        const pool = HERO_ACTS.filter(a => a !== heroLastAct);
        playAct(pool[Math.floor(Math.random() * pool.length)]);
      }, ms);
    }
    function playAct(name) {
      if (reduced() || heroHeld) return;
      stripActs();
      clearTimeout(heroActTimer);
      pet.classList.add(clsOf[name]);
      heroLastAct = name;
      heroBusy = true;
      heroActTimer = setTimeout(function () {
        stripActs();
        heroBusy = false;
        scheduleIdle();
      }, HERO_ACT_MS[name]);
    }
    function changeBubble() {
      if (!bubble || !bubble.isConnected) return;
      const pool = heroBubblePool();
      const prev = heroLastBubble || (bubble.textContent || '').replace(/\s+/g, ' ').trim();
      let choices = pool.filter(s => s !== prev);
      if (!choices.length) choices = pool;
      const next = choices[Math.floor(Math.random() * choices.length)];
      heroLastBubble = next;
      bubble.textContent = next;
    }
    function fireSingle() {
      heroAwaitingSecond = false;
      heroPendingSingle = false;
      heroClickLockUntil = Date.now() + 300;
      changeBubble();
      if (!reduced()) playAct('ear');
    }
    function fireSpin() {
      heroAwaitingSecond = false;
      heroPendingSingle = false;
      clearTimeout(heroClickTimer); heroClickTimer = 0;
      clearTimeout(heroPressTimer); heroPressTimer = 0;
      if (pet.classList.contains('act-ear')) stripActs();
      if (!reduced()) playAct('spin');
    }
    function startHold() {
      if (reduced()) return;
      heroAwaitingSecond = false;
      heroPendingSingle = false;
      clearTimeout(heroClickTimer); heroClickTimer = 0;
      clearTimeout(heroActTimer);
      stripActs();
      heroBusy = true;
      heroHeld = true;
      heroLastAct = 'lie';
      pet.classList.add('act-lie-hold');
    }
    function endHold() {
      if (!heroHeld) return;
      heroHeld = false;
      pet.classList.remove('act-lie-hold');
      pet.classList.add('act-lie-up');
      clearTimeout(heroActTimer);
      heroActTimer = setTimeout(function () {
        stripActs();
        heroBusy = false;
        scheduleIdle();
      }, 600);
    }
    root.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      const now = Date.now();
      if (heroHeld) return;
      if (heroAwaitingSecond) {
        fireSpin();
        return;
      }
      if (now < heroClickLockUntil) return;
      heroPointerDown = true;
      heroPendingSingle = false;
      heroAwaitingSecond = true;
      try { root.setPointerCapture(e.pointerId); } catch (err) { /* older browsers */ }
      clearTimeout(heroClickTimer);
      clearTimeout(heroPressTimer);
      heroClickTimer = setTimeout(function () {
        heroClickTimer = 0;
        if (heroHeld || !heroAwaitingSecond) return;
        heroAwaitingSecond = false;
        if (heroPointerDown) heroPendingSingle = true;
        else fireSingle();
      }, 200);
      heroPressTimer = setTimeout(function () {
        heroPressTimer = 0;
        if (!heroPointerDown || heroHeld) return;
        if (reduced()) { heroPendingSingle = false; heroAwaitingSecond = false; return; }
        startHold();
      }, 600);
    });
    function onRelease() {
      heroPointerDown = false;
      clearTimeout(heroPressTimer); heroPressTimer = 0;
      if (heroHeld) { endHold(); return; }
      if (heroPendingSingle) fireSingle();
    }
    root.addEventListener('pointerup', onRelease);
    root.addEventListener('pointercancel', onRelease);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    root.addEventListener('dblclick', function (e) { e.preventDefault(); });
    scheduleIdle();
  }

  function foxInfo() {
    const total = W().length, m = masteredCount(), age = C.foxAge(S.studyDays.length, m, S.fox.agePeak);
    S.fox.agePeak = age.peak;
    const st = stageIdx(age.months), lv = C.foxLevel(S.fox.xp);
    return { total, m, age, st, lv };
  }
  function greeting() {
    const f = S.fox, d = dayStat(), due = dueList().length, left = newLeftToday();
    let s;
    if (f.hunger < 20) s = '好饿呀…背几个单词给我换点狗粮吧 🥺';
    else if (!due && !left) s = ['今天的目标完成啦！你真的超棒 ✨', '打卡成功！明天也要来看我哦 🧡', '学习好认真，我都长大了一点点！'][d.new % 3];
    else if (f.hunger < 50) s = '肚子咕咕叫了…今天一起学习好吗？';
    else if (due) s = `还有 ${due} 个词在等你复习，趁热打铁！`;
    else if (d.new) s = `已经学了 ${d.new} 个新词，再坚持 ${left} 个就完成啦！`;
    else s = `今天学 ${left} 个新词，我们一起长大吧！`;
    if (f.food > 0 && f.hunger < 90) s += `<br><small>你有 ${f.food} 份狗粮，可以喂我哦～</small>`;
    return s;
  }
  function hello() { const h = new Date(now()).getHours(); return h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 13 ? '中午好' : h < 18 ? '下午好' : '晚上好'; }

  // ---------- 题目 ----------
  function pick(arr, n, exclude) { return C.shuffle(arr.filter(x => !exclude.includes(x))).slice(0, n); }
  function sample(arr, n, pred) { const out = []; const seen = new Set(); for (let i = 0; i < 400 && out.length < n; i++) { const x = arr[Math.floor(Math.random() * arr.length)]; if (!seen.has(x) && pred(x)) { seen.add(x); out.push(x); } } return out; }
  const CLOZE = ['clozeChoice', 'clozeType'];
  const wordHead = w => `<div class="word">${esc(w.word)}</div><div class="ipa">${esc(w.ipa)} ${sayBtn(w.word)}</div>`;
  function makeQ(w, type) {
    const all = W(); const ex = w.examples && w.examples[0];
    const others = (n, pred) => sample(all, n, x => x.word !== w.word && (!pred || pred(x)));
    switch (type) {
      case 'w2m': { const o = C.shuffle([w].concat(others(3, x => x.meaning !== w.meaning))); return { title: '看词选意', prompt: wordHead(w), options: o.map(x => ({ label: x.pos + ' ' + x.meaning, ok: x === w })), say: w.word }; }
      case 'm2w': { const o = C.shuffle([w].concat(others(3))); return { title: '看意选词', prompt: `<div class="meaning-big">${esc(w.meaning)}</div><div class="ipa">${esc(w.pos)}</div>`, options: o.map(x => ({ label: x.word, ok: x === w })) }; }
      case 'pos': { const o = C.shuffle([w].concat(others(3, x => x.pos !== w.pos))); return { title: '看词性选词', prompt: `<div class="hint">请选出词性为 <b class="tag">${esc(w.pos)}</b> 且意为下列含义的词</div><div class="meaning-big">${esc(w.meaning)}</div><div class="hint">其余选项都是其他词性的词</div>`, options: o.map(x => ({ label: x.word, ok: x === w, reveal: x.word + '  ' + x.pos + ' ' + x.meaning })) }; }
      case 'clozeChoice': { const cz = C.makeCloze(ex, w.word); const zhRaw = zhRawFor(ex, w.word); const o = C.shuffle([w].concat(others(3, x => x.pos === w.pos))); return { title: '例句填空 · 选择', zhRaw, prompt: clozePrompt(cz.text, zhRaw, '<div class="hint">选出空格处单词的原形</div>'), options: o.map(x => ({ label: x.word, ok: x === w })) }; }
      case 'clozeType': { const cz = C.makeCloze(ex, w.word); const zhRaw = zhRawFor(ex, w.word); return { title: '例句填空 · 拼写', zhRaw, dockTip: true, prompt: clozePrompt(cz.text, zhRaw, `<div class="hint">提示：${esc(w.pos)} ${esc(w.meaning)}，首字母 <b>${esc(cz.answer[0])}</b>；可填句中形式或原形</div>`, true), typed: [cz.answer, w.word] }; }
      case 'dictation': return { title: '听音默写 · 英音', prompt: `<button type="button" class="bigsay" data-speak="${esc(w.word)}" aria-label="再听一遍">🔊</button><div class="hint">点击喇叭再听一遍 · ${esc(w.ipa)}　${esc(w.pos)}</div>`, typed: [w.word], say: w.word, forceSay: true };
      case 'meaningType': return { title: '看意默写', prompt: `<div class="meaning-big">${esc(w.meaning)}</div><div class="hint">${esc(w.pos)}　共 ${w.word.length} 个字母</div><div class="slots">${'<i></i>'.repeat(Math.min(w.word.length, 18))}</div>`, typed: [w.word] };
      case 'flash': return { title: '单词卡', prompt: wordHead(w), flash: true, say: w.word };
    }
  }
  const TYPES = { flash: '单词卡（自评）', w2m: '看词选意', m2w: '看意选词', pos: '看词性选词', clozeChoice: '例句填空（选择）', clozeType: '例句填空（拼写）', dictation: '听音默写', meaningType: '看意默写' };
  const TYPE_ICONS = { flash: '🃏', w2m: '👀', m2w: '💭', pos: '🏷️', clozeChoice: '🧩', clozeType: '✍️', dictation: '🎧', meaningType: '📝', mix: '🎲' };
  const TYPE_DESC = { flash: '翻卡自评，FSRS 四档', w2m: '英文 → 中文四选一', m2w: '中文 → 英文四选一', pos: '按词性辨析', clozeChoice: '原创例句选词', clozeType: '原创例句拼写', dictation: '英音听写', meaningType: '中文提示拼写', mix: '随机题型' };
  const typeOk = (w, t) => !CLOZE.includes(t) || C.hasExample(w);

  function tokenSpans(text) {
    const re = /[A-Za-z][A-Za-z'-]*/g; let last = 0, html = '', m;
    while ((m = re.exec(String(text || '')))) {
      html += esc(text.slice(last, m.index));
      html += `<span class="tok" data-w="${esc(m[0])}">${esc(m[0])}</span>`;
      last = m.index + m[0].length;
    }
    return html + esc(String(text || '').slice(last));
  }
  function dictLists() {
    const lists = [];
    if (BOOK) lists.push(W());
    for (const c of S.customBooks || []) { if ((!BOOK || c.id !== BOOK.id) && c.words) lists.push(c.words); }
    for (const id in LOADED) { if ((!BOOK || id !== BOOK.id) && LOADED[id] && LOADED[id].words) lists.push(LOADED[id].words); }
    return lists;
  }
  function findLocal(cands) { return C.findInLists(cands, dictLists()); }
  // 生词自动补全只读本机已经带的词书，不请求新的词表。查完就从 LOADED 拿掉，避免把没打开的词书留在例句查词里。
  const SHIPPED = {};
  async function shippedBook(id) {
    if (SHIPPED[id]) return SHIPPED[id];
    if (id === 'ielts' && ieltsBook) { SHIPPED.ielts = ieltsBook; return ieltsBook; }
    const kept = !!LOADED[id];
    const book = await loadBook(id);
    if (book) SHIPPED[id] = book;
    if (!kept && book && (!BOOK || BOOK.id !== id)) {
      if (id === 'ielts') hideIeltsLookup();
      else delete LOADED[id];
    }
    return book;
  }
  async function lookupShipped(surface) {
    const cands = C.wordCandidates(surface);
    if (!cands.length) return null;
    const local = findLocal(cands);
    if (local) return local;
    const order = ['ielts', 'kaoyan', 'ielts-toefl-core', 'ielts-toefl-full'];
    for (let i = 0; i < order.length; i++) {
      const id = order[i];
      if (BOOK && BOOK.id === id) continue;
      try {
        const book = await shippedBook(id);
        const hit = book && C.findInLists(cands, [book.words]);
        if (hit) return hit;
      } catch (e) { }
    }
    return null;
  }

  // 首页搜索。词书命中优先（senses / affix / examples 更多的那条）；没有再查 data/dict 分片。
  // 离线不发新请求：已打开的词书照常用，分片只读缓存，没有缓存就提示，不抛错。
  const DICT_CACHE = 'dog-verb-dict-v1';
  const dictShards = {};
  const dictPending = {};
  const SEARCH_BOOKS = {};
  let lookupSeq = 0;
  function isOffline() { return typeof navigator !== 'undefined' && navigator.onLine === false; }
  async function cachedText(url) {
    try {
      if (typeof caches === 'undefined' || !caches.match) return null;
      let hit = await caches.match(url);
      if (!hit && String(url).indexOf('./') !== 0) hit = await caches.match('./' + String(url).replace(/^\.\//, ''));
      if (!hit) return null;
      return await hit.text();
    } catch (e) { return null; }
  }
  async function bookFromCache(meta) {
    if (!meta || !meta.file) return null;
    const text = await cachedText(meta.file);
    if (!text) return null;
    const kept = !!LOADED[meta.id];
    try { (new Function(text))(); } catch (e) { return null; }
    const book = LOADED[meta.id] || (meta.id === 'ielts' ? ieltsBook : null);
    if (book) SEARCH_BOOKS[meta.id] = book;
    if (!kept && book && (!BOOK || BOOK.id !== meta.id)) {
      if (meta.id === 'ielts') hideIeltsLookup();
      else delete LOADED[meta.id];
    }
    return book || null;
  }
  function memoryLists() {
    const lists = [], seen = new Set();
    const add = list => { if (!list || seen.has(list)) return; seen.add(list); lists.push(list); };
    try { if (BOOK) add(W()); } catch (e) {}
    for (const c of S.customBooks || []) add(c && c.words);
    for (const id in LOADED) { if (LOADED[id] && (!BOOK || id !== BOOK.id)) add(LOADED[id].words); }
    return lists;
  }
  async function otherBookLists() {
    const lists = [], offline = isOffline();
    for (const meta of INDEX) {
      if (!meta || !meta.id || (BOOK && meta.id === BOOK.id)) continue;
      try {
        let book = SEARCH_BOOKS[meta.id] || (LOADED[meta.id] || null);
        if (!book && offline) book = await bookFromCache(meta);
        if (!book && !offline) book = await shippedBook(meta.id);
        if (book && book.words) { SEARCH_BOOKS[meta.id] = book; lists.push(book.words); }
      } catch (e) { /* 某一本打不开不能挡住搜索 */ }
    }
    return lists;
  }
  function applyShard(text) {
    const prev = window.__registerDictShard;
    window.__registerDictShard = (id, rows) => { if (id && Array.isArray(rows)) dictShards[id] = rows; };
    try { (new Function(text))(); } catch (e) { /* 坏掉的分片当成没加载 */ }
    finally { window.__registerDictShard = prev; }
  }
  async function loadDictShard(letter) {
    if (!/^[a-z]$/.test(letter)) return { rows: null, missing: false };
    if (dictShards[letter]) return { rows: dictShards[letter], missing: false };
    if (dictPending[letter]) return dictPending[letter];
    const job = (async () => {
      const url = 'data/dict/' + letter + '.js?v=1';
      let text = null;
      try { text = await cachedText(url); } catch (e) { text = null; }
      if (!text && !isOffline()) {
        try {
          const res = await fetch(url);
          if (res && res.ok && res.text) {
            text = await res.text();
            try {
              if (text && typeof caches !== 'undefined' && caches.open) {
                const cache = await caches.open(DICT_CACHE);
                await cache.put(url, new Response(text, { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } }));
              }
            } catch (e) {}
          }
        } catch (e) { text = null; }
      }
      if (!text) return { rows: null, missing: true };
      applyShard(text);
      return dictShards[letter] ? { rows: dictShards[letter], missing: false } : { rows: null, missing: true };
    })().catch(() => ({ rows: null, missing: true }));
    dictPending[letter] = job;
    const clear = () => { if (dictPending[letter] === job) delete dictPending[letter]; };
    job.then(clear, clear);
    return job;
  }
  function exampleZhRaw(sentence) {
    const table = window.EXAMPLE_ZH || {};
    return table[sentence] || '';
  }
  function zhRawFor(sentence) { return exampleZhRaw(sentence); }
  function zhEl(raw, reveal) {
    const shown = reveal ? C.revealExampleZh(raw) : C.maskExampleZh(raw);
    if (!shown) return '';
    return `<div class="exzh">${esc(shown)}</div>`;
  }
  const SENT_TIP_HTML = '<div class="hint senttip">长按单词加入今日学习 · 右键同样可以</div>';
  function clozePrompt(clozeText, zhRaw, hintHtml, tipInDock) {
    return `<div class="sent"><div class="senten">${tokenSpans(clozeText)}</div>${zhEl(zhRaw, false)}</div>${tipInDock ? '' : SENT_TIP_HTML}${hintHtml}`;
  }
  function exampleBlocks(w, reveal, opts) {
    return (w.examples || []).map(e => {
      const en = typeof e === 'string' ? e : String((e && e.en) || '');
      const zhRaw = typeof e === 'string' ? exampleZhRaw(en) : String((e && e.zhRaw) || exampleZhRaw(en) || '');
      const enHtml = (opts && opts.highlight) ? highlightTarget(esc(en), w.word) : (opts ? esc(en) : tokenSpans(en));
      const zhHtml = zhRaw ? zhEl(zhRaw, reveal) : '';
      return `<div class="ex"><div class="sent"><div class="senten">${enHtml}</div>${zhHtml}</div></div>`;
    }).join('');
  }
  function ensureBookArrays() {
    const b = bs();
    if (!Array.isArray(b.today)) b.today = [];
    if (!Array.isArray(b.extra)) b.extra = [];
    return b;
  }
  function ensureInBook(entry) {
    const norm = normalizeWordEntry(entry);
    if (!norm || !norm.meaning) return null;
    if (byWord(norm.word)) return byWord(norm.word);
    const custom = customOf(S.bookId);
    if (custom) {
      const merged = normalizeCustom({ id: custom.id, name: custom.name, words: custom.words.concat([norm]) });
      custom.words = merged.words; save(); syncCurrentBook();
      return byWord(norm.word);
    }
    ensureBookArrays().extra.push(norm);
    return norm;
  }
  let addLock = false, lastAdd = { word: '', at: 0 };
  function commitAdd(entry, el) {
    const norm = normalizeWordEntry(entry);
    const word = norm && norm.word;
    if (!word) { toast('请长按一个英文单词'); return 'empty'; }
    if (cards()[word]) {
      if (el && Date.now() - lastAdd.at < 900 && lastAdd.word === word) return 'learned';
      toast(C.isDue(cards()[word], now()) ? '「' + esc(word) + '」已在今日复习中' : '「' + esc(word) + '」已经学过了');
      return 'learned';
    }
    if (unlearned().slice(0, newLeftToday()).some(w => w.word === word)) {
      if (el && Date.now() - lastAdd.at < 900 && lastAdd.word === word) return 'queued';
      toast('「' + esc(word) + '」已在今日学习列表');
      return 'queued';
    }
    const saved = ensureInBook(norm);
    if (!saved || !saved.meaning) { toast(esc(C.lookupFailureMessage('none', word))); return 'none'; }
    const b = ensureBookArrays();
    b.today = b.today.filter(w => { const x = byWord(String(w || '').toLowerCase()); return x && !cards()[x.word]; });
    if (!b.today.includes(saved.word)) b.today.push(saved.word);
    save(); lastAdd = { word: saved.word, at: Date.now() };
    toast('已将「' + esc(saved.word) + '」加入今日学习');
    if (el) { el.classList.add('added'); setTimeout(() => el.classList.remove('added'), 900); }
    return 'added';
  }
  // 有道 jsonapi 在带 Origin（GitHub Pages / iOS Safari）时返回 403 且没有 CORS 头，页面里的 fetch 读不到释义。
  // 英文维基词典 action API 加 origin=* 会返回 Access-Control-Allow-Origin: *，并能给出中文释义。英音仍走 dictvoice?type=1。
  function dictUrl(word) {
    const page = String(word).split('/').map(encodeURIComponent).join('/');
    return 'https://en.wiktionary.org/w/api.php?action=parse&page=' + page + '&prop=wikitext&format=json&origin=*&redirects=1';
  }
  function fetchDict(word) {
    if (typeof fetch !== 'function') return Promise.reject(Object.assign(new Error('no fetch'), { kind: 'http' }));
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    return fetch(dictUrl(word), ctrl ? { signal: ctrl.signal } : undefined).then(r => {
      if (!r.ok) {
        const err = new Error('dict ' + r.status);
        err.kind = r.status === 408 || r.status === 504 ? 'timeout' : 'http';
        throw err;
      }
      return r.json();
    }).then(C.parseWiktionaryEntry).finally(() => { if (timer) clearTimeout(timer); });
  }
  async function lookupOnline(cands) {
    const tried = new Set();
    const queue = cands.slice(0, 6);
    let saw = false, lastErr = null, fetches = 0, carriedIpa = '';
    while (queue.length && fetches < 4) {
      const c = queue.shift();
      if (!c || tried.has(c)) continue;
      tried.add(c);
      fetches++;
      let parsed = null;
      try { parsed = await fetchDict(c); }
      catch (e) { e.kind = e.kind || C.classifyLookupError(e, typeof navigator !== 'undefined' ? navigator.onLine : undefined); lastErr = e; continue; }
      saw = true;
      if (parsed && parsed.ipa) carriedIpa = parsed.ipa;
      if (parsed && parsed.meaning) {
        if (!parsed.ipa && carriedIpa) parsed.ipa = carriedIpa;
        return parsed;
      }
      const lemmas = parsed && parsed.lemmas || [];
      for (let i = 0; i < lemmas.length; i++) {
        const local = findLocal([lemmas[i]]);
        if (local) return local;
      }
      for (let i = lemmas.length - 1; i >= 0; i--) if (!tried.has(lemmas[i])) queue.unshift(lemmas[i]);
      if (parsed && parsed.subpage) {
        const sub = (parsed.word || c).split('/')[0] + '/translations';
        if (!tried.has(sub)) queue.unshift(sub);
      }
    }
    if (!saw && lastErr) throw lastErr;
    return null;
  }
  function lookupToast(kind, word) { toast(esc(C.lookupFailureMessage(kind, word))); }
  async function addSentenceWord(surface, el) {
    const cands = C.wordCandidates(surface);
    if (!cands.length) { toast('请长按一个英文单词'); return; }
    const local = findLocal(cands);
    if (local) { commitAdd(local, el); return; }
    if (addLock) return;
    addLock = true;
    if (el) el.classList.add('adding');
    try {
      const entry = await lookupOnline(cands);
      if (!entry || !entry.meaning) { lookupToast('none', cands[0]); return; }
      commitAdd(entry, el);
    } catch (e) {
      lookupToast(e && e.kind || C.classifyLookupError(e, navigator.onLine), cands[0]);
    } finally {
      addLock = false;
      if (el) el.classList.remove('adding');
    }
  }
  window.__addSentenceWord = addSentenceWord;
  let hold = null;
  function clearHold() {
    if (!hold) return;
    clearTimeout(hold.t);
    if (hold.el) hold.el.classList.remove('pressing');
    hold = null;
    imePressHold = 0;
    if (!imeHeldNow()) settleImeFocus(IME_GRACE);
  }
  $app.addEventListener('click', e => {
    const btn = e.target.closest && e.target.closest('[data-speak]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    speak(btn.getAttribute('data-speak') || '');
  });
  $app.addEventListener('pointerdown', e => {
    const tok = e.target.closest && e.target.closest('.sent .tok');
    if (!tok || e.button === 2) return;
    clearHold();
    tok.classList.add('pressing');
    const x = e.clientX, y = e.clientY;
    hold = { el: tok, x, y, t: setTimeout(() => { const el = tok; clearHold(); addSentenceWord(el.dataset.w, el); }, 450) };
    imePressHold = 1;
  });
  $app.addEventListener('pointermove', e => {
    if (!hold) return;
    if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 12) clearHold();
  });
  $app.addEventListener('pointerup', clearHold);
  $app.addEventListener('pointercancel', clearHold);
  $app.addEventListener('contextmenu', e => {
    const tok = e.target.closest && e.target.closest('.sent .tok');
    if (!tok) return;
    e.preventDefault();
    clearHold();
    addSentenceWord(tok.dataset.w, tok);
  });


  function etymologyBlock(word) {
    const ev = C.etymologyOf(word);
    if (!ev || !ev.parts || !ev.parts.length) return '';
    const chain = ev.parts.map(p => {
      const form = esc(p.display || p.form);
      return p.kind === 'root' ? `<b>${form}</b>` : form;
    }).join('<span class="etymon-plus">+</span>');
    const items = ev.parts.map(p => {
      const gloss = p.meaningZh || p.meaning || '';
      const lang = p.langZh || '';
      return `<li><i>${esc(p.label)}</i> ${esc(gloss)}${lang ? `<span class="etymon-lang">${esc(lang)}</span>` : ''}</li>`;
    }).join('');
    const src = ev.attribution || 'Etymoasis，数据来自维基词典贡献者，CC BY-SA 4.0';
    const href = ev.source || 'https://etymoasis.me/';
    return `<div class="etymon"><div class="etymon-title">词根词缀</div><div class="etymon-chain">${chain}</div><ul class="etymon-list">${items}</ul><p class="etymon-src">来源：<a href="${esc(href)}" target="_blank" rel="noopener">${esc(src)}</a></p></div>`;
  }

  function splitCoreRoot(text) {
    const raw = String(text || '').trim();
    const lead = raw.match(/^([A-Za-z][A-Za-z0-9-]*-?)（([^）]*)）\s*(.*)$/);
    const tidy = s => s
      .replace(/动词古英语|古诺尔斯语|古英语|拉丁/g, ' ')
      .replace(/的\s*的/g, '的')
      .replace(/\s*\+\s*/g, ' + ')
      .replace(/\s*→\s*/g, ' → ')
      .replace(/([\u4e00-\u9fff”"])([A-Za-z])/g, '$1 $2')
      .replace(/([A-Za-z])([\u4e00-\u9fff])/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .replace(/^[，,；;、\s]+/, '')
      .replace(/，\s*，/g, '，')
      .trim();
    if (lead) return { morpheme: lead[1], gloss: [lead[2], lead[3]].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim() };
    const any = raw.match(/([A-Za-z][A-Za-z0-9-]*-?)（([^）]*)）/);
    if (any) return { morpheme: any[1], gloss: tidy(raw.replace(any[0], ' ' + any[2] + ' ')) };
    const word = raw.match(/[A-Za-z][A-Za-z-]{2,}/);
    if (word) return { morpheme: word[0], gloss: tidy(raw.replace(word[0], ' ')) };
    return { morpheme: '', gloss: raw };
  }
  function glossBits(s) {
    return String(s || '').split(/[；;，,]/).map(t => t.replace(/\s+/g, '')).filter(t => t.length >= 2);
  }
  function glossOverlap(a, b) {
    const pa = glossBits(a), pb = glossBits(b);
    return pa.some(p => pb.indexOf(p) !== -1);
  }
  const CORE_KEY_LABEL = '考试重点';
  function coreGlossHtml(gloss) {
    const parts = String(gloss || '').split('；');
    return parts.map((part, i) => `<span class="core-gloss-part">${esc(i < parts.length - 1 ? part + '；' : part)}</span>`).join('');
  }
  function coreSenseKey(w, sense) {
    if (sense && sense.key === true) return true;
    const rows = w && Array.isArray(w.senses) ? w.senses : [];
    return rows.some(r => r && r.key === true && glossOverlap(sense.gloss, r.gloss));
  }
  function coreBlock(w) {
    if (!C.coreOf) return '';
    const core = w && C.coreOf(w.word);
    if (!core || !core.scene) return '';
    const list = (Array.isArray(core.senses) ? core.senses : []).filter(s => s && s.gloss);
    const rows = list.map(s => {
      const key = coreSenseKey(w, s);
      const mark = key ? `<span class="core-key">${CORE_KEY_LABEL}</span>` : '';
      return `<li class="core-sense${key ? ' is-key' : ''}"><div class="core-gloss-row"><span class="tag">${esc(s.pos)}</span><b class="core-gloss">${coreGlossHtml(s.gloss)}</b></div>${mark}<i class="core-tick" aria-hidden="true"></i><p class="core-line">${esc(s.line || '')}</p></li>`;
    }).join('');
    const root = core.root && (core.root.text || core.root.morpheme) ? core.root : null;
    const parts = root ? (root.morpheme ? { morpheme: String(root.morpheme), gloss: String(root.gloss || root.text || '') } : splitCoreRoot(root.text)) : null;
    const chips = root && Array.isArray(root.cognates) ? root.cognates.filter(Boolean) : [];
    const rootHtml = parts ? `<div class="core-root"><div class="core-root-line"><span class="core-root-pill">词根</span>${parts.morpheme ? `<b class="core-morph">${esc(parts.morpheme)}</b>` : ''}${parts.gloss ? `<span class="core-root-gloss">${esc(parts.gloss)}</span>` : ''}</div>${chips.length ? `<div class="core-cognates"><span class="core-homo">同源</span>${chips.map(c => `<span class="core-chip">${esc(c)}</span>`).join('')}</div>` : ''}</div>` : '';
    const confRows = (Array.isArray(core.confusables) ? core.confusables : []).filter(c => c && c.word);
    const confHtml = confRows.length ? `<details class="core-confuse"><summary><span>易混词 · ${confRows.length} 个</span><i class="core-chevron" aria-hidden="true"></i></summary><ul>${confRows.map(c => `<li><b>${esc(c.word)}</b>${esc(c.note || '')}</li>`).join('')}</ul></details>` : '';
    const stack = list.length > 6 ? ' is-stack' : '';
    return `<section class="core"><div class="core-head"><span class="core-emoji" aria-hidden="true">${esc(core.emoji || '')}</span><span class="core-label">核心含义 · 小剧场</span></div><div class="core-narrator"><img class="core-mascot" src="assets/dog-mascot-transparent.png?v=22" alt=""><p class="core-scene">${esc(core.scene)}</p></div>${rows ? `<ul class="core-senses${stack}">${rows}</ul>` : ''}${rootHtml}${confHtml}</section>`;
  }
  function meaningLine(w, big) {
    return `<div class="dmean${big ? ' big' : ''}"><span class="tag">${esc(w.pos)}</span> ${esc(w.meaning)}</div>`;
  }
  function meaningBlock(w, big) {
    const rows = C.sensesOf(w.word);
    if (!rows.length) return meaningLine(w, big);
    const items = rows.map(r => {
      const high = r.is_high_freq === true;
      const mark = high ? '<span class="sense-mark">高频义项</span>' : '';
      return `<li class="sense${high ? ' sense-high' : ''}"><span class="tag">${esc(r.pos)}</span> <span class="sense-gloss">${esc(r.gloss)}</span>${mark}</li>`;
    }).join('');
    return `<ul class="senses${big ? ' big' : ''}">${items}</ul>`;
  }
  function detail(w, mode) {
    const gloss = mode === 'line' ? meaningLine(w, false) : meaningBlock(w, false);
    return `<div class="detail"><div class="dhead"><b>${esc(w.word)}</b> <span class="ipa">${esc(w.ipa)}</span> ${sayBtn(w.word)}</div>` + coreBlock(w) + gloss + etymologyBlock(w.word) + exampleBlocks(w, true, { realZhOnly: true }) + '</div>';
  }
  function gradeButtons(card) {
    const p = C.preview(card, now());
    return `<div class="grades">${[1, 2, 3, 4].map(g => `<button class="g${g}" data-g="${g}">${C.RATING_LABELS[g]}<small>${C.fmtInterval(p[g])}</small></button>`).join('')}</div>`;
  }

  // 会话统计。learnDict 是当前新词单词卡打完分、还没做的那一道默写。
  let SESS = null, learnDict = null;
  // 今日回顾答题倒计时（仅 SESS.kind==='review'）。
  let rvTimer = null, rvDeadline = 0, rvPausedAt = 0, rvTickFn = null;
  let rvLastTick = 0;
  function beepWavUrl(freq,ms,vol){ const sr=22050,n=Math.floor(sr*ms/1000); const buf=new ArrayBuffer(44+n*2); const d=new DataView(buf); const ws=(o,s)=>{for(let i=0;i<s.length;i++)d.setUint8(o+i,s.charCodeAt(i));}; ws(0,'RIFF'); d.setUint32(4,36+n*2,true); ws(8,'WAVE'); ws(12,'fmt '); d.setUint32(16,16,true); d.setUint16(20,1,true); d.setUint16(22,1,true); d.setUint32(24,sr,true); d.setUint32(28,sr*2,true); d.setUint16(32,2,true); d.setUint16(34,16,true); ws(36,'data'); d.setUint32(40,n*2,true); for(let i=0;i<n;i++){ const env=Math.min(1,i/200)*Math.pow(1-i/n,2); d.setInt16(44+i*2, Math.sin(2*Math.PI*freq*i/sr)*env*vol*32767, true); } return URL.createObjectURL(new Blob([buf],{type:'audio/wav'})); }
  const SND={ tick:new Audio(beepWavUrl(880,90,0.6)), tickHi:new Audio(beepWavUrl(1200,90,0.6)), buzz:new Audio(beepWavUrl(220,200,0.7)) };
  document.addEventListener('pointerdown',()=>{ Object.values(SND).forEach(a=>{ try{ a.muted=true; const p=a.play(); if(p&&p.then) p.then(()=>{a.pause();a.currentTime=0;a.muted=false;}).catch(()=>{a.muted=false;}); else {a.pause();a.currentTime=0;a.muted=false;} }catch(e){} }); },{once:true});
  function beep(which){ try{ const a=SND[which]; a.currentTime=0; const p=a.play(); if(p&&p.catch) p.catch(()=>{}); }catch(e){} }
  function clearRvTimer() {
    clearInterval(rvTimer);
    rvTimer = null;
    rvDeadline = 0;
    rvPausedAt = 0;
    rvTickFn = null;
    const el = document.getElementById('rvcount');
    if (el) el.remove();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (rvDeadline && !rvPausedAt) {
        rvPausedAt = Date.now();
        clearInterval(rvTimer);
        rvTimer = null;
      }
      return;
    }
    if (rvPausedAt && rvDeadline) {
      rvDeadline += Date.now() - rvPausedAt;
      rvPausedAt = 0;
      if (rvTickFn && !rvTimer) {
        rvTickFn();
        rvTimer = setInterval(rvTickFn, 250);
      }
    }
  });
  function startSess(kind, total) { SESS = { kind, total, done: 0, correct: 0, food0: S.fox.food, t0: now() }; }
  function progressBar(done, total, label) {
    const pct = total ? Math.min(100, done / total * 100) : 0;
    return `<div class="sessbar"><button class="back" onclick="__go('home')" aria-label="返回首页">✕</button><div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div><span>${label}</span></div>`;
  }
  function summary(title, sub, extra) {
    const s = SESS || { done: 0, correct: 0, food0: S.fox.food, t0: now() };
    const acc = s.done ? Math.round(s.correct / s.done * 100) + '%' : '-';
    const mins = Math.max(1, Math.round((now() - s.t0) / 60000));
    return `<div class="card summary pop"><div class="sumfox">${dogSVG(foxInfo().st, S.fox.hunger, 'bounce')}</div><h2>${title}</h2><p class="muted">${sub}</p>
      <div class="sumstats"><div><b>${s.done}</b><span>完成</span></div><div><b>${acc}</b><span>正确率</span></div><div><b>+${Math.max(0, S.fox.food - s.food0)}</b><span>🦴 狗粮</span></div><div><b>${mins}</b><span>分钟</span></div></div>${extra || ''}</div>`;
  }

  function showQ(container, w, type, next) {
    const q = makeQ(w, type);
    container.innerHTML = `<div class="card qcard enter" id="qc"><div class="qtype">${q.title}</div><div class="prompt">${q.prompt}</div><div id="ans"></div><div id="fb"></div></div>`;
    const ans = container.querySelector('#ans'), fb = container.querySelector('#fb'), qc = container.querySelector('#qc');
    // 静音题（无 q.say）必须停掉上一题余音和未触发的自动播定时器，避免今日回顾乱播。
    // 看词选意 / 单词卡 / 听音默写：先停旧的，再按原规则安排本词自动播（看词选意在 autoPlay 开启时仍读一次）。
    const willSpeak = !!(q.say && (q.forceSay || S.settings.autoPlay));
    stopSpeech();
    if (willSpeak) queueSpeak(() => speak(q.say), 200);
    let settled = false;
    function finish(rating, pre, asTimeout) {
      if (settled) return;
      settled = true;
      clearRvTimer();
      releaseIme();
      const ok = rating > 1; const m = record(w, rating);
      if (SESS) { SESS.done++; if (ok) SESS.correct++; }
      flash(qc, ok ? 'good' : 'bad');
      if (q.zhRaw) { const z = container.querySelector('.prompt .exzh'); if (z) z.textContent = C.revealExampleZh(q.zhRaw); }
      const glossMode = (type === 'dictation' || type === 'meaningType') ? 'line' : 'senses';
      const verdict = asTimeout ? '✘ 超时 · 今天重学' : (q.flash ? C.RATING_LABELS[rating] : ok ? '✔ 正确' : '✘ 再接再厉');
      fb.innerHTML = (pre || '') + `<div class="verdict ${ok ? 'ok' : 'err'}"><b>${verdict}</b> <span>${esc(m)}</span></div>${detail(w, glossMode)}<button class="primary block" id="nx">下一个 →<kbd>Enter</kbd></button>`;
      const b = fb.querySelector('#nx'); b.onclick = next; try { b.focus({ preventScroll: true }); } catch (e) { b.focus(); }
    }
    function timeoutFail() {
      if (settled) return;
      beep('buzz');
      stopSpeech();
      ans.querySelectorAll('button, input').forEach(el => { el.disabled = true; });
      if (q.flash || q.options) {
        finish(C.Rating.Again, '<div class="answer">⏰ 超时，今天重学</div>', true);
        return;
      }
      // typed：复用 go(true) 展示逻辑，前缀换超时文案。
      const inp = ans.querySelector('#inp');
      const typed0 = (q.typed && q.typed[0]) ? q.typed[0] : '';
      const userVal = inp && inp.value ? inp.value : '';
      finish(C.Rating.Again, `<div class="answer">⏰ 超时，今天重学 · 正确答案：<b>${esc(typed0)}</b>${userVal ? '，你的答案：<s>' + esc(userVal) + '</s>' : ''}</div>`, true);
    }
    if (q.flash) {
      releaseIme();
      ans.innerHTML = `<button class="primary block" id="show">想一想，然后查看释义<kbd>空格</kbd></button>`;
      ans.querySelector('#show').onclick = () => {
        flash(qc, 'flip');
        ans.innerHTML = `${detail(w)}<div class="hint center">你记得怎么样？</div>` + gradeButtons(cards()[w.word]);
        ans.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { ans.innerHTML = ''; finish(+b.dataset.g); });
      };
    } else if (q.options) {
      releaseIme();
      ans.className = 'opts';
      q.options.forEach(o => { const b = document.createElement('button'); b.textContent = o.label; b.onclick = () => {
        [...ans.children].forEach((c, i) => { c.disabled = true; if (q.options[i].ok) c.classList.add('right'); if (q.options[i].reveal) c.textContent = q.options[i].reveal; });
        if (!o.ok) b.classList.add('wrong'); finish(o.ok ? C.Rating.Good : C.Rating.Again); }; ans.appendChild(b); });
    } else {
      ans.innerHTML = `<div id="ime-dock">${q.dockTip ? SENT_TIP_HTML : ''}<div class="typerow"><input type="text" id="inp" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="输入英文单词"><button class="primary" id="sub">提交</button><button class="ghost" id="skip">不会</button></div></div>`;
      const inp = ans.querySelector('#inp'); try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); }
      const go = (give) => { if (inp.disabled) return; inp.disabled = true; const ok = !give && q.typed.some(t => C.answerMatch(inp.value, t));
        finish(ok ? C.Rating.Good : C.Rating.Again, ok ? '' : `<div class="answer">正确答案：<b>${esc(q.typed[0])}</b>${inp.value ? '，你的答案：<s>' + esc(inp.value) + '</s>' : ''}</div>`); };
      ans.querySelector('#sub').onclick = () => go(false); ans.querySelector('#skip').onclick = () => go(true);
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(false); } };
      scheduleIme();
    }
    // 仅复习队列加倒计时；自由练习不加。选择类与 flash=5s，拼写类=10s。
    if (SESS && SESS.kind === 'review') {
      const limit = (type === 'clozeType' || type === 'meaningType') ? 10000 : 5000;
      clearRvTimer();
      rvDeadline = Date.now() + limit;
      rvLastTick = 0;
      const qtype = container.querySelector('.qtype');
      if (qtype) qtype.insertAdjacentHTML('beforeend', '<span id="rvcount" class="rvcount">⏱ 5</span>');
      rvTickFn = () => {
        if (!rvDeadline || rvPausedAt || settled) return;
        const msLeft = rvDeadline - Date.now();
        const left = Math.max(0, Math.ceil(msLeft / 1000));
        if (left<=3&&left>=1&&left!==rvLastTick){ rvLastTick=left; beep(left===1?'tickHi':'tick'); }
        const el = document.getElementById('rvcount');
        if (el) {
          el.textContent = '⏱ ' + left;
          el.classList.toggle('low', left <= 2);
        }
        if (msLeft <= 0) timeoutFail();
      };
      rvTickFn();
      rvTimer = setInterval(rvTickFn, 250);
    }
  }

  // ---------- 键盘快捷键（桌面） ----------
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || ''; const typing = /INPUT|TEXTAREA|SELECT/.test(tag);
    const q = s => $app.querySelector(s);
    if (e.key === 'Enter' && !typing && q('#nx')) { e.preventDefault(); q('#nx').click(); return; }
    if (typing) return;
    if (e.key === ' ' && q('#show')) { e.preventDefault(); q('#show').click(); return; }
    if (/^[1-4]$/.test(e.key)) {
      const g = q(`[data-g="${e.key}"]`); if (g) { e.preventDefault(); g.click(); return; }
      const opts = $app.querySelectorAll('#ans.opts button:not(:disabled)'); const b = opts[+e.key - 1]; if (b) { e.preventDefault(); b.click(); }
    }
  });

  // ---------- 视图 ----------
  const views = {};
  const TAB_OF = { home: 'home', study: 'study', learn: 'study', review: 'study', preview: 'study', practice: 'practice', sentence: 'practice', pet: 'pet', me: 'me', words: 'me', settings: 'me', books: 'me', capture: 'home', lookup: 'home' };
  let navSeq = 0;
  function go(v, arg) {
    if (!(v in views)) v = 'home';
    clearRvTimer();
    clearHeroTimers();
    stopSpeech();
    releaseIme();
    if (!BOOK || BOOK.id !== S.bookId) learnDict = null;
    document.querySelectorAll('#nav [data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === TAB_OF[v]));
    document.body.dataset.view = v;
    location.hash = v; const seq = ++navSeq;
    const render = () => { if (seq !== navSeq) return; views[v](arg); $app.classList.remove('fade'); void $app.offsetWidth; $app.classList.add('fade'); window.scrollTo(0, 0); };
    if (BOOK && BOOK.id === S.bookId) return render();
    $app.innerHTML = '<div class="card loading"><div class="spinner"></div>正在加载词书…</div>';
    return loadBook(S.bookId).then(b => { BOOK = b; S.bookId = b.id; render(); }).catch(e => { $app.innerHTML = `<div class="card err">词书加载失败，请检查网络后刷新页面。（${esc(e.message)}）</div>`; });
  }
  document.getElementById('nav').onclick = e => { const b = e.target.closest('[data-view]'); if (b) go(b.dataset.view); };
  window.__go = go;

  function ring(pct, size) {
    const r = 52, c = 2 * Math.PI * r, off = c * (1 - Math.min(1, pct));
    return `<svg class="ring" viewBox="0 0 120 120" width="${size}" height="${size}"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F0BB51"/><stop offset="1" stop-color="#A27650"/></linearGradient></defs>
      <circle cx="60" cy="60" r="${r}" class="ring-bg"/><circle cx="60" cy="60" r="${r}" class="ring-fg" stroke="url(#rg)" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 60 60)"/></svg>`;
  }
  function weekBars() {
    const days = []; let max = 1;
    for (let i = 6; i >= 0; i--) { const k = C.shiftDay(today(), -i); const s = S.days[k] || { new: 0, review: 0 }; const n = (s.new || 0) + (s.review || 0); max = Math.max(max, n); days.push({ k, n }); }
    const wd = ['日', '一', '二', '三', '四', '五', '六'];
    return `<div class="week">${days.map(d => `<div class="wcol ${d.k === today() ? 'today' : ''}"><span class="wn">${d.n || ''}</span><div class="wbar"><i style="height:${Math.max(4, d.n / max * 100)}%"></i></div><span>${d.k === today() ? '今' : wd[new Date(d.k + 'T12:00:00').getDay()]}</span></div>`).join('')}</div>`;
  }
  function calendar() {
    let cal = ''; const start = C.shiftDay(today(), -27); const pad = (new Date(start + 'T12:00:00').getDay() + 6) % 7;
    cal += ['一', '二', '三', '四', '五', '六', '日'].map(x => `<div class="h">${x}</div>`).join('') + '<div class="h"></div>'.repeat(pad);
    const paw = '<img class="paw" src="assets/paw.svg?v=15" alt="" width="28" height="28">';
    for (let i = 0; i < 28; i++) { const k = C.shiftDay(start, i); const on = S.studyDays.includes(k); cal += `<div class="${on ? 'on' : ''} ${k === today() ? 'td' : ''}" title="${k}">${on ? paw : +k.slice(8)}</div>`; }
    return `<div class="cal">${cal}</div>`;
  }
  function calendarCard() {
    return `<div class="card calcard"><div class="ctitle"><span>近 28 天打卡</span><button type="button" class="sharecal">转发</button></div>${calendar()}</div>`;
  }

  // A 字幕方卡 1080×1080。页内 28 天打卡日历不动，分享图只画风景金句。
  // 间距跟核准稿：底部暗渐变、左上书本探头、金线、原句、中文、出处。卡片上只有这一枚标志。
  const SHARE_LOGO = 'assets/icons/logo-doubao-2048.png?v=22';
  const SHARE_CREAM = '#FFFCF7';
  const SHARE_GOLD = '#F0BB51';
  const SHARE_BRAND = 'Dog Verb  ·  每日金句';
  const SHARE_EN = 'italic 38px "Inria Serif", "Iowan Old Style", Palatino, Georgia, serif';
  const SHARE_ZH = '28px "Noto Serif SC", "Songti SC", "Noto Serif CJK SC", serif';
  const SHARE_TITLE = '24px "Noto Sans SC", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const SHARE_SMALL = '18px "Noto Sans SC", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const SHARE_STATS = '32px "Noto Sans SC", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const QUOTE_LAYOUT = [
    { en: ["I'd love to stay and talk,", 'but I just remembered I have to run away.'], zh: ['我很想留下来聊，但我突然想起我得逃走了。'], photo: 'assets/landscapes/kubota-garden-seattle.jpg?v=22', focus: [0.48, 0.68] },
    { en: ["I don't cry.", 'I sold my tear ducts to an organ bank', 'for cash two years ago.'], zh: ['我不哭。两年前我就把泪腺卖给器官库套现了。'], photo: 'assets/landscapes/lyon-riverside-terrace.jpg?v=22', focus: [0.36, 0.46] },
    { en: ['And one day, I will try lettuce,', 'but not tonight.'], zh: ['总有一天我会试试生菜，但不是今晚。'], photo: 'assets/landscapes/wallabi-beach.jpg?v=22', focus: [0.62, 0.42] }
  ];
  const shareBitmaps = {};
  function loadShareBitmap(src) {
    if (!shareBitmaps[src]) {
      shareBitmaps[src] = decodeShareBitmap(src).catch(err => { delete shareBitmaps[src]; throw err; });
    }
    return shareBitmaps[src];
  }
  function decodeShareBitmap(src) {
    const img = new Image();
    img.decoding = 'sync';
    const loaded = new Promise((resolve, reject) => {
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image'));
      img.src = src;
    });
    return loaded.then(async () => {
      if (typeof img.decode === 'function') {
        try { await img.decode(); } catch (e) { if (!(img.naturalWidth || img.width)) throw e; }
      }
      const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      if (!w || !h) throw new Error('image');
      let bitmap = img;
      if (typeof createImageBitmap === 'function') {
        try {
          const bmp = await createImageBitmap(img);
          if (bmp && bmp.width && bmp.height) bitmap = bmp;
        } catch (e) { bitmap = img; }
      }
      return { bitmap, width: bitmap.width || w, height: bitmap.height || h, src };
    });
  }
  function alphaBounds(src) {
    const w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
    const full = { x: 0, y: 0, w: w, h: h };
    try {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx || !ctx.getImageData) return full;
      ctx.drawImage(src, 0, 0);
      const data = ctx.getImageData(0, 0, w, h).data;
      if (!data) return full;
      let minX = w, minY = h, maxX = -1, maxY = -1;
      for (let y = 0; y < h; y++) {
        const row = y * w * 4;
        for (let x = 0; x < w; x++) if (data[row + x * 4 + 3] > 16) {
          if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y;
        }
      }
      if (maxX < 0) return full;
      return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    } catch (e) { return full; }
  }
  function traceRound(g, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath();
    g.moveTo(x + radius, y);
    g.arcTo(x + w, y, x + w, y + h, radius);
    g.arcTo(x + w, y + h, x, y + h, radius);
    g.arcTo(x, y + h, x, y, radius);
    g.arcTo(x, y, x + w, y, radius);
    g.closePath();
  }
  function coverSource(sw, sh, dw, dh, focus) {
    const scale = Math.max(dw / sw, dh / sh);
    const nw = Math.ceil(sw * scale), nh = Math.ceil(sh * scale);
    let left = Math.round(focus[0] * nw - dw / 2), top = Math.round(focus[1] * nh - dh / 2);
    left = Math.max(0, Math.min(left, nw - dw));
    top = Math.max(0, Math.min(top, nh - dh));
    return { sx: left * sw / nw, sy: top * sh / nh, sw: dw * sw / nw, sh: dh * sh / nh };
  }
  function drawCentered(g, y, text, font, fill, W) {
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'top';
    const width = g.measureText(text).width;
    if (width > 1000) throw new Error('line');
    g.fillStyle = 'rgba(0,0,0,0.706)';
    g.fillText(text, W / 2, y + 2);
    g.fillStyle = fill;
    g.fillText(text, W / 2, y);
  }
  function assertOpaqueCopied(g, bitmap, box, dx, dy, dw, dh, label) {
    let live, refData;
    try {
      const ref = document.createElement('canvas');
      ref.width = Math.max(1, Math.round(dw)); ref.height = Math.max(1, Math.round(dh));
      const rg = ref.getContext('2d', { willReadFrequently: true });
      if (!rg || !rg.getImageData) return;
      rg.drawImage(bitmap, box.x, box.y, box.w, box.h, 0, 0, ref.width, ref.height);
      refData = rg.getImageData(0, 0, ref.width, ref.height).data;
      live = g.getImageData(Math.round(dx), Math.round(dy), ref.width, ref.height).data;
    } catch (e) { return; }
    if (!live || !refData || live.length !== refData.length) return;
    let diff = 0, n = 0;
    for (let i = 0; i < refData.length; i += 16) {
      if (refData[i + 3] < 200) continue;
      diff += Math.abs(live[i] - refData[i]) + Math.abs(live[i + 1] - refData[i + 1]) + Math.abs(live[i + 2] - refData[i + 2]);
      n++;
    }
    if (!n || diff / n > 24) throw new Error(label);
  }
  function assertCardPainted(g, W, H, logo) {
    let band;
    try { band = g.getImageData(0, Math.round(H * 0.4), W, 1).data; } catch (e) { return; }
    if (!band || band.length < 16) return;
    let min = 255, max = 0, opaque = 0;
    for (let i = 0; i < band.length; i += 16) {
      const lum = band[i] * 0.3 + band[i + 1] * 0.59 + band[i + 2] * 0.11;
      if (lum < min) min = lum; if (lum > max) max = lum;
      if (band[i + 3] > 200) opaque++;
    }
    if (max - min < 12 || opaque < 8) throw new Error('blank');
    assertOpaqueCopied(g, logo.bitmap, logo.box, logo.x, logo.y, logo.w, logo.h, 'logo');
  }
  function canvasBlob(canvas) {
    return new Promise((resolve, reject) => {
      if (!canvas.toBlob) { reject(new Error('no image')); return; }
      canvas.toBlob(b => b ? resolve(b) : reject(new Error('empty image')), 'image/png');
    });
  }
  function paintSettled() {
    return new Promise(resolve => {
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(finish);
      setTimeout(finish, 32);
    });
  }
  async function ensureQuoteFonts() {
    const fonts = document.fonts;
    if (!fonts || typeof fonts.load !== 'function') return;
    await Promise.all([
      fonts.load('italic 38px "Inria Serif"'),
      fonts.load('28px "Noto Serif SC"'),
      fonts.load('32px "Noto Sans SC"'),
      fonts.load('24px "Noto Sans SC"'),
      fonts.load('18px "Noto Sans SC"')
    ].map(job => Promise.resolve(job).catch(() => {})));
  }
  // 当天已经完成的数量。new 在学完一个新词时 +1；review 只在到期卡完成复习时 +1。
  // 不读每日目标 settings.dailyNew，也不读还没做的待复习队列。
  function finishedToday(dayKey) {
    const row = S.days && S.days[dayKey];
    const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; };
    return { studied: num(row && row.new), reviewed: num(row && row.review) };
  }
  // ============================================================
// Dog Verb · 每日金句卡 竖版渲染（2160×3240）
// 用途：整体替换 app.js 里的旧 async function renderQuoteCard(dayKey)
// 版本钉：app.js?v=41 / sw.js 缓存名 dog-verb-shell-v41
// 依赖（同作用域内已存在，不要重复定义）：loadShareBitmap、canvasBlob、
//        paintSettled、finishedToday、S、today()
// ============================================================

/* ---- 30 天卡组数据（逐字定稿，勿改写 en / zh）---- */
// Dog Verb 每日金句 · 30 天卡组数据（与 cards 定稿逐字一致，勿改写 en/zh）
const SHARE_CARDS = [
  { day: 1, layout: 1, tone: 1, photo: "assets/landscapes/dv-b01.jpg?v=41",
    en: "Hope is a good thing, maybe the best of things, and no good thing ever dies.",
    zh: "希望是好东西，也许是世上最好的东西；好东西，永远不会消失。", source: "《肖申克的救赎》　The Shawshank Redemption · 1994" },
  { day: 2, layout: 2, tone: 1, photo: "assets/landscapes/dv-b02.jpg?v=41",
    en: "Get busy living, or get busy dying.",
    zh: "要么忙着活下去，要么忙着去死。", source: "《肖申克的救赎》　The Shawshank Redemption · 1994" },
  { day: 3, layout: 3, tone: 1, photo: "assets/landscapes/dv-b03.jpg?v=41",
    en: "I'm gonna make him an offer he can't refuse.",
    zh: "我会给他一个他无法拒绝的条件。", source: "《教父》　The Godfather · 1972" },
  { day: 4, layout: 4, tone: 1, photo: "assets/landscapes/dv-b04.jpg?v=41",
    en: "Keep your friends close, but your enemies closer.",
    zh: "亲近朋友，但更要亲近敌人。", source: "《教父 2》　The Godfather Part II · 1974" },
  { day: 5, layout: 1, tone: 1, photo: "assets/landscapes/dv-b05.jpg?v=41",
    en: "A man who doesn't spend time with his family can never be a real man.",
    zh: "不花时间陪家人的男人，算不上真正的男人。", source: "《教父》　The Godfather · 1972" },
  { day: 6, layout: 2, tone: 2, photo: "assets/landscapes/dv-b06.jpg?v=41",
    en: "You either die a hero, or you live long enough to see yourself become the villain.",
    zh: "你要么作为英雄死去，要么活到看着自己变成恶人。", source: "《黑暗骑士》　The Dark Knight · 2008" },
  { day: 7, layout: 3, tone: 1, photo: "assets/landscapes/dv-b07.jpg?v=41",
    en: "Some men just want to watch the world burn.",
    zh: "有些人只想看着世界烧起来。", source: "《黑暗骑士》　The Dark Knight · 2008" },
  { day: 8, layout: 4, tone: 1, photo: "assets/landscapes/dv-b08.jpg?v=41",
    en: "Greed, for lack of a better word, is good.",
    zh: "贪婪——找不到更好的词了——它是好的。", source: "《华尔街》　Wall Street · 1987" },
  { day: 9, layout: 3, tone: 1, photo: "assets/landscapes/dv-b01.jpg?v=41",
    en: "Coffee is for closers.",
    zh: "咖啡是给成交的人喝的。", source: "《拜金一族》　Glengarry Glen Ross · 1992" },
  { day: 10, layout: 4, tone: 1, photo: "assets/landscapes/dv-b02.jpg?v=41",
    en: "Always be closing.",
    zh: "永远在成交。", source: "《拜金一族》　Glengarry Glen Ross · 1992" },
  { day: 11, layout: 1, tone: 1, photo: "assets/landscapes/dv-b03.jpg?v=41",
    en: "You come at the king, you best not miss.",
    zh: "你要动国王，最好别打偏。", source: "《火线》　The Wire · 2002" },
  { day: 12, layout: 2, tone: 2, photo: "assets/landscapes/dv-b04.jpg?v=41",
    en: "A man must have a code.",
    zh: "人得有自己的规矩。", source: "《火线》　The Wire · 2002" },
  { day: 13, layout: 3, tone: 1, photo: "assets/landscapes/dv-b05.jpg?v=41",
    en: "Chaos isn't a pit. Chaos is a ladder.",
    zh: "混乱不是深渊，混乱是梯子。", source: "《权力的游戏》　Game of Thrones · 2011" },
  { day: 14, layout: 4, tone: 1, photo: "assets/landscapes/dv-b06.jpg?v=41",
    en: "A lion doesn't concern himself with the opinions of a sheep.",
    zh: "狮子不在乎羊的看法。", source: "《权力的游戏》　Game of Thrones · 2011" },
  { day: 15, layout: 1, tone: 1, photo: "assets/landscapes/dv-b07.jpg?v=41",
    en: "The man who passes the sentence should swing the sword.",
    zh: "判人死刑的人，应该自己挥剑。", source: "《权力的游戏》　Game of Thrones · 2011" },
  { day: 16, layout: 2, tone: 1, photo: "assets/landscapes/dv-b08.jpg?v=41",
    en: "I am not in danger, Skyler. I am the danger.",
    zh: "我不是身处危险，我就是危险。", source: "《绝命毒师》　Breaking Bad · 2008" },
  { day: 17, layout: 2, tone: 1, photo: "assets/landscapes/dv-b01.jpg?v=41",
    en: "Say my name.",
    zh: "说出我的名字。", source: "《绝命毒师》　Breaking Bad · 2008" },
  { day: 18, layout: 3, tone: 2, photo: "assets/landscapes/dv-b02.jpg?v=41",
    en: "There are two kinds of pain: the sort of pain that makes you strong, or useless pain.",
    zh: "痛苦有两种：让你变强的那种，和毫无用处的那种。", source: "《纸牌屋》　House of Cards · 2013" },
  { day: 19, layout: 4, tone: 1, photo: "assets/landscapes/dv-b03.jpg?v=41",
    en: "Power is a lot like real estate. It's all about location, location, location.",
    zh: "权力很像房地产，关键永远是位置、位置、位置。", source: "《纸牌屋》　House of Cards · 2013" },
  { day: 20, layout: 1, tone: 1, photo: "assets/landscapes/dv-b04.jpg?v=41",
    en: "If you don't like what's being said, change the conversation.",
    zh: "不喜欢别人说的，就换掉这场对话。", source: "《广告狂人》　Mad Men · 2007" },
  { day: 21, layout: 2, tone: 1, photo: "assets/landscapes/dv-b05.jpg?v=41",
    en: "People tell you who they are, but we ignore it, because we want them to be who we want them to be.",
    zh: "人早就告诉过你他是什么人，是我们自己不肯听。", source: "《广告狂人》　Mad Men · 2007" },
  { day: 22, layout: 3, tone: 1, photo: "assets/landscapes/dv-b06.jpg?v=41",
    en: "You are not serious people.",
    zh: "你们不是认真的人。", source: "《继承之战》　Succession · 2018" },
  { day: 23, layout: 4, tone: 1, photo: "assets/landscapes/dv-b07.jpg?v=41",
    en: "I'm not a psychopath, I'm a high-functioning sociopath. Do your research.",
    zh: "我不是精神病，我是高功能反社会，去做点功课。", source: "《神探夏洛克》　Sherlock · 2010" },
  { day: 24, layout: 1, tone: 2, photo: "assets/landscapes/dv-b08.jpg?v=41",
    en: "Nobody exists on purpose. Nobody belongs anywhere. Everybody's gonna die. Come watch TV.",
    zh: "没有人是为某个目的而存在，没有人属于任何地方，大家都会死。来，看电视。", source: "《瑞克和莫蒂》　Rick and Morty · 2013" },
  { day: 25, layout: 4, tone: 1, photo: "assets/landscapes/dv-b01.jpg?v=41",
    en: "It's only after we've lost everything that we're free to do anything.",
    zh: "只有失去一切之后，我们才自由得起来。", source: "《搏击俱乐部》　Fight Club · 1999" },
  { day: 26, layout: 1, tone: 1, photo: "assets/landscapes/dv-b02.jpg?v=41",
    en: "You're not your job. You're not how much money you have in the bank.",
    zh: "你不是你的工作，也不是你银行里的余额。", source: "《搏击俱乐部》　Fight Club · 1999" },
  { day: 27, layout: 2, tone: 1, photo: "assets/landscapes/dv-b03.jpg?v=41",
    en: "No matter what anybody tells you, words and ideas can change the world.",
    zh: "不管别人怎么说，文字和思想能改变世界。", source: "《死亡诗社》　Dead Poets Society · 1989" },
  { day: 28, layout: 3, tone: 1, photo: "assets/landscapes/dv-b04.jpg?v=41",
    en: "Carpe diem. Seize the day, boys.",
    zh: "抓住今天，孩子们。", source: "《死亡诗社》　Dead Poets Society · 1989" },
  { day: 29, layout: 4, tone: 2, photo: "assets/landscapes/dv-b05.jpg?v=41",
    en: "As far back as I can remember, I always wanted to be a gangster.",
    zh: "从我记事起，我就想当个匪徒。", source: "《好家伙》　Goodfellas · 1990" },
  { day: 30, layout: 1, tone: 1, photo: "assets/landscapes/dv-b06.jpg?v=41",
    en: "Be first. Be smarter. Or cheat.",
    zh: "要么第一，要么更聪明，要么作弊。", source: "《商海通牒》　Margin Call · 2011" }
];


  const DV_W = 1080, DV_H = 1620, DV_SCALE = 2;
  const DV_SERIF = '"Baskerville", "Times New Roman", Georgia, serif';
  const DV_SANS = '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", sans-serif';

  function dvWidth(g, text, spacing) {
    let w = 0;
    const chars = Array.from(String(text));
    for (const c of chars) w += g.measureText(c).width;
    return w + spacing * Math.max(0, chars.length - 1);
  }
  // 逐字绘制，自己做字距（iOS 上 canvas letterSpacing 不可靠）
  function dvText(g, text, x, y, font, color, spacing, align, baseline) {
    g.font = font;
    const s = String(text);
    const w = spacing ? dvWidth(g, s, spacing) : g.measureText(s).width;
    let cx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    g.fillStyle = color;
    g.textBaseline = baseline || 'top';
    if (!spacing) { g.fillText(s, cx, y); return w; }
    for (const c of Array.from(s)) {
      g.fillText(c, cx, y);
      cx += g.measureText(c).width + spacing;
    }
    return w;
  }
  function dvWrapWords(g, text, maxW, font, spacing) {
    g.font = font;
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const wd of words) {
      const t = cur ? cur + ' ' + wd : wd;
      if (!cur || dvWidth(g, t, spacing) <= maxW) cur = t;
      else { lines.push(cur); cur = wd; }
    }
    if (cur) lines.push(cur);
    return lines;
  }
  function dvWrapChars(g, text, maxW, font, spacing) {
    g.font = font;
    const lines = [];
    let cur = '';
    for (const c of Array.from(String(text))) {
      const t = cur + c;
      if (!cur || dvWidth(g, t, spacing) <= maxW) cur = t;
      else { lines.push(cur); cur = c; }
    }
    if (cur) lines.push(cur);
    return lines;
  }
  function dvCover(g, img, W, H, fx, fy) {
    const sw = img.width, sh = img.height;
    if (!sw || !sh) throw new Error('photo');
    const s = Math.max(W / sw, H / sh);
    const nw = sw * s, nh = sh * s;
    g.drawImage(img, -(nw - W) * fx, -(nh - H) * fy, nw, nh);
  }
  function dvTone(g) {
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = 'rgba(10,26,34,0.34)';
    g.fillRect(0, 0, DV_W, DV_H);
    g.globalCompositeOperation = 'source-over';
  }
  function dvTone2(g) {
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = 'rgba(46,28,10,0.40)';
    g.fillRect(0, 0, DV_W, DV_H);
    g.globalCompositeOperation = 'source-over';
  }
  function dvVeil(g, kind) {
    let grd;
    if (kind === 1) {
      grd = g.createLinearGradient(0, 0, 0, DV_H);
      grd.addColorStop(0, 'rgba(8,10,11,0.55)');
      grd.addColorStop(0.26, 'rgba(8,10,11,0)');
      grd.addColorStop(0.38, 'rgba(8,10,11,0)');
      grd.addColorStop(0.64, 'rgba(8,10,11,0.80)');
      grd.addColorStop(1, 'rgba(8,10,11,0.97)');
    } else if (kind === 2) {
      grd = g.createLinearGradient(0, 0, 0, DV_H);
      grd.addColorStop(0, 'rgba(8,10,11,0.90)');
      grd.addColorStop(0.22, 'rgba(8,10,11,0.35)');
      grd.addColorStop(0.45, 'rgba(8,10,11,0)');
      grd.addColorStop(1, 'rgba(8,10,11,0.55)');
    } else {
      grd = g.createRadialGradient(DV_W / 2, DV_H * 0.52, 0, DV_W / 2, DV_H * 0.52, 1010);
      grd.addColorStop(0, 'rgba(8,10,11,0.64)');
      grd.addColorStop(0.46, 'rgba(8,10,11,0.60)');
      grd.addColorStop(0.70, 'rgba(8,10,11,0.42)');
      grd.addColorStop(1, 'rgba(8,10,11,0.56)');
    }
    g.fillStyle = grd;
    g.fillRect(0, 0, DV_W, DV_H);
  }
  function dvStats(g, stats, y, align) {
    const cells = [
      { k: '学习第', v: stats.total, u: '天' },
      { k: '今日新学', v: stats.studied, u: '个' },
      { k: '今日复习', v: stats.reviewed, u: '个' }
    ];
    const FK = '19px ' + DV_SANS, FV = '600 40px ' + DV_SERIF, FU = '20px ' + DV_SERIF;
    const gap = 34;
    let totalW = 0;
    const parts = cells.map(c => {
      g.font = FK;
      const kw = dvWidth(g, c.k, 1.5);
      g.font = FV;
      const vw = dvWidth(g, String(c.v), 0) + 5 + (function () { g.font = FU; return dvWidth(g, c.u, 0); })();
      const w = Math.max(kw, vw);
      totalW += w;
      return { c, kw, w };
    });
    totalW += gap * 4 + 2;
    let x = align === 'right' ? 1000 - totalW : align === 'center' ? DV_W / 2 - totalW / 2 : 80;

    g.strokeStyle = 'rgba(255,255,255,0.20)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(80, y + 0.5);
    g.lineTo(1000, y + 0.5);
    g.stroke();

    const top = y + 22;
    parts.forEach((p, i) => {
      dvText(g, p.c.k, x, top, FK, 'rgba(255,255,255,0.52)', 1.5, 'left');
      const vy = top + 29;
      g.font = FV;
      const vw = dvWidth(g, String(p.c.v), 0);
      dvText(g, String(p.c.v), x, vy, FV, '#fff', 0, 'left');
      dvText(g, p.c.u, x + vw + 5, vy + 22, FU, 'rgba(255,255,255,0.72)', 0, 'left');
      x += p.w;
      if (i < parts.length - 1) {
        x += gap;
        g.fillStyle = 'rgba(255,255,255,0.22)';
        g.fillRect(Math.round(x), vy + 47 - 8 - 36, 1, 36);
        x += 1 + gap;
      }
    });
    return 22 + 23 + 6 + 47;
  }
  async function dvRenderQuoteCard(dayKey) {
    const total = Math.max(1, (S && S.studyDays ? S.studyDays.length : 1));
    const n = ((total - 1) % SHARE_CARDS.length + SHARE_CARDS.length) % SHARE_CARDS.length;
    const card = SHARE_CARDS[n];
    if (!card) throw new Error('card');
    const photo = await loadShareBitmap(card.photo);
    const counts = finishedToday(dayKey);

    const canvas = document.createElement('canvas');
    canvas.width = DV_W * DV_SCALE;
    canvas.height = DV_H * DV_SCALE;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('no ctx');
    g.scale(DV_SCALE, DV_SCALE);
    g.textBaseline = 'top';
    g.imageSmoothingQuality = 'high';

    // 底图 + 色调 + 蒙版
    dvCover(g, photo.bitmap || photo, DV_W, DV_H, 0.5, 0.4);
    if (card.tone === 2) dvTone2(g); else dvTone(g);
    dvVeil(g, { 1: 1, 2: 1, 3: 2, 4: 3 }[card.layout] || 1);

    // 顶栏
    dvText(g, 'DAY ' + String(card.day).padStart(3, '0'), 80, 64,
      '600 22px ' + DV_SANS, 'rgba(255,255,255,0.62)', 4, 'left');
    dvText(g, '每日一句', 1000, 64,
      '22px ' + DV_SANS, 'rgba(255,255,255,0.62)', 3, 'right');
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.fillRect(80, 104, 64, 2);

    // 量文字
    const L = card.layout;
    const qf = (card.en.length >= 90 ? 38 : 46);
    const FQ = 'italic ' + qf + 'px ' + DV_SERIF;
    const qLh = L === 2 ? 1.40 : (L === 4 ? 1.44 : 1.42);
    const enLines = dvWrapWords(g, card.en, 920, FQ, 0.2);
    const enH = enLines.length * qf * qLh;
    const FZ = '27px ' + DV_SANS;
    const zhLines = dvWrapChars(g, card.zh, 920, FZ, 0);
    const zhH = zhLines.length * 27 * 1.62;
    const FS = '24px ' + DV_SANS;
    const srcH = 30;
    const statsH = 22 + 23 + 6 + 47;
    const blockH = enH + 26 + zhH + 22 + srcH + 30 + statsH;

    let y0;
    if (L === 1 || L === 2) y0 = (DV_H - 200) - blockH;
    else if (L === 3) y0 = 186;
    else y0 = DV_H * 0.5 - blockH * 0.46;
    y0 = Math.max(150, y0);

    const txtX = L === 1 || L === 3 ? 80 : (L === 2 ? 1000 : 540);
    const align = L === 1 || L === 3 ? 'left' : (L === 2 ? 'right' : 'center');

    // 引号标记
    g.font = '74px ' + DV_SERIF;
    if (L === 4) dvText(g, '“', 540, y0 - 52, '74px ' + DV_SERIF, 'rgba(255,255,255,0.22)', 0, 'center');
    else if (L === 2) dvText(g, '“', 1000, y0 - 46, '74px ' + DV_SERIF, 'rgba(255,255,255,0.22)', 0, 'right');
    else dvText(g, '“', 74, y0 - 46, '74px ' + DV_SERIF, 'rgba(255,255,255,0.22)', 0, 'left');

    // 原句
    g.shadowColor = 'rgba(0,0,0,0.55)';
    g.shadowBlur = 18;
    g.shadowOffsetY = 2;
    let y = y0;
    enLines.forEach(line => {
      dvText(g, line, txtX, y, FQ, '#ffffff', 0.2, align);
      y += qf * qLh;
    });
    g.shadowColor = 'transparent';
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;

    // 中文
    y = y0 + enH + 26;
    zhLines.forEach(line => {
      dvText(g, line, txtX, y, FZ, 'rgba(255,255,255,0.90)', 0, align);
      y += 27 * 1.62;
    });

    // 出处
    y = y0 + enH + 26 + zhH + 22;
    dvText(g, '—— ' + card.source, txtX, y, FS, 'rgba(255,255,255,0.62)', 0.5, align);

    // 数据条（含 学习第 N 天）
    const stats = { total: total, studied: counts.studied, reviewed: counts.reviewed };
    dvStats(g, stats, y + 30, align === 'right' ? 'right' : (align === 'center' ? 'center' : 'left'));

    // 页脚
    dvText(g, 'Dog Verb　每日一句', 1000, DV_H - 40 - 24, '20px ' + DV_SANS, 'rgba(255,255,255,0.50)', 1, 'right');

    await paintSettled();
    return {
      blob: await canvasBlob(canvas),
      quote: { en: card.en, zh: card.zh, source: card.source },
      dayKey,
      day: card.day,
      studied: counts.studied,
      reviewed: counts.reviewed
    };
  }
  async function renderQuoteCard(dayKey) { return dvRenderQuoteCard(dayKey); }
  function closeShareSheet() { const el = document.getElementById('sharesheet'); if (el) el.remove(); }
  function showShareSheet(dataUrl, filename) {
    closeShareSheet();
    const el = document.createElement('div');
    el.className = 'sharesheet'; el.id = 'sharesheet';
    el.innerHTML = `<div class="sharepanel" role="dialog" aria-label="转发每日金句"><img class="sharepreview" alt="每日金句卡片，长按可保存"><p class="hint">长按图片保存到相册，再转发到微信</p><div class="row"><button type="button" class="primary" id="sharesave">保存图片</button><button type="button" class="ghost" id="shareclose">关闭</button></div></div>`;
    el.querySelector('img').src = dataUrl;
    el.addEventListener('click', e => { if (e.target === el) closeShareSheet(); });
    el.querySelector('#shareclose').onclick = closeShareSheet;
    el.querySelector('#sharesave').onclick = () => { const a = document.createElement('a'); a.href = dataUrl; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); };
    document.body.appendChild(el);
  }
  function blobDataUrl(blob) {
    return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
  }
  // 仅触摸粗指针设备走系统分享；桌面一律页内预览+保存图片。
  function nativeShareAvailable(payload) {
    try {
      if (!navigator.share || typeof navigator.canShare !== 'function') return false;
      if (!navigator.canShare(payload)) return false;
    } catch (e) { return false; }
    try {
      if (!window.matchMedia || !window.matchMedia('(pointer: coarse)').matches) return false;
    } catch (e) { return false; }
    return true;
  }
  window.__nativeShareAvailable = nativeShareAvailable;
  let sharing = false;
  async function shareQuote() {
    if (sharing) return;
    sharing = true;
    const btn = $app.querySelector('.sharecal');
    if (btn) btn.disabled = true;
    try {
      const dayKey = today();
      const { blob, quote } = await renderQuoteCard(dayKey);
      const filename = 'dog-verb-' + dayKey + '.png';
      const file = new File([blob], filename, { type: 'image/png' });
      const payload = { files: [file], title: 'Dog Verb · 每日金句', text: quote.zh + ' ' + quote.source };
      if (nativeShareAvailable(payload)) {
        try {
          await Promise.race([
            navigator.share(payload),
            new Promise((_, reject) => setTimeout(() => reject(new Error('share-timeout')), 8000))
          ]);
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;
          // timeout / other failure → fall through to in-page sheet
        }
      }
      showShareSheet(await blobDataUrl(blob), filename);
    } catch (e) { alert('生成金句卡片失败，请重试'); }
    finally { sharing = false; if (btn && btn.isConnected) btn.disabled = false; }
  }
  function bindShare() {
    const b = $app.querySelector('.sharecal');
    if (b) b.onclick = () => { shareQuote(); };
    QUOTE_LAYOUT.forEach(layout => { loadShareBitmap(layout.photo); });
    loadShareBitmap(SHARE_LOGO); ensureQuoteFonts();
  }
  window.__renderQuoteCard = dayKey => renderQuoteCard(dayKey || today());

  function lookupBar(value) {
  return `<form class="lookup-bar" id="lookup-bar" role="search"><label class="lookup-field"><span class="lookup-ico" aria-hidden="true">🔍</span><input id="lookup-q" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="搜索英文单词或中文" value="${esc(value || '')}" aria-label="搜索英文单词或中文" aria-autocomplete="list" aria-controls="lookup-suggest"></label><ul class="lookup-suggest" id="lookup-suggest" role="listbox" hidden></ul></form>`;
  }
  function openLookup(raw) {
  const text = String(raw || '').trim();
  if (!text) return;
  if (hasCJK(text)) { go('lookup', text); return;}
  const DL = window.DictLookup;
  const word = DL? DL.normWord(text): text.toLowerCase();
  if (word) go('lookup', word);
  }
  function bindLookup() {
  const DL = window.DictLookup;
  const form = $app.querySelector('#lookup-bar');
  const input = $app.querySelector('#lookup-q');
  const list = $app.querySelector('#lookup-suggest');
  if (!form ||!input ||!list) return;
  let timer = 0, seq = 0;
  const paint = async () => {
  const my = ++seq;
  let items = [];
  try {
  const q = input.value.trim();
  if (hasCJK(q)) {
  items = searchZhInLists(q, memoryLists(), 8);
  } else if (DL && DL.normWord(q).length >= 2) {
  const letter = DL.shardKey(q);
  let rows = null;
  if (letter && dictShards[letter]) rows = dictShards[letter];
  else if (letter) {
  const loaded = await loadDictShard(letter);
  if (my!== seq ||!input.isConnected) return;
  rows = loaded && loaded.rows;
  }
  items = DL.suggest(q, memoryLists(), rows, 8);
  }
  } catch (e) { items = [];}
  if (my!== seq ||!input.isConnected) return;
  if (!items.length) { list.hidden = true; list.innerHTML = ''; return;}
  list.hidden = false;
  list.innerHTML = items.map(it => `<li role="option"><button type="button" data-w="${esc(it.word)}"><b>${esc(it.word)}</b><span class="zh">${esc(it.meaning)}</span></button></li>`).join('');
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { timer = 0; paint().catch(() => {});}, 80);});
  list.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('button[data-w]');
  if (b) openLookup(b.getAttribute('data-w'));
  });
  form.addEventListener('submit', e => {
  if (e && e.preventDefault) e.preventDefault();
  if (input.value.trim()) openLookup(input.value);
  });
  }
  function detailHtml(w) {
    try { return detail(w); }
    catch (e) {
      return `<div class="detail"><div class="dhead"><b>${esc(w.word)}</b> <span class="ipa">${esc(w.ipa || '')}</span> ${sayBtn(w.word)}</div><div class="dmean"><span class="tag">${esc(w.pos || '')}</span> ${esc(w.meaning || '')}</div></div>`;
    }
  }
  /* 英文例句里高亮目标词（含常见变形）。入参是已 esc 过的句子。 */
  function highlightTarget(html, word) {
  const base = String(word || '').toLowerCase();
  if (!base) return html;
  const forms = [base, base + 's', base + 'es', base + 'ed', base + 'd', base + 'ing'];
  if (base.endsWith('e')) forms.push(base.slice(0, -1) + 'ing');
  if (base.endsWith('y')) forms.push(base.slice(0, -1) + 'ies', base.slice(0, -1) + 'ied');
  forms.sort((a, b) => b.length - a.length);
  const re = new RegExp('\\b(' + forms.join('|') + ')\\b', 'gi');
  return html.replace(re, '<mark class="ex-target">$1</mark>');
  }

  /* 与上一版的区别：简明释义里核心义项标红；例句传 opts
  （高亮目标词 + 只显示真译文）。 */
  function detailLookup(w, kind) {
  let gloss = meaningBlock(w, false);
  const core = (typeof C!== 'undefined' && C.coreOf)? C.coreOf(w.word): null;
  const key = core && (core.senses || []).find(s => s.key);
  if (key && key.gloss && gloss.indexOf(key.gloss)!== -1) {
  const g = key.gloss.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  gloss = gloss.replace(new RegExp(g), '<b class="key-gloss">' + esc(key.gloss) + '</b>');
  }
  return `<div class="detail lookup-detail">` +
  `<div class="dhead lookup-head">` +
  `<span class="lookup-word"><b>${esc(w.word)}</b> ${sayBtn(w.word)}</span>` +
  `<span class="lookup-head-actions"><button type="button" class="primary sm" id="lookup-add">加入生词本</button></span>` +
  (w.ipa? `<span class="ipa lookup-ipa">${esc(w.ipa)}</span>`: '') +
  `</div>` +
  gloss +
  coreBlock(w) +
  exampleBlocks(w, true, { highlight: true, realZhOnly: true}) +
  etymologyBlock(w.word) +
  (kind === 'dict'? '<p class="hint">来源：ECDICT（MIT）</p>': '') +
  `</div>`;
  }
  function zhHitRow(w) {
  return `<button type="button" class="zh-hit" data-w="${esc(w.word)}"><b>${esc(w.word)}</b>${w.ipa? `<span class="ipa">${esc(w.ipa)}</span>`: ''}<span class="zh">${esc(w.meaning)}</span></button>`;
  }
  function extLinks(word) {
  const DL = window.DictLookup;
  const norm = DL? DL.normWord(word): String(word || '');
  const slug = encodeURIComponent(norm.replace(/ /g, '-'));
  const wiki = encodeURIComponent(norm.replace(/ /g, '_'));
  const ox = 'https://www.oxfordlearnersdictionaries.com/definition/english/' + slug;
  const co = 'https://www.collinsdictionary.com/dictionary/english/' + slug;
  return `<p class="ext-links">外部词典：<a href="${ox}" target="_blank" rel="noopener noreferrer">牛津</a> · <a href="${co}" target="_blank" rel="noopener noreferrer">柯林斯</a> · <a href="https://en.wiktionary.org/wiki/${wiki}" target="_blank" rel="noopener noreferrer">维基词典</a> · <a href="https://en.wikipedia.org/wiki/${wiki}" target="_blank" rel="noopener noreferrer">维基百科</a></p>`;
  }
  /* ================= 外部搜索 ================= */

  function hasCJK(s) { return /[\u3400-\u9fff\uf900-\ufaff]/.test(String(s || ''));}

  function fetchJsonTimeout(url, ms) {
  const ctrl = typeof AbortController!== 'undefined'? new AbortController(): null;
  const timer = ctrl? setTimeout(() => ctrl.abort(), ms || 8000): null;
  return fetch(url, ctrl? { signal: ctrl.signal}: undefined)
  .then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json();})
  .finally(() => { if (timer) clearTimeout(timer);});
  }

  function extCard(title, inner, src) {
  return `<div class="card ext-card"><div class="ext-title">${esc(title)}</div>${inner}${src? `<p class="hint ext-src">${esc(src)}</p>`: ''}</div>`;
  }

  /* Free Dictionary API：英文释义 + 音标 + 例句 */
  async function freeDictSection(word) {
  const data = await fetchJsonTimeout('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(word));
  const entry = Array.isArray(data) && data[0];
  if (!entry ||!Array.isArray(entry.meanings)) return '';
  const phon = entry.phonetic || (entry.phonetics || []).map(p => p && p.text).filter(Boolean)[0] || '';
  let rows = '';
  for (const m of entry.meanings.slice(0, 4)) {
  const defs = (m.definitions || []).slice(0, 2);
  if (!defs.length) continue;
  rows += `<div class="ext-mean"><span class="tag">${esc(m.partOfSpeech || '')}</span>` +
  defs.map(d => `<p class="ext-def">${esc(d.definition || '')}${d.example? `<span class="ext-ex">“${esc(d.example)}”</span>`: ''}</p>`).join('') + '</div>';
  }
  if (!rows) return '';
  return extCard('英文释义' + (phon? ' ' + phon: ''), rows, '来源：Free Dictionary API（Wiktionary 数据）');
  }

  /* 维基百科摘要（中/英） */
  async function wikiSummarySection(lang, title) {
  const data = await fetchJsonTimeout('https://' + lang + '.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title));
  if (!data || data.type === 'disambiguation' ||!data.extract) return '';
  const limit = lang === 'zh'? 220: 320;
  const text = data.extract.length > limit? data.extract.slice(0, limit) + '…': data.extract;
  const page = data.content_urls && data.content_urls.desktop && data.content_urls.desktop.page;
  const link = page? `<p class="ext-more"><a href="${esc(page)}" target="_blank" rel="noopener noreferrer">在维基百科看全文 →</a></p>`: '';
  const inner = `<p class="ext-def">${esc(text)}</p>${link}`;
  if (lang === 'en') return extCard('维基百科 · ' + (data.title || title) + '（英文）', inner, '');
  return extCard('维基百科 · ' + (data.title || title), inner, '');
  }

  /* 英文维基词典的中文释义（复用已有的 fetchDict / C.parseWiktionaryEntry）。
  只在本地未命中时用——本地有释义时再显示一遍是重复。 */
  async function wiktionaryEnSection(word) {
  const parsed = await fetchDict(word);
  if (!parsed ||!parsed.meaning) return '';
  const ipa = parsed.ipa? ` <span class="ipa">${esc(parsed.ipa)}</span>`: '';
  return extCard('维基词典 · 中文释义', `<p class="ext-def"><b>${esc(parsed.word || word)}</b>${ipa} ${esc(parsed.meaning)}</p>`, '来源：英文维基词典');
  }

  /* 中文维基词典条目（纯文本 extract，去掉 == 标题 == 行） */
  async function wiktionaryZhSection(q) {
  const url = 'https://zh.wiktionary.org/w/api.php?action=query&prop=extracts&explaintext=1&format=json&origin=*&redirects=1&titles=' + encodeURIComponent(q);
  const data = await fetchJsonTimeout(url);
  const pages = data && data.query && data.query.pages;
  if (!pages) return '';
  const page = Object.values(pages)[0];
  if (!page || page.missing!== undefined ||!page.extract) return '';
  const clean = page.extract.split('\n').map(s => s.trim()).filter(s => s &&!/^=+$/.test(s) &&!/^==.*==$/.test(s)).join('\n');
  if (!clean) return '';
  const text = clean.length > 600? clean.slice(0, 600) + '…': clean;
  const link = `<p class="ext-more"><a href="https://zh.wiktionary.org/wiki/${encodeURIComponent(q)}" target="_blank" rel="noopener noreferrer">在维基词典看全文 →</a></p>`;
  return extCard('维基词典 · ' + q, `<p class="ext-def ext-pre">${esc(text)}</p>${link}`, '');
  }

  /* 中文深链：柯林斯汉英 / 维基词典 / 维基百科。
  注意：柯林斯对爬虫返回 403，链接要在真浏览器里验收；若路径不对，改用柯林斯站内搜索 URL。 */
  function extLinksZh(q) {
  const slug = encodeURIComponent(q);
  return `<p class="ext-links">外部词典：<a href="https://www.collinsdictionary.com/dictionary/chinese-english/${slug}" target="_blank" rel="noopener noreferrer">柯林斯汉英</a> · <a href="https://zh.wiktionary.org/wiki/${slug}" target="_blank" rel="noopener noreferrer">维基词典</a> · <a href="https://zh.wikipedia.org/wiki/${slug}" target="_blank" rel="noopener noreferrer">维基百科</a></p>`;
  }

  /* 中文搜词书：释义里含查询词的英文词，释义越短越靠前 */
  function searchZhInLists(q, lists, cap) {
  const seen = new Set(), hits = [];
  for (const list of lists || []) {
  for (const w of list || []) {
  if (!w ||!w.word || seen.has(w.word)) continue;
  if (w.meaning && String(w.meaning).indexOf(q)!== -1) { seen.add(w.word); hits.push(w);}
  }
  }
  hits.sort((a, b) => String(a.meaning).length - String(b.meaning).length);
  return hits.slice(0, cap || 20);
  }


  /* 外部结果区：各来源独立加载、独立失败，好了就逐个出现 */
  function paintExtSections(seq, jobs) {
  const box = $app.querySelector('#lookup-ext');
  if (!box) return;
  if (isOffline()) {
  box.innerHTML = '<div class="card ext-card"><p class="hint">现在离线，外部词典和百科查不了；联网后再搜一次。</p></div>';
  return;
  }
  box.innerHTML = '<div class="card ext-card"><p class="hint">正在查外部词典和百科…</p></div>';
  const slots = jobs.map(() => '');
  let pending = jobs.length;
  const render = () => {
  if (seq!== lookupSeq) return;
  const b = $app.querySelector('#lookup-ext');
  if (!b) return;
  const html = slots.filter(Boolean).join('');
  b.innerHTML = html || (pending? '<div class="card ext-card"><p class="hint">正在查外部词典和百科…</p></div>': '');
  };
  jobs.forEach((job, i) => {
  Promise.resolve().then(job)
  .then(html => { slots[i] = html || '';})
  .catch(() => { slots[i] = '';})
  .finally(() => { pending--; render();});
  });
  }

  function loadExternalEn(word, seq, withWiktionary) {
  const jobs = [];
  if (withWiktionary) jobs.push(() => wiktionaryEnSection(word));
  jobs.push(() => freeDictSection(word));
  jobs.push(() => wikiSummarySection('en', word));
  paintExtSections(seq, jobs);
  }

  function loadExternalZh(q, seq) {
  paintExtSections(seq, [
  () => wiktionaryZhSection(q),
  () => wikiSummarySection('zh', q),
  ]);
  }

  function lookupMain() {
  return $app.querySelector('#lookup-main') || $app.querySelector('#lookup-body');
  }

  /* 中文查询：词书内含该中文释义的词 + 外部中文词典/百科 */
  async function fillLookupZh(q, seq) {
  let hits = searchZhInLists(q, memoryLists(), 20);
  const paint = () => {
  if (seq!== lookupSeq) return;
  const m = lookupMain();
  if (!m) return;
  m.innerHTML = `<div class="card ext-card"><div class="ext-title">「${esc(q)}」的英文对应词</div>` +
  (hits.length
  ? `<div class="zh-hits">${hits.map(zhHitRow).join('')}</div>`
  : `<p class="hint">你的词书里没有释义含「${esc(q)}」的词，外部结果在下面。</p>`) +
  `${extLinksZh(q)}</div>`;
  m.querySelectorAll('.zh-hit').forEach(b => { b.onclick = () => openLookup(b.getAttribute('data-w'));});
  };
  paint();
  loadExternalZh(q, seq);
  try {
  const more = await otherBookLists();
  if (seq!== lookupSeq ||!more ||!more.length) return;
  const again = searchZhInLists(q, memoryLists().concat(more), 20);
  if (again.length > hits.length) { hits = again; paint();}
  } catch (e) { /* 其他词书打不开不挡住中文搜索 */}
  }
  function renderHit(entry, kind) {
  const body = lookupMain();
  if (!body ||!entry) return;
  let inner;
  try { inner = detailLookup(entry, kind);}
  catch (e) { inner = detailHtml(entry);}
  body.innerHTML = `<div class="card lookup-card">${inner}${extLinks(entry.word)}</div>`;
  const add = body.querySelector('#lookup-add');
  if (add) add.onclick = () => {
  let status = '';
  try { status = commitAdd(entry) || '';} catch (e) { status = '';}
  if (status === 'added' || status === 'queued') add.textContent = '已加入生词本';
  else if (status === 'learned') add.textContent = '已经学过了';
  };
  }
  function renderMiss(word, result) {
  const body = lookupMain();
  if (!body) return;
  const DL = window.DictLookup;
  const hint = result && result.hint;
  const note = DL? DL.offlineNote(result): '';
  body.innerHTML = `<div class="card lookup-empty" id="lookup-miss"><h2>词书里没有这个词</h2><p>「${esc(word)}」不在你的词书和离线词库里，外部词典和百科的结果在下面。</p>${hint? `<button type="button" class="primary" id="lookup-hint">你是不是要找 ${esc(hint)}？</button>`: ''}${note? `<p class="hint" id="lookup-offline">${esc(note)}</p>`: ''}${extLinks(word)}</div>`;
  const hb = body.querySelector('#lookup-hint');
  if (hb) hb.onclick = () => openLookup(hint);
  }
  async function fillLookup(raw, seq) {
  const DL = window.DictLookup;
  const query = String(raw || '').trim();
  if (!query) {
  const body = lookupMain();
  if (body) body.innerHTML = '<div class="card"><p class="hint">输入英文单词或中文，词书里没有的也能查。</p></div>';
  return;
  }
  if (hasCJK(query)) return fillLookupZh(query, seq);
  const word = DL? DL.normWord(query): query.toLowerCase();
  loadExternalEn(word, seq, false);
  if (!DL) {
  const body = lookupMain();
  if (body) body.innerHTML = '<div class="card"><p class="hint">本地词库没加载出来，外部词典和百科的结果在下面。</p></div>';
  loadExternalEn(word, seq, true);
  return;
  }
  let best = null;
  try { best = DL.bestBookHit(word, memoryLists());} catch (e) { best = null;}
  if (best && seq === lookupSeq) renderHit(best, 'book');
  else if (seq === lookupSeq) {
  const body = lookupMain();
  if (body) body.innerHTML = '<div class="card"><p class="hint">正在查找…</p></div>';
  }
  try {
  if (!(best && DL.richness(best) >= 7)) {
  const more = await otherBookLists();
  if (seq!== lookupSeq) return;
  if (more && more.length) {
  const again = DL.bestBookHit(word, memoryLists().concat(more));
  if (again && (!best || DL.richness(again) > DL.richness(best))) {
  const add = $app.querySelector('#lookup-add');
  if (!add || add.textContent === '加入生词本') { best = again; renderHit(best, 'book');}
  }
  }
  }
  } catch (e) {}
  if (best || seq!== lookupSeq) return;
  const letter = DL.shardKey(word);
  let found = null;
  try {
  if (!letter) found = DL.lookup(word, memoryLists(), []);
  else {
  const loaded = await loadDictShard(letter);
  if (seq!== lookupSeq) return;
  found = DL.lookup(word, memoryLists(), loaded && loaded.rows);
  if (found &&!found.entry && loaded && loaded.missing) found.shardMissing = true;
  }
  } catch (e) { found = { kind: 'miss', entry: null, hint: null, shardMissing: true};}
  if (seq!== lookupSeq) return;
  if (found && found.entry) renderHit(found.entry, found.kind === 'book'? 'book': 'dict');
  else {
  renderMiss(word, found || { entry: null, shardMissing: true, hint: null});
  /* 本地没有中文释义，补上维基词典中文释义（其余外部区重跑走 HTTP 缓存） */
  loadExternalEn(word, seq, true);
  }
  }

  views.home = function () {
    const d = dayStat(), total = W().length, m = masteredCount(), due = dueList().length;
    const st = C.streak(S.studyDays, today()), left = newLeftToday();
    const goal = S.settings.dailyNew + d.review + due, done = Math.min(d.new, S.settings.dailyNew) + d.review;
    const pct = goal ? done / goal : 1, finished = !due && !left;
    const denom = d.answers || d.review; const acc = denom ? Math.round(d.correct / denom * 100) + '%' : '-';
    const fi = foxInfo();
    const cta = finished ? `<button class="cta done" onclick="__go('practice')">🎉 今日目标已完成 · 再练一会</button>`
      : `<button class="cta" id="start" onclick="__go('${due ? 'review' : 'learn'}')">开始今天的学习<small>${due ? `先复习 ${due} 个` : `学 ${left} 个新词`}</small></button>`;
    $app.innerHTML = `
    ${lookupBar('')}
    <div class="topline"><div><div class="hello">${hello()} 👋</div><div class="muted">${esc(BOOK.name)} · ${total} 词</div></div><div class="streak ${st ? 'on' : ''}" title="连续打卡"><span class="flame">🔥</span><b>${st}</b><small>天</small></div></div>
    <div class="grid2">
    <div class="card hero">
      <div class="herofox">${heroPet(S.fox.hunger)}<div class="bubble">${greeting()}</div></div>
      <div class="ringwrap">${ring(pct, 150)}<div class="ringtxt"><b>${Math.round(pct * 100)}<small>%</small></b><span>今日进度</span></div></div>
      <div class="ringlegend"><div><i class="dot n"></i>新词 <b>${d.new}/${S.settings.dailyNew}</b></div><div><i class="dot r"></i>复习 <b>${d.review}/${d.review + due}</b></div></div>
      ${cta}
      <button type="button" class="newword" id="newword" onclick="__go('capture')">生词<small>记下今天看到的词</small></button>
    </div>
    <div class="col">
    <div class="stats">
      <div class="stat"><span>今日新学</span><b>${d.new}/${S.settings.dailyNew}</b></div><div class="stat hot"><span>待复习</span><b>${due}</b></div>
      <div class="stat"><span>今日已复习</span><b>${d.review}</b></div><div class="stat"><span>今日正确率</span><b>${acc}</b></div>
      <div class="stat"><span>已学</span><b>${learned().length}</b></div><div class="stat"><span>已掌握</span><b>${m}</b></div>
      <div class="stat"><span>连续打卡</span><b>${st} 天</b></div><div class="stat"><span>累计打卡</span><b>${S.studyDays.length} 天</b></div>
    </div>
    <div class="card"><div class="ctitle">本周学习<span class="muted">新学 + 复习</span></div>${weekBars()}</div>
    <div class="card"><div class="ctitle">词书进度<span class="muted">已掌握 ${m}/${total}</span></div><div class="bar big"><i style="width:${(total ? m / total * 100 : 0).toFixed(1)}%"></i></div>
      <div class="quick"><button onclick="__go('review')">📖 复习 ${due}</button><button onclick="__go('learn')">✨ 新词 ${left}</button><button onclick="__go('preview')">🔭 预习</button><button onclick="__go('pet')">🦴 狗粮 ${S.fox.food}</button></div></div>
    </div></div>
    ${S.migratedFrom === 1 ? '<div class="note">已从 v1 自动迁移学习进度到 FSRS 记忆算法（原数据已备份）。</div>' : ''}
    ${calendarCard()}`;
    bindShare();
    bindHeroPet();
    bindLookup();
    const addWord = $app.querySelector('#newword');
    if (addWord) addWord.onclick = () => go('capture');
  };

  views.lookup = function (raw) {
  const word = String(raw || '').trim();
  $app.innerHTML = `<div class="lookup-page"><div class="lookup-top"><button type="button" class="ghost sm" id="lookup-back">返回</button></div>${lookupBar(word)}<div id="lookup-body"><div id="lookup-main"></div><div id="lookup-ext"></div></div></div>`;
  const back = $app.querySelector('#lookup-back');
  if (back) back.onclick = () => go('home');
  bindLookup();
  const seq = ++lookupSeq;
  fillLookup(word, seq).catch(() => { if (seq === lookupSeq) renderMiss(word, { entry: null, shardMissing: true, hint: null});});
  };

  views.capture = function () {
    let capTimer = 0, capSeq = 0, capHit = null, capAuto = '';
    $app.innerHTML = `<h2 class="ph">生词</h2><div class="card"><p class="muted">看到一个词，记在这台设备上，并排进今天的新词。词书里已有的词会自动填上释义。</p>
      <label class="field">英文单词<input id="nw" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="例如 household"></label>
      <label class="field">中文释义<input id="nm" type="text" autocomplete="off" placeholder="词书里有的话会自动填上"></label>
      <div class="hint" id="nwmeta"></div>
      <button type="button" class="primary block" id="nwadd">加入今日学习</button></div>`;
    const nw = $app.querySelector('#nw'), nm = $app.querySelector('#nm'), meta = $app.querySelector('#nwmeta');
    async function runLookup() {
      const seq = ++capSeq;
      const wordEl = nw, meanEl = nm;
      const norm = normalizeWordEntry({ word: wordEl.value });
      if (!norm) { capHit = null; capAuto = ''; meta.textContent = ''; return null; }
      const hit = await lookupShipped(norm.word);
      if (seq !== capSeq || !$app.querySelector('#nw') || $app.querySelector('#nw') !== wordEl) return null;
      if (hit) {
        capHit = hit;
        if (!meanEl.value || meanEl.value === capAuto) { meanEl.value = hit.meaning; capAuto = hit.meaning; }
        meta.textContent = [hit.ipa, hit.pos, '已从本机词书填入'].filter(Boolean).join(' ');
      } else {
        capHit = null;
        if (meanEl.value === capAuto) { meanEl.value = ''; capAuto = ''; }
        meta.textContent = '本机词书没有这个词，请自己写中文释义';
      }
      return hit;
    }
    nw.addEventListener('input', () => {
      if (capTimer) clearTimeout(capTimer);
      capTimer = setTimeout(() => { capTimer = 0; runLookup(); }, 180);
    });
    nw.addEventListener('blur', () => {
      if (capTimer) { clearTimeout(capTimer); capTimer = 0; }
      runLookup();
    });
    $app.querySelector('#nwadd').onclick = async () => {
      if (capTimer) { clearTimeout(capTimer); capTimer = 0; }
      await runLookup();
      const typed = nm.value.trim();
      const norm = normalizeWordEntry({ word: nw.value, meaning: typed });
      if (!norm) { toast('请输入英文单词'); return; }
      let entry = null;
      if (capHit && C.wordCandidates(norm.word).includes(capHit.word)) {
        entry = { word: capHit.word, ipa: capHit.ipa || '', pos: capHit.pos || '', meaning: capHit.meaning, examples: capHit.examples || [] };
        if (typed && typed !== capHit.meaning) entry.meaning = typed.slice(0, 120);
      } else if (norm.meaning) entry = norm;
      else { toast('本机词书没有这个词，请补上中文释义'); return; }
      if (commitAdd(entry) === 'added') {
        nw.value = ''; nm.value = ''; capHit = null; capAuto = '';
        meta.textContent = '已加入今日新词。学习时会先跟写，再看单词卡，然后默写一次。';
      }
    };
  };

  views.study = function () {
    const due = dueList().length, left = newLeftToday(), d = dayStat();
    $app.innerHTML = `<h2 class="ph">学习</h2><div class="tiles">
      <button class="tile t1" onclick="__go('learn')"><span class="ti">✨</span><b>学新词</b><small>今日 ${d.new}/${S.settings.dailyNew} · 剩 ${left}</small></button>
      <button class="tile t2" onclick="__go('review')"><span class="ti">📖</span><b>今日回顾</b><small>${due} 个到期 · FSRS 智能排程</small></button>
      <button class="tile t3" onclick="__go('preview')"><span class="ti">🔭</span><b>预习</b><small>提前看今明两天的新词</small></button>
      <button class="tile t4" onclick="__go('sentence')"><span class="ti">✍️</span><b>造句</b><small>用学过的词写句子</small></button></div>`;
  };

  // 每日学习单词卡：当前词若在内置「雅思专项」里，换一套底色并标「雅思常考」。
  // 成员只看 data/book-ielts.js 加载后的词条，不另存一份词表。
  let ieltsSet = null;
  const IELTS_BADGE = '<span class="ielts-badge">雅思常考</span>';
  function ensureIeltsSet(book) {
    if (!ieltsSet && book && book.words) ieltsSet = new Set(book.words.map(item => item.word));
    return ieltsSet;
  }
  function ieltsFrequent(word) {
    const key = String(word || '').toLowerCase();
    if (!ieltsSet) {
      const book = LOADED.ielts || ieltsBook;
      if (book) ensureIeltsSet(book);
      else return null;
    }
    return ieltsSet.has(key);
  }
  function hideIeltsLookup() { if (!BOOK || BOOK.id !== 'ielts') delete LOADED.ielts; }
  function watchIeltsCard(card, word) {
    const pendingBook = loadBook('ielts');
    hideIeltsLookup();
    pendingBook.then(book => {
      ensureIeltsSet(book);
      hideIeltsLookup();
      if (!card.isConnected || card.dataset.word !== word || !ieltsSet.has(word)) return;
      card.classList.add('ielts-freq');
      const qtype = card.querySelector('.qtype');
      if (qtype && !qtype.querySelector('.ielts-badge')) qtype.insertAdjacentHTML('beforeend', IELTS_BADGE);
    }).catch(() => {});
  }

  function learnRng() {
    const rng = window.__learnRng;
    return typeof rng === 'function' ? rng : Math.random;
  }
  // 首次打分仍写入 FSRS（今日新学、进入普通复习）。队列只决定本轮里的再出现，不改算法参数。
  function commitFreshWord(w, rating, known) {
    if (cards()[w.word]) return false;
    cards()[w.word] = known ? C.markKnown(null, now()) : C.learnCard(rating, now());
    const dNew = dayStat();
    dNew.seenN = dNew.seenN || {};
    if (!dNew.seenN[w.word]) { dNew.seenN[w.word] = 1; dNew.new++; }
    markStudied(); takeFood(0); awardStudyXp('new');
    if (SESS) { SESS.done++; if (known || rating > 1) SESS.correct++; }
    save();
    return true;
  }
  function answerLearn(w, action) {
    const front = SESS && SESS.lq && SESS.lq.queue[0];
    const intro = !!(front && front.kind === 'intro' && front.word === w.word);
    if (intro || !front) commitFreshWord(w, action.rating || 0, !!action.known);
    if (SESS && SESS.lq) {
      const out = LearnQueue.grade(SESS.lq, { rating: action.rating, known: !!action.known, correct: action.correct, now: now() }, learnRng());
      SESS.lq = out.round;
      if (out.event && out.event.type === 'graduate') commitFreshWord(w, out.event.rating || action.rating || C.Rating.Good, !!out.event.known);
    }
    return intro;
  }
  function renderLearnCard(w) {
    const n = dayStat().new;
    const frequent = ieltsFrequent(w.word);
    const freqCls = frequent ? ' ielts-freq' : '';
    const badge = frequent ? IELTS_BADGE : '';
    $app.innerHTML = progressBar(n, S.settings.dailyNew, `${n + 1}/${S.settings.dailyNew}`) + `<div class="card qcard enter${freqCls}" id="qc" data-word="${esc(w.word)}"><div class="qtype">学新词 <span class="new">NEW</span>${badge}</div>${wordHead(w)}
      <div id="reveal"><div class="blur">${esc(w.pos)} ••••••</div><button class="primary block" id="show">想一想，然后查看释义<kbd>空格</kbd></button></div></div>`;
    if (frequent === null) watchIeltsCard($app.querySelector('#qc'), w.word);
    // 学新词卡出现时本词尚无 FSRS 卡片，视为第一次见面：英音连播三遍。离开本卡会 stopSpeech 取消后续遍。
    auto(w.word, 3);
    $app.querySelector('#show').onclick = () => {
      flash($app.querySelector('#qc'), 'flip');
      $app.querySelector('#reveal').innerHTML = `${coreBlock(w)}${meaningBlock(w, true)}${etymologyBlock(w.word)}${exampleBlocks(w, true)}
      <div class="hint center">你对这个词的熟悉程度？</div>${gradeButtons(null)}
      <button class="ghost block" id="known">😎 太熟了，直接标为掌握</button>`;
      const add = (rating, known) => {
        const intro = answerLearn(w, known ? { known: true, rating: rating } : { rating: rating });
        if (intro) learnDict = { entry: w, kind: C.learnDictationKind(dayStat().new) };
        views.learn();
      };
      $app.querySelectorAll('[data-g]').forEach(b => b.onclick = () => add(+b.dataset.g, false));
      $app.querySelector('#known').onclick = () => add(0, true);
    };
  }
  function renderLearnFollow(w) {
    stopSpeech();
    const view0 = C.followView(w.word, 0, '');
    if (view0.done) { renderLearnCard(w); return; }
    const n = dayStat().new;
    let index = 0, composing = false, keyHandled = false;
    $app.innerHTML = progressBar(n, S.settings.dailyNew, `跟写 ${n + 1}/${S.settings.dailyNew}`) + `<div class="card qcard enter" id="qc" data-follow="${esc(w.word)}"><div class="qtype">跟写</div>${wordHead(w)}
      <div class="follow" id="follow" aria-label="${esc(w.word)}"></div>
      <div class="hint">看着单词，逐个字母打出来</div>
      <div class="follow-err" id="follow-err" role="status"></div>
      <div id="ans"><div id="ime-dock"><div class="typerow"><input type="text" id="inp" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="逐个字母跟着打"></div></div></div></div>`;
    const qc = $app.querySelector('#qc'), row = $app.querySelector('#follow'), err = $app.querySelector('#follow-err'), inp = $app.querySelector('#inp');
    function paint(wrongKey) {
      const view = C.followView(w.word, index, wrongKey);
      row.innerHTML = view.slots.map(s => `<i class="${s.cls}">${esc(s.ch)}</i>`).join('');
      if (wrongKey) {
        err.textContent = '这个字母不对：' + wrongKey;
        err.dataset.wrong = wrongKey;
        qc.classList.add('follow-bad');
      } else {
        err.textContent = '';
        delete err.dataset.wrong;
        qc.classList.remove('follow-bad');
      }
      if (!composing) {
        if (inp.value !== view.typed) inp.value = view.typed;
        try { if (document.activeElement === inp) inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) { }
      }
      return view;
    }
    function apply(text) {
      if (!inp.isConnected) return;
      const step = C.followPress(w.word, index, text);
      index = step.index;
      const view = paint(step.wrong);
      if (!view.done) return;
      releaseIme();
      renderLearnCard(w);
    }
    function markKey() {
      keyHandled = true;
      const clear = window.queueMicrotask || (fn => Promise.resolve().then(fn));
      clear(() => { keyHandled = false; });
    }
    inp.addEventListener('compositionstart', () => { composing = true; });
    inp.addEventListener('compositionend', e => {
      composing = false;
      const data = e.data || '';
      inp.value = C.followView(w.word, index, '').typed;
      if (data) apply(data);
    });
    inp.addEventListener('keydown', e => {
      if (e.isComposing || composing || e.key === 'Process') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter' || e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); return; }
      if (!e.key || e.key.length !== 1) return;
      e.preventDefault();
      markKey();
      apply(e.key);
    });
    inp.addEventListener('beforeinput', e => {
      if (composing || e.isComposing) return;
      if (keyHandled) { if (e.cancelable) e.preventDefault(); return; }
      if (e.inputType === 'insertText' || e.inputType === 'insertCompositionText' || e.inputType === 'insertFromPaste') {
        if (e.data) { if (e.cancelable) e.preventDefault(); apply(e.data); }
      } else if (e.inputType && e.inputType.indexOf('delete') === 0) {
        if (e.cancelable) e.preventDefault();
      }
    });
    inp.addEventListener('paste', e => {
      const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
      if (!text) return;
      e.preventDefault();
      markKey();
      apply(text);
    });
    paint('');
    try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); }
    scheduleIme();
  }
  function renderLearnDict(entry, kind) {
    const listen = kind === 'listen';
    const title = listen ? '听音默写单词' : '看意单词默写';
    const prompt = listen
      ? `<button type="button" class="bigsay" id="replay" aria-label="再听一遍">🔊</button><div class="hint">听英音，写出单词。点喇叭可以重听</div>`
      : `<div class="meaning-big">${esc(entry.meaning)}</div><div class="hint">${entry.pos ? esc(entry.pos) + ' · ' : ''}看中文，写出英文单词</div>`;
    const n = dayStat().new;
    $app.innerHTML = progressBar(n, S.settings.dailyNew, `默写 ${n}/${S.settings.dailyNew}`) + `<div class="card qcard enter" id="qc" data-dict="${listen ? 'listen' : 'gloss'}"><div class="qtype">${title}</div><div class="prompt">${prompt}</div><div id="ans"></div><div id="fb"></div></div>`;
    const ans = $app.querySelector('#ans'), fb = $app.querySelector('#fb'), qc = $app.querySelector('#qc');
    ans.innerHTML = `<div id="ime-dock"><div class="typerow"><input type="text" id="inp" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="输入英文单词"><button class="primary" id="sub">提交</button><button class="ghost" id="skip">不会</button></div></div>`;
    const replay = $app.querySelector('#replay');
    if (replay) replay.onclick = () => speak(entry.word);
    // 听音卡在窄屏不自动聚焦，避免键盘弹起来把刚开始的英音打断。宽屏没有软键盘，仍聚焦输入框。
    const deferFocus = listen && narrowScreen();
    stopSpeech();
    if (listen) queueSpeak(() => speak(entry.word), 120);
    const inp = ans.querySelector('#inp');
    if (!deferFocus) { try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); } }
    const go = (give) => {
      if (inp.disabled) return;
      inp.disabled = true;
      releaseIme();
      const ok = !give && C.dictationMatch(inp.value, entry.word);
      flash(qc, ok ? 'good' : 'bad');
      const reveal = ok ? '' : `<div class="answer">正确答案：<b>${esc(entry.word)}</b>${inp.value ? '，你的答案：<s>' + esc(inp.value) + '</s>' : ''}</div><div class="dmean"><span class="tag">${esc(entry.pos)}</span> ${esc(entry.meaning)}</div>`;
      fb.innerHTML = `<div class="verdict ${ok ? 'ok' : 'err'}"><b>${ok ? '✔ 正确' : '✘ 再接再厉'}</b></div>${reveal}<button class="primary block" id="nx">下一个 →</button>`;
      const nx = fb.querySelector('#nx');
      nx.onclick = () => { learnDict = null; views.learn(); };
      try { nx.focus({ preventScroll: true }); } catch (e) { nx.focus(); }
    };
    ans.querySelector('#sub').onclick = () => go(false);
    ans.querySelector('#skip').onclick = () => go(true);
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(false); } };
    scheduleIme();
  }
  function renderLearnRepeat(w) {
    stopSpeech();
    const n = dayStat().new;
    $app.innerHTML = progressBar(n, S.settings.dailyNew, `${n}/${S.settings.dailyNew}`) + `<div class="card qcard enter" id="qc" data-repeat="1" data-word="${esc(w.word)}"><div class="qtype">学新词 · 再认</div>${wordHead(w)}
      <div id="reveal"><div class="blur">${esc(w.pos)} ••••••</div><button class="primary block" id="show">想一想，然后查看释义<kbd>空格</kbd></button></div></div>`;
    $app.querySelector('#show').onclick = () => {
      flash($app.querySelector('#qc'), 'flip');
      $app.querySelector('#reveal').innerHTML = `${coreBlock(w)}${meaningBlock(w, true)}${etymologyBlock(w.word)}${exampleBlocks(w, true)}
      <div class="hint center">你对这个词的熟悉程度？</div>${gradeButtons(null)}`;
      $app.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { answerLearn(w, { rating: +b.dataset.g }); views.learn(); });
    };
  }
  function renderLearnConfirm(w) {
    stopSpeech();
    const n = dayStat().new;
    $app.innerHTML = progressBar(n, S.settings.dailyNew, `${n}/${S.settings.dailyNew}`) + `<div class="card qcard enter" id="qc" data-confirm="1" data-word="${esc(w.word)}"><div class="qtype">学新词 · 确认</div>
      <div class="meaning-big">${esc(w.meaning)}</div><div class="hint center">本轮最后确认一次。还记得这个词吗？</div>
      <div class="row center"><button class="primary" id="ok">记得</button><button class="ghost" id="miss">忘了</button></div></div>`;
    $app.querySelector('#ok').onclick = () => { answerLearn(w, { correct: true, rating: 3 }); views.learn(); };
    $app.querySelector('#miss').onclick = () => { answerLearn(w, { correct: false, rating: 1 }); views.learn(); };
  }
  function finishLearnSummary() {
    const just = SESS && SESS.kind === 'learn' && SESS.done > 0;
    $app.innerHTML = summary('今天的新词已完成', `今天的 ${S.settings.dailyNew} 个新词已完成 ✅ 记得按时回来复习哦`, `<div class="row center"><button class="primary" onclick="__go('review')">去复习（${dueList().length}）</button><button class="ghost" id="more">再加学 5 个</button></div>`);
    $app.querySelector('#more').onclick = () => { S.settings.dailyNew += 5; save(); views.learn(); };
    if (just) confetti();
    SESS = null;
  }
  views.learn = function () {
    if (learnDict && learnDict.entry) { renderLearnDict(learnDict.entry, learnDict.kind); return; }
    const left = newLeftToday(); const list = unlearned();
    if (!W().length) { $app.innerHTML = '<div class="card summary"><h2>这本词书还没有词</h2><p class="muted">先添加几个单词再开始。</p><button class="primary" onclick="__go(\'books\')">去词书</button></div>'; return; }
    if (!list.length) { $app.innerHTML = '<div class="card summary"><h2>🎉 整本词书都学过了！</h2><button class="primary" onclick="__go(\'review\')">去复习</button></div>'; return; }
    const same = SESS && SESS.kind === 'learn' && SESS.lq && SESS.bookId === BOOK.id;
    if (!same) {
      if (left <= 0) { finishLearnSummary(); return; }
      const batch = list.slice(0, left);
      startSess('learn', batch.length);
      SESS.bookId = BOOK.id;
      SESS.lq = LearnQueue.create(batch.map(w => w.word), now());
    }
    if (!SESS.lq.queue.length) { finishLearnSummary(); return; }
    const item = SESS.lq.queue[0];
    const w = byWord(item.word);
    if (!w) {
      SESS.lq = { startedAt: SESS.lq.startedAt, shown: SESS.lq.shown, queue: SESS.lq.queue.slice(1) };
      views.learn();
      return;
    }
    if (item.kind === 'confirm') renderLearnConfirm(w);
    else if (item.kind === 'repeat') renderLearnRepeat(w);
    else renderLearnFollow(w);
  };

  function quizLoop(getWord, typeFor, emptyHtml, header, total) {
    const w = getWord();
    if (!w) { $app.innerHTML = emptyHtml(); return; }
    const h = header();
    $app.innerHTML = (total ? progressBar(SESS ? SESS.done : 0, total(), '') : '') + `<div class="qhead">${h}</div><div id="q"></div>`;
    showQ($app.querySelector('#q'), w, typeFor(w), () => quizLoop(getWord, typeFor, emptyHtml, header, total));
  }
  const REVIEW_TYPES = ['flash', 'w2m', 'm2w', 'clozeChoice', 'meaningType', 'clozeType', 'pos'];
  const randType = (w, list) => { const ok = list.filter(t => typeOk(w, t)); return ok[Math.floor(Math.random() * ok.length)]; };
  views.review = function () {
    startSess('review', dueList().length);
    quizLoop(() => dueList()[0], w => randType(w, REVIEW_TYPES),
      () => { const next = learned().map(w => cards()[w.word]).sort((a, b) => a.due - b.due)[0];
        const nx = next ? `下一个复习在约 ${C.fmtInterval(next.due - now())}后。` : '';
        const acts = `<div class="row center"><button class="primary" onclick="__go('learn')">学新词</button><button class="ghost" onclick="__go('practice')">自由练习</button></div>`;
        if (SESS && SESS.done) { const html = summary('复习完成！', '✅ 当前没有到期的复习。' + nx, acts); if (!newLeftToday()) confetti(); SESS = null; return html; }
        return `<div class="card summary"><div class="sumfox">${dogSVG(foxInfo().st, S.fox.hunger, 'idle')}</div><h2>✅ 当前没有到期的复习。</h2><p class="muted">${nx}</p>${acts}</div>`; },
      () => `今日回顾 · 剩余 ${dueList().length} 个到期`, () => SESS.done + dueList().length);
  };

  views.preview = function () {
    const left = newLeftToday(), un = unlearned();
    const todayW = un.slice(0, left), tomorrow = un.slice(left, left + S.settings.dailyNew);
    const tEnd = new Date(C.shiftDay(today(), 1) + 'T23:59:59').getTime();
    const dueTomorrow = learned().filter(w => cards()[w.word].due <= tEnd).length;
    const list = arr => arr.map(w => `<div class="card mini">${detail(w)}</div>`).join('') || '<div class="muted">无</div>';
    $app.innerHTML = `<h2 class="ph">预习</h2><div class="card note">明天（截至明晚）预计需复习 <b>${dueTomorrow}</b> 个词；今天还剩 <b>${todayW.length}</b> 个新词未学。</div>
      <h3>今日待学新词（${todayW.length}）</h3><div class="plist">${list(todayW)}</div><h3>明日新词预习（${tomorrow.length}）</h3><div class="plist">${list(tomorrow)}</div>`;
  };

  views.practice = function (mode) {
    if (!mode) {
      $app.innerHTML = `<h2 class="ph">练习</h2><p class="muted">优先出到期待复习的词，其次随机出已学过的词。到期词的结果计入 FSRS；未到期的词答对不会提前推迟复习，答错会缩短间隔。例句填空只出有例句的词。</p>
        <div class="tiles modes">${Object.entries(TYPES).concat([['mix', '混合模式']]).map(([k, v]) => `<button class="tile" data-m="${k}"><span class="ti">${TYPE_ICONS[k]}</span><b>${v}</b><small>${TYPE_DESC[k]}</small></button>`).join('')}
        <button class="tile" onclick="__go('sentence')"><span class="ti">💬</span><b>造句</b><small>写句子 + 格式检查</small></button></div>`;
      $app.querySelectorAll('[data-m]').forEach(b => b.onclick = () => views.practice(b.dataset.m)); return;
    }
    let last = null; const keys = Object.keys(TYPES);
    startSess('practice', 0);
    const eligible = w => mode === 'mix' || typeOk(w, mode);
    const getWord = () => { const d = dueList().filter(eligible); if (d.length) return d[0]; const l = learned().filter(w => eligible(w) && w !== last); const w = l.length ? l[Math.floor(Math.random() * l.length)] : learned().filter(eligible)[0]; last = w; return w; };
    quizLoop(getWord, w => mode === 'mix' ? randType(w, keys) : mode,
      () => `<div class="card summary"><h2>还没有可练的词</h2><p class="muted">${CLOZE.includes(mode) ? '还没有学过带例句的词（例句填空只用有例句的词）。' : '还没有学过的词，先去学几个新词吧。'}</p><div class="row center"><button class="primary" onclick="__go('learn')">学新词</button><button class="ghost" onclick="__go('practice')">换模式</button></div></div>`,
      () => `<span>${TYPE_ICONS[mode]} 练习：${mode === 'mix' ? '混合模式' : TYPES[mode]}${SESS && SESS.done ? ` · 已答 ${SESS.done} · 对 ${SESS.correct}` : ''}</span><button class="ghost sm" onclick="__go('practice')">换模式</button>`);
  };

  views.sentence = function (wordArg) {
    releaseIme();
    const l = learned(); const pool = l.length ? l : W().filter(C.hasExample);
    const w = (wordArg && byWord(wordArg)) || pool[Math.floor(Math.random() * pool.length)];
    const mine = bs().sentences[w.word] || []; const exs = w.examples || [];
    $app.innerHTML = `<h2 class="ph">造句</h2><div class="card qcard"><div class="qtype">离线检查：含目标词或变形、≥5 个词、首字母大写、句末标点</div>
      ${wordHead(w)}<div class="dmean center"><span class="tag">${esc(w.pos)}</span> ${esc(w.meaning)}</div>
      <div id="ime-dock"><textarea id="s" rows="3" placeholder="用 ${esc(w.word)} 写一个英文句子"></textarea></div>
      <div class="row"><button class="primary" id="chk">检查并保存</button><button class="ghost" id="ref" ${exs.length ? '' : 'disabled title="该词暂无参考例句"'}>看参考例句${exs.length ? '' : '（无）'}</button><button class="ghost" id="nxt">换一个词</button></div>
      <div class="row"><input type="text" id="pickw" placeholder="指定单词" style="flex:1;min-width:0"><button class="ghost" id="pk">指定</button></div><div id="fb"></div>
      <div id="refbox"></div></div><div class="card"><div class="ctitle">我为这个词写过的句子（${mine.length}）</div>${mine.map(s => `<div class="mine">${esc(s.text)} <span class="muted">${s.date}</span></div>`).join('') || '<div class="muted">暂无</div>'}</div>`;
    $app.querySelector('#ref').onclick = () => $app.querySelector('#refbox').innerHTML = exampleBlocks(w, true);
    $app.querySelector('#nxt').onclick = () => views.sentence();
    $app.querySelector('#pk').onclick = () => { const v = C.norm($app.querySelector('#pickw').value); if (byWord(v)) views.sentence(v); else alert('词书中没有这个词'); };
    $app.querySelector('#chk').onclick = () => {
      const box = document.getElementById('s');
      const t = box ? box.value.trim() : ''; const r = C.checkSentence(t, w.word); const fb = $app.querySelector('#fb');
      if (!r.ok) { fb.innerHTML = r.errors.map(e => `<div class="err">✘ ${esc(e)}</div>`).join(''); flash($app.querySelector('.qcard'), 'bad'); return; }
      (bs().sentences[w.word] = bs().sentences[w.word] || []).push({ text: t, date: today() });
      const m = record(w, C.Rating.Good); views.sentence(w.word);
      $app.querySelector('#fb').innerHTML = `<div class="verdict ok">✔ 句子格式检查通过，已保存。${esc(m)}</div><div class="hint">注：离线检查只看格式和是否用到该词，不判断语法与用法是否地道${exs.length ? '，请对照参考例句' : ''}。</div>`;
      flash($app.querySelector('.qcard'), 'good');
    };
  };

  function calibrateFoxXp() {
    if (S.fox.xpCalibrated) return;
    const f = S.fox;
    if ((f.food || 0) > 60) {
      f.xp = (f.xp || 0) + (f.food - 60) * 5;
      f.food = 60;
    }
    const learnedN = BOOK ? learned().length : 0;
    const masteredN = BOOK ? masteredCount() : 0;
    const base = learnedN * C.XP_NEW + masteredN * C.XP_MASTER + S.studyDays.length * 10;
    f.xp = Math.max(f.xp || 0, base);
    f.xpCalibrated = true;
    save();
  }
  views.pet = function (fedN) {
    S.fox = C.applyHunger(S.fox, S.studyDays, today()); save();
    calibrateFoxXp();
    const f = S.fox, fi = foxInfo(), { total, m, age, lv } = fi;
    const nextXp = Math.pow(lv, 2) * 20, curXp = Math.pow(lv - 1, 2) * 20;
    const size = 150 + fi.st * 35;
    $app.innerHTML = `<div class="card petcard">
      <div class="pethead"><div><h2>${esc(f.name)} <button class="ghost sm" id="rn">改名</button></h2><div class="muted">${C.foxStage(age.months).name} · 月龄 <b>${age.label}</b></div></div><div class="lv">Lv.${lv}</div></div>
      <div class="stage s${fi.st}"><div class="bubble">${fedN ? `谢谢你的狗粮！饱食 +${fedN * C.FEED_HUNGER}、经验 +${fedN * C.FEED_XP} 💕` : greeting()}</div><div class="dogbox" id="dogbox" style="width:${size}px">${dogSVG(fi.st, f.hunger, 'idle' + (fedN ? ' bounce' : ''))}</div></div>
      <div class="mood">心情：${C.foxMood(f.hunger)}</div>
      <div class="meter"><span>🎂 年龄</span><div class="bar"><i style="width:${(age.years * 100).toFixed(1)}%"></i></div><small>掌握 ${m}/${total}</small></div>
      <div class="meter"><span>🍗 饱食度</span><div class="bar ${f.hunger < 50 ? 'warn' : 'full'}"><i style="width:${f.hunger}%"></i></div><small>${f.hunger}/100</small></div>
      <div class="meter"><span>⭐ 经验</span><div class="bar xp"><i style="width:${((f.xp - curXp) / (nextXp - curXp) * 100).toFixed(1)}%"></i></div><small>${f.xp}/${nextXp}</small></div>
      <div class="feedrow"><div class="foodbag">🦴<b>${f.food}</b><small>狗粮</small></div><button class="primary" id="f1" ${f.hunger >= 95 || !f.food ? 'disabled' : ''}>${f.hunger >= 95 ? '它吃饱了' : '喂 1 份'}</button><button class="ghost" id="fa" ${f.hunger >= 95 || !f.food ? 'disabled' : ''}>${f.hunger >= 95 ? '它吃饱了' : '喂到饱'}</button></div>
      <div id="msg"></div>
      <div class="stages">${STAGE_NAMES.map((n, i) => `<div class="${i <= fi.st ? 'on' : ''}">${dogSVG(i, 100)}<span>${n}</span></div>`).join('')}</div></div>
      <details class="card rules"><summary>成长规则</summary><div class="muted">规则：饱食每天 −${C.HUNGER_PER_DAY}（学不学都掉）。喂 1 份 = 饱食度 +${C.FEED_HUNGER}、经验 +${C.FEED_XP}。每日最多获得 ${C.FOOD_DAILY_CAP} 份粮，认识新词不产粮。到期复习答对且下次间隔 ≥ 1 天 +1 狗粮；单词「掌握」（FSRS 复习间隔达到 ${C.MASTER_DAYS} 天及以上）+5 狗粮，之后答错会失去掌握状态。经验来自学习（新学 ${C.XP_NEW} / 复习 ${C.XP_REVIEW} / 掌握 ${C.XP_MASTER} / 打卡 ${C.XP_DAILY}）。月龄由累计学习天数和掌握词数共同决定：学习天数÷8 + 0.35×（掌握词数÷60），最高 12 个月（1岁），且只增不减。成长阶段：幼崽(&lt;2月)→少年(2月)→青年(6月)→成犬(1岁)。累计喂食 ${f.fed || 0} 次。</div></details>`;
    const fillN = Math.min(f.food, Math.ceil((100 - f.hunger) / C.FEED_HUNGER));
    const doFeed = (n, btn) => {
      if (S.fox.hunger >= 95) return;
      let c = 0; while (c < n) { const r = C.feed(S.fox); if (!r.ok) break; S.fox = r.fox; c++; } save();
      const from = btn && btn.getBoundingClientRect ? btn.getBoundingClientRect() : null;
      views.pet(c);
      $app.querySelector('#msg').innerHTML = `<div class="verdict ok">喂了 ${c} 份，饱食 +${c * C.FEED_HUNGER}、经验 +${c * C.FEED_XP} 🐶💕</div>`;
      const fb = $app.querySelector('#dogbox'); if (!fb || !from || reduced()) return;
      const to = fb.getBoundingClientRect();
      for (let i = 0; i < Math.min(c, 8); i++) { const e = document.createElement('div'); e.className = 'flyfood'; e.textContent = '🍖';
        e.style.left = (from.left + from.width / 2) + 'px'; e.style.top = (from.top) + 'px';
        e.style.setProperty('--dx', (to.left + to.width / 2 - from.left - from.width / 2) + 'px'); e.style.setProperty('--dy', (to.top + to.height * .55 - from.top) + 'px'); e.style.animationDelay = i * 80 + 'ms';
        document.body.appendChild(e); setTimeout(() => e.remove(), 1000 + i * 80); }
    };
    $app.querySelector('#f1').onclick = e => doFeed(1, e.currentTarget); $app.querySelector('#fa').onclick = e => doFeed(fillN, e.currentTarget);
    $app.querySelector('#rn').onclick = () => { const n = prompt('给小狗起个名字', f.name); if (n && n.trim()) { S.fox.name = n.trim().slice(0, 20); save(); views.pet(); } };
  };

  views.me = function () {
    const fi = foxInfo(), st = C.streak(S.studyDays, today());
    $app.innerHTML = `<div class="card mehead"><div class="avatar">${dogSVG(fi.st, S.fox.hunger)}</div><div><h2>我的学习</h2><div class="muted">${esc(BOOK.name)} · 连续 ${st} 天 · 累计 ${S.studyDays.length} 天</div></div></div>
      <div class="stats three"><div class="stat"><span>已学</span><b>${learned().length}</b></div><div class="stat"><span>已掌握</span><b>${fi.m}</b></div><div class="stat"><span>待复习</span><b>${dueList().length}</b></div></div>
      <div class="menu"><button onclick="__go('books')">📚 词书<span>›</span></button><button onclick="__go('words')">📖 词表<span>›</span></button><button onclick="__go('preview')">🔭 预习<span>›</span></button><button onclick="__go('sentence')">✍️ 造句<span>›</span></button><button onclick="__go('settings')">⚙️ 设置与备份<span>›</span></button></div>
      ${calendarCard()}`;
    bindShare();
  };

  views.words = function () {
    const LIMIT = 200;
    const row = (w, i) => { const c = cards()[w.word]; const st = !c ? '<span class="pill">未学</span>' : (c.mastered ? '<span class="pill ok">✅掌握</span> ' : '') + '<span class="pill">间隔 ' + C.fmtInterval(Math.max(C.MIN, c.due - (c.last_review || c.due))) + '</span>';
      const due = c ? new Date(c.due).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      return `<div class="wrow"><div class="wmain"><b>${esc(w.word)}</b> <span class="ipa">${esc(w.ipa)}</span><div class="wm">${esc(w.pos)} ${esc(w.meaning)}</div></div><div class="wside">${st}<small>${due}</small><button class="ghost sm" data-s="${esc(w.word)}">造句</button></div></div>`; };
    const render = v => { const all = W(); const hits = []; for (let i = 0; i < all.length && hits.length < LIMIT; i++) { const w = all[i]; if (!v || w.word.toLowerCase().includes(v) || w.meaning.toLowerCase().includes(v)) hits.push(row(w, i)); }
      $app.querySelector('#tb').innerHTML = hits.join('') || '<div class="muted">没有找到</div>';
      $app.querySelector('#cnt').textContent = `共 ${all.length} 词，最多显示 ${LIMIT} 条，可搜索`; $app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => go('sentence', b.dataset.s)); };
    $app.innerHTML = `<h2 class="ph">词表</h2><div class="card"><input type="search" id="q" placeholder="🔍 搜索单词或中文"><div class="muted" id="cnt"></div><div id="tb" class="wlist"></div></div>`;
    $app.querySelector('#q').oninput = e => render(e.target.value.trim().toLowerCase()); render('');
  };

  function bookOptions() {
    const builtin = INDEX.map(b => `<option value="${b.id}" ${b.id === S.bookId ? 'selected' : ''}>${esc(b.name)}（${b.count}）</option>`).join('');
    const custom = (S.customBooks || []).map(b => `<option value="${esc(b.id)}" ${b.id === S.bookId ? 'selected' : ''}>${esc(b.name)}（${b.words.length}·我的）</option>`).join('');
    return builtin + custom;
  }
  views.books = function () {
    const editing = customOf(S.bookId);
    const rows = (S.customBooks || []).map(b => `<div class="card bookitem"><div class="ctitle">${esc(b.name)}<span class="muted">${b.words.length} 词${b.id === S.bookId ? ' · 当前' : ''}</span></div>
      <div class="row"><button class="primary sm" data-use="${esc(b.id)}">学习这本</button><button class="ghost sm" data-ren="${esc(b.id)}">重命名</button><button class="danger sm" data-del="${esc(b.id)}">删除</button></div>
      <div class="wordchips">${b.words.slice(0, 12).map(w => `<span>${esc(w.word)}${w.meaning ? ' ' + esc(w.meaning) : ''}</span>`).join('')}${b.words.length > 12 ? `<span>…共 ${b.words.length}</span>` : ''}</div></div>`).join('');
    $app.innerHTML = `<h2 class="ph">词书</h2>
      <div class="card"><div class="ctitle">内置词书</div>${INDEX.map(b => `<div class="row" style="justify-content:space-between"><span>${esc(b.name)} <small class="muted">${b.count} 词</small></span><button class="ghost sm" data-use="${b.id}">${b.id === S.bookId ? '当前' : '切换'}</button></div>`).join('')}</div>
      <div class="card"><div class="ctitle">新建自定义词书</div>
        <label class="field">名称<input id="bname" type="text" maxlength="40" placeholder="例如：旅游口语"></label>
        <label class="field">粘贴词表（可选）<textarea id="bpaste" rows="4" placeholder="每行一个：apple 苹果&#10;banana&#9;香蕉&#10;orange"></textarea></label>
        <button class="primary block" id="bcreate">创建词书</button>
        <div class="hint">也可以先创建空词书，再逐词添加。进度按词书分开保存，删词书不会影响其他词书。</div></div>
      ${rows || '<div class="card muted">还没有自定义词书。</div>'}
      ${editing ? `<div class="card"><div class="ctitle">往「${esc(editing.name)}」加词</div>
        <div class="row"><input id="aw" type="text" placeholder="单词" autocomplete="off" autocapitalize="off"><input id="am" type="text" placeholder="中文释义（可选）"></div>
        <div class="row"><button class="primary" id="aadd">添加这个词</button><button class="ghost" id="exb">导出 JSON</button><label><button class="ghost" id="imb">导入 JSON</button><input id="imbf" type="file" accept=".json,application/json" style="display:none"></label></div>
        <label class="field">再粘贴一批<textarea id="apaste" rows="3" placeholder="每行一个单词，可带中文"></textarea></label>
        <button class="ghost block" id="ap">把粘贴的词加进来</button></div>` : ''}
      <div id="msg"></div>`;
    const use = id => { S.bookId = id; save(); BOOK = null; go('home'); };
    $app.querySelectorAll('[data-use]').forEach(b => b.onclick = () => use(b.dataset.use));
    $app.querySelectorAll('[data-ren]').forEach(b => b.onclick = () => {
      const c = customOf(b.dataset.ren); const n = prompt('词书名称', c ? c.name : '');
      if (!c || !n || !n.trim()) return; c.name = n.trim().slice(0, 40); save(); syncCurrentBook(); views.books();
    });
    $app.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      const id = b.dataset.del; const c = customOf(id); if (!c) return;
      if (!confirm('删除词书「' + c.name + '」及其学习进度？此操作不可撤销。')) return;
      S.customBooks = S.customBooks.filter(x => x.id !== id); delete S.books[id];
      if (S.bookId === id) { S.bookId = INDEX[0] ? INDEX[0].id : ''; BOOK = null; }
      save(); views.books();
    });
    $app.querySelector('#bcreate').onclick = () => {
      const name = ($app.querySelector('#bname').value || '').trim() || '我的词书';
      const words = parseWordList($app.querySelector('#bpaste').value);
      const book = normalizeCustom({ id: newCustomId(), name, words });
      if (!book) return;
      S.customBooks.push(book); S.bookId = book.id; save(); BOOK = null;
      const p = go('books'); const ok = () => { const m = $app.querySelector('#msg'); if (m) m.innerHTML = `<div class="verdict ok">已创建「${esc(book.name)}」，${book.words.length} 个词</div>`; };
      p && p.then ? p.then(ok) : ok();
    };
    const addWords = list => {
      const c = customOf(S.bookId); if (!c) return 0;
      const before = c.words.length;
      const merged = normalizeCustom({ id: c.id, name: c.name, words: c.words.concat(list) });
      c.words = merged.words; save(); syncCurrentBook(); return c.words.length - before;
    };
    const addBtn = $app.querySelector('#aadd');
    if (addBtn) addBtn.onclick = () => {
      const n = addWords([{ word: $app.querySelector('#aw').value, meaning: $app.querySelector('#am').value }]);
      views.books(); const m = $app.querySelector('#msg'); if (m) m.innerHTML = n ? '<div class="verdict ok">已添加</div>' : '<div class="err">没有识别到新单词（需英文，且不要重复）</div>';
    };
    const pasteBtn = $app.querySelector('#ap');
    if (pasteBtn) pasteBtn.onclick = () => {
      const n = addWords(parseWordList($app.querySelector('#apaste').value));
      views.books(); const m = $app.querySelector('#msg'); if (m) m.innerHTML = `<div class="verdict ok">新增 ${n} 个词</div>`;
    };
    const exb = $app.querySelector('#exb');
    if (exb) exb.onclick = () => {
      const c = customOf(S.bookId); if (!c) return;
      const payload = { type: 'dog-verb-book', v: 1, name: c.name, words: c.words };
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' })); a.download = 'dog-verb-book-' + today() + '.json'; a.click();
    };
    const imb = $app.querySelector('#imb');
    if (imb) { imb.onclick = () => $app.querySelector('#imbf').click();
      $app.querySelector('#imbf').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { const r = importBookText(t); const m = $app.querySelector('#msg'); if (m) m.innerHTML = r.ok ? `<div class="verdict ok">${esc(r.msg)}</div>` : `<div class="err">${esc(r.msg)}</div>`; if (r.ok) views.books(); }); };
    }
  };
  function importBookText(t) {
    let data; try { data = JSON.parse(t); } catch (e) { return { ok: false, msg: '文件不是 JSON' }; }
    const src = Array.isArray(data) ? { name: '导入的词书', words: data } : data;
    if (!src || typeof src !== 'object') return { ok: false, msg: '格式不正确' };
    const words = Array.isArray(src.words) ? src.words : [];
    const book = normalizeCustom({ id: newCustomId(), name: src.name || '导入的词书', words });
    if (!book || !book.words.length) return { ok: false, msg: '没有可用的单词' };
    S.customBooks.push(book); S.bookId = book.id; save(); BOOK = null;
    return { ok: true, msg: '已导入「' + book.name + '」，' + book.words.length + ' 个词' };
  }
  window.__importBook = importBookText;
  views.settings = function () {
    $app.innerHTML = `<h2 class="ph">设置</h2><div class="card"><div class="ctitle">学习设置</div><label class="field">词书<select id="bk">${bookOptions()}</select></label>
      <div class="hint">每本词书的进度分别保存。内置词书切换时才下载（全部词约 1.5 MB）。<a href="#books" onclick="event.preventDefault();__go('books')">管理自助词书</a></div>
      <label class="field">每日新词数<input type="number" id="dn" min="1" max="200" value="${S.settings.dailyNew}"></label>
      <div class="field"><label class="switch"><input type="checkbox" id="ap" ${S.settings.autoPlay ? 'checked' : ''}><i></i> 自动播放发音（英音）</label>${sayBtn('vocabulary')}</div>
      <button class="primary block" id="sv">保存</button></div>
      <div class="card"><div class="ctitle">备份</div><div class="hint">进度保存在本浏览器中。可导出 JSON 文件备份，或在另一台设备导入（也可导入 v1 版导出的文件）。</div>
      <div class="row"><button class="ghost" id="ex">导出进度</button><label><button class="ghost" id="imb">导入进度</button><input type="file" id="im" accept=".json,application/json" style="display:none"></label></div></div>
      <div class="card"><div class="ctitle">危险操作</div><div class="row"><button class="danger" id="rs">清空所有进度</button></div></div><div id="msg"></div>
      <div id="sync-slot"></div>
      <div class="card muted credit">词库：<a href="https://github.com/skywind3000/ECDICT" target="_blank">ECDICT</a>（MIT）、<a href="https://github.com/KyleBing/english-vocabulary" target="_blank">KyleBing/english-vocabulary</a>（BSD-3-Clause）。《解剖学基础词汇》为 Ariel 自编词表。记忆算法：<a href="https://github.com/open-spaced-repetition/ts-fsrs" target="_blank">ts-fsrs</a>（MIT）；英音发音：有道词典在线音频，失败时用浏览器 en-GB 语音。词书未收录的词，中文释义来自英文维基词典。详见 <a href="LICENSES/THIRD_PARTY_NOTICES.md" target="_blank">第三方许可</a>。小狗形象与界面为原创。</div>`;
    $app.querySelector('#sv').onclick = () => { const n = parseInt($app.querySelector('#dn').value, 10); if (n > 0) S.settings.dailyNew = n; S.settings.autoPlay = $app.querySelector('#ap').checked; S.bookId = $app.querySelector('#bk').value; save();
      const p = go('settings'); const ok = () => { const m = $app.querySelector('#msg'); if (m) m.innerHTML = '<div class="verdict ok">已保存</div>'; }; p && p.then ? p.then(ok) : ok(); };
    $app.querySelector('#ex').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' })); a.download = 'dog-verb-backup-' + today() + '.json'; a.click(); };
    $app.querySelector('#imb').onclick = () => $app.querySelector('#im').click();
    $app.querySelector('#im').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => importText(t)); };
    $app.querySelector('#rs').onclick = () => { if (confirm('确定清空所有学习进度和宠物数据吗？此操作不可撤销（建议先导出）。')) { S = defaultState(); save(); BOOK = null; go('home'); } };
    if (window.DogverbAppSync) window.DogverbAppSync.mount();
  };
  function importText(t) {
    let s; try { s = C.migrate(JSON.parse(t)); } catch (err) { alert('文件格式不正确'); return false; }
    if (!confirm('导入会覆盖当前进度，确定吗？')) return false;
    S = normalize(s); save(); BOOK = null; go('home'); return true;
  }
  window.__import = importText;
  window.__state = () => S;
  window.__dogverbFieldBusy = fieldBusy;
  window.__dogverbReadState = () => S;
  window.__dogverbApplyRemote = function (next) {
    if (fieldBusy()) return { deferred: true };
    const view = document.body.dataset.view || '';
    const studying = (view === 'learn' || view === 'review' || view === 'practice' || view === 'sentence' || view === 'capture') && document.querySelector('#inp, textarea#s, #nw');
    if (studying) return { deferred: true };
    const hunger = S.fox ? { hunger: S.fox.hunger, lastCheck: S.fox.lastCheck } : null;
    const seen = typeof S.noticeSeen === 'string' ? S.noticeSeen : '';
    S = normalize(next);
    if (hunger && S.fox) { S.fox.hunger = hunger.hunger; S.fox.lastCheck = hunger.lastCheck; }
    if (seen && !S.noticeSeen) S.noticeSeen = seen;
    localStorage.setItem(KEY, JSON.stringify(S));
    if (view && views[view] && view !== 'learn' && view !== 'review' && view !== 'practice' && view !== 'sentence' && view !== 'capture' && view !== 'settings') views[view]();
    return { applied: true };
  };
  let noticeTimer = 0;
  function closeNotice(mask) {
    const n = window.DV_NOTICE;
    if (n && n.version) { S.noticeSeen = String(n.version); save(); }
    if (mask && mask.parentNode) mask.parentNode.removeChild(mask);
  }
  function renderNotice() {
    const n = window.DV_NOTICE;
    if (!n || S.noticeSeen === n.version) return;
    if (document.body.dataset.view !== 'home') return;
    if (document.getElementById('dv-notice')) return;
    const mask = document.createElement('div');
    mask.id = 'dv-notice';
    mask.style.cssText = 'position:fixed;inset:0;background:rgba(26,18,16,.45);display:flex;align-items:center;justify-content:center;z-index:60';
    const card = document.createElement('div');
    card.style.cssText = 'width:312px;background:#FFFCF7;border-radius:22px;padding:20px 20px 16px;box-shadow:0 18px 48px rgba(26,18,16,.28)';
    const tag = document.createElement('span');
    tag.style.cssText = 'display:inline-block;font-size:10.5px;letter-spacing:.14em;color:#8C5C3C;background:#F3E6D8;border-radius:7px;padding:3px 8px;font-weight:600';
    tag.textContent = n.tag || '';
    const title = document.createElement('div');
    title.style.cssText = 'font-size:19px;line-height:1.3;margin:9px 0 10px;font-weight:700;color:#1A1210';
    title.textContent = n.title || '';
    card.appendChild(tag);
    card.appendChild(title);
    const mail = String(n.mail || '');
    (n.body || []).forEach(function (para) {
      const p = document.createElement('p');
      p.style.cssText = 'font-size:13px;line-height:1.6;color:#4B423E;margin:0 0 6px';
      const item = /^([NF])([0-9]+)/.exec(para);
      const raw = item ? para.slice(item[0].length) : para;
      if (item) p.style.cssText += ';padding-left:14px;text-indent:-14px';
      let html = esc(raw);
      html = html.replace(/V\d+\.\d+/g, m => '<b>' + m + '</b>');
      if (mail && para.indexOf(mail) !== -1) {
        const safe = esc(mail);
        html = html.replace(safe, '<a href="mailto:' + safe + '" style="color:#A27650;text-decoration:none;border-bottom:1px solid #A27650">' + safe + '</a>');
      }
      if (item) {
        const label = item[1] + item[2];
        const color = item[1] === 'F' ? '#9A8F87' : '#A27650';
        html = '<b style="color:' + color + '">' + label + ':</b> ' + html;
      }
      p.innerHTML = html;
      card.appendChild(p);
    });
    const sign = document.createElement('div');
    sign.style.cssText = 'text-align:right;font-size:12px;color:#7A6E66;line-height:1.55;margin:8px 0 0';
    (n.sign || []).forEach(function (line) {
      const d = document.createElement('div');
      d.textContent = line;
      sign.appendChild(d);
    });
    const time = document.createElement('span');
    time.style.cssText = 'display:inline-block;margin-top:3px;color:#9A8F87;font-size:11px';
    time.textContent = n.time || '';
    sign.appendChild(time);
    card.appendChild(sign);
    const hr = document.createElement('div');
    hr.style.cssText = 'height:1px;background:#E8E0D6;margin:12px 0';
    card.appendChild(hr);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '知道了';
    btn.style.cssText = 'width:100%;height:46px;border-radius:16px;background:#F0BB51;color:#1A1210;font-size:15.5px;font-weight:700;letter-spacing:.06em;border:0;padding:0;font-family:inherit';
    btn.onclick = function (e) { e.stopPropagation(); closeNotice(mask); };
    card.appendChild(btn);
    card.onclick = function (e) { e.stopPropagation(); };
    mask.onclick = function () { closeNotice(mask); };
    mask.appendChild(card);
    document.body.appendChild(mask);
  }
  function scheduleNotice() {
    clearTimeout(noticeTimer);
    const n = window.DV_NOTICE;
    if (!n || S.noticeSeen === n.version) return;
    noticeTimer = setTimeout(function () {
      if (document.body.dataset.view !== 'home') return;
      renderNotice();
    }, 300);
  }
  const _home = views.home;
  views.home = function () { _home(); scheduleNotice(); };

  bindIme();
  window.__ready = go((location.hash || '#home').slice(1).split('?')[0] in views ? location.hash.slice(1) : 'home');
  if (window.DogverbAppSync && typeof window.DogverbAppSync.boot === 'function') {
    try { window.DogverbAppSync.boot(); } catch (e) { /* sync must not block learning */ }
  }
})();
