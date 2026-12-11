const assert = require('assert'); const C = require('../core.js');
const T0 = new Date('2026-11-03T10:00:00').getTime(), DAY = C.DAY;
// FSRS：新卡 Good -> 短期学习步；连续按时 Good 间隔递增，达到 30 天即掌握
let c = C.learnCard(C.Rating.Good, T0);
assert.ok(c.due > T0 && c.due - T0 <= 30 * C.MIN, 'first Good is a short learning step');
assert.strictEqual(C.grade(c, C.Rating.Good, T0).event, 'practice', 'not due -> practice, unchanged');
let t = c.due, path = [], ivs = [];
while (!c.mastered && path.length < 20) { const r = C.grade(c, C.Rating.Good, t); c = r.card; path.push(r.event); ivs.push(C.intervalDays(c)); t = c.due; }
assert.strictEqual(path[path.length - 1], 'mastered'); assert.ok(c.mastered && C.intervalDays(c) >= 30 && c.state === C.State.Review);
for (let i = 1; i < ivs.length; i++) assert.ok(ivs[i] > ivs[i - 1], 'intervals grow');
// 答错：失去掌握、短间隔、lapses+1
let r = C.grade(c, C.Rating.Again, t); assert.strictEqual(r.event, 'lapse'); assert.ok(!r.card.mastered); assert.ok(r.card.due - t < DAY); assert.strictEqual(r.card.lapses, c.lapses + 1);
// 布尔答题映射：true=Good, false=Again
assert.strictEqual(C.grade(c, false, t).event, 'lapse');
// 四档评分：Easy > Good > Hard > Again
const p = C.preview(null, T0); assert.ok(p[4] > p[3] && p[3] >= p[2] && p[2] >= p[1]);
const k = C.markKnown(null, T0); assert.ok(k.mastered && k.due === T0 + 60 * DAY);
// v1 迁移
const v1card = { stage: 3, due: T0 + DAY, reps: 4, lapses: 1, learnedAt: T0 - 5 * DAY, mastered: false, masteredAt: null };
const m = C.migrateCard(v1card);
assert.strictEqual(m.due, v1card.due); assert.strictEqual(m.reps, 4); assert.strictEqual(m.lapses, 1); assert.strictEqual(m.state, C.State.Review); assert.strictEqual(m.stability, 2); assert.strictEqual(m.learnedAt, v1card.learnedAt);
const mm = C.migrateCard({ stage: 7, due: T0 + 30 * DAY, reps: 9, lapses: 0, learnedAt: T0 - 40 * DAY, mastered: true, masteredAt: T0 });
assert.ok(mm.mastered && mm.stability >= 30 && C.intervalDays(mm) >= 30);
const m0 = C.migrateCard({ stage: 0, due: T0 + 5 * C.MIN, reps: 0, lapses: 0, learnedAt: T0 });
assert.strictEqual(m0.state, C.State.Learning);
// 迁移后的卡能继续被 FSRS 调度
assert.ok(C.grade(m, C.Rating.Good, m.due).card.due > m.due + DAY);
assert.ok(C.grade(m0, C.Rating.Good, m0.due).card.due > m0.due);
const st = C.migrate({ v: 1, bookId: 'ielts-toefl-core', settings: { dailyNew: 30 }, books: { 'ielts-toefl-core': { cards: { analyse: v1card }, sentences: { analyse: [{ text: 'X', date: '2026-11-01' }] } } }, days: { '2026-11-01': { new: 1, review: 0, correct: 1, wrong: 0 } }, studyDays: ['2026-11-01'], fox: { food: 3, xp: 20, hunger: 70, lastCheck: '2026-11-01', fed: 2, name: '阿狸' } });
assert.strictEqual(st.v, 2); assert.strictEqual(st.settings.dailyNew, 30); assert.strictEqual(st.settings.autoPlay, true);
assert.strictEqual(st.books['ielts-toefl-core'].sentences.analyse.length, 1); assert.deepStrictEqual(st.fox.name, '阿狸'); assert.deepStrictEqual(st.studyDays, ['2026-11-01']);
assert.strictEqual(C.migrate(st), st); assert.throws(() => C.migrate({ v: 9, books: {} }));
// 英音
assert.strictEqual(C.audioUrl('analyse'), 'https://dict.youdao.com/dictvoice?audio=analyse&type=1');
assert.strictEqual(C.pickVoice([{ lang: 'en-US', name: 'a' }, { lang: 'en-GB', name: 'b' }]).name, 'b'); assert.strictEqual(C.pickVoice([{ lang: 'en-US' }]), null);
// 其他（沿用 v1）
assert.strictEqual(C.streak(['2026-11-01', '2026-11-02', '2026-11-03'], '2026-11-03'), 3);
assert.strictEqual(C.streak(['2026-11-01'], '2026-11-03'), 0);
// 当月月历：周一开头、6 行，本月以外的打卡不占格
const nov = C.monthGrid(['2026-11-01', '2026-11-03', '2026-10-31'], '2026-11-15');
assert.strictEqual(nov.cells.length, 42); assert.strictEqual(nov.rows, 6); assert.deepStrictEqual(nov.weekdays, ['一', '二', '三', '四', '五', '六', '日']);
assert.strictEqual(nov.label, '2026年11月'); assert.strictEqual(nov.cells[6].day, 1); assert.strictEqual(nov.cells[6].on, true);
assert.strictEqual(nov.cells[8].key, '2026-11-03'); assert.strictEqual(nov.cells[8].on, true);
assert.strictEqual(nov.cells[20].today, true); assert.strictEqual(nov.cells[20].day, 15);
assert.ok(nov.cells.every(c => !c || c.key.startsWith('2026-11-')));
assert.strictEqual(nov.streak, 0); assert.strictEqual(nov.total, 3);
const mar = C.monthGrid(['2026-03-31'], '2026-03-01');
assert.strictEqual(mar.cells[36].key, '2026-03-31'); assert.strictEqual(mar.cells[36].on, true); assert.strictEqual(mar.cells[41], null);
assert.strictEqual(C.monthGrid([], '2026-02-01').cells.filter(Boolean).length, 28);
assert.throws(() => C.monthGrid([], 'bad'));
const q0 = C.dailyQuote('2026-01-01');
assert.strictEqual(q0.index, 0);
assert.strictEqual(q0.en, "I'd love to stay and talk, but I just remembered I have to run away.");
assert.strictEqual(q0.zh, '我很想留下来聊，但我突然想起我得逃走了。');
assert.strictEqual(q0.source, '《破产姐妹》');
assert.strictEqual(C.dailyQuote('2026-01-02').en, "I don't cry. I sold my tear ducts to an organ bank for cash two years ago.");
assert.strictEqual(C.dailyQuote('2026-01-03').en, 'And one day, I will try lettuce, but not tonight.');
assert.strictEqual(C.dailyQuote('2026-01-03').zh, '总有一天我会试试生菜，但不是今晚。');
assert.strictEqual(C.dailyQuote('2026-01-04').index, 0);
assert.strictEqual(C.dailyQuote('2025-12-31').index, 2);
assert.strictEqual(C.dailyQuote('2026-11-15').index, C.dailyQuote('2026-01-01').index);
assert.throws(() => C.dailyQuote('bad'));
assert.strictEqual(C.findForm('Researchers analysed the data.', 'analyse').form, 'analysed');
assert.strictEqual(C.findForm('Farmland occupies most land.', 'occupy').form, 'occupies');
assert.ok(C.checkSentence('Scientists analyse samples every single week.', 'analyse').ok);
assert.strictEqual(C.checkSentence('i analyse it', 'analyse').errors.length, 3);
assert.ok(C.wordCandidates('households').includes('household'));
assert.ok(C.wordCandidates('analysed').includes('analyse'));
assert.ok(C.wordCandidates('increased').includes('increase'));
assert.ok(C.wordCandidates('Researchers').includes('researcher') && !C.wordCandidates('Researchers').includes('research'));
assert.strictEqual(C.wordCandidates('a').length, 0);
assert.ok(C.wordCandidates('children').includes('child'));
assert.ok(C.wordCandidates('went').includes('go'));
assert.ok(C.wordCandidates('biggest').includes('big') && C.wordCandidates('happier').includes('happy') && C.wordCandidates('happiest').includes('happy'));
assert.ok(C.wordCandidates('quickly').includes('quick') && C.wordCandidates('simply').includes('simple'));
assert.ok(C.wordCandidates('colour').includes('color') && C.wordCandidates('organised').includes('organize'));
assert.ok(!C.wordCandidates('early').includes('ear') && !C.wordCandidates('number').includes('numb'));
assert.ok(!C.wordCandidates('promise').includes('promize') && !C.wordCandidates('four').includes('for'));
const localLists = [[{ word: 'analyse', meaning: '分析' }, { word: 'child', meaning: '孩子' }, { word: 'go', meaning: '去' }, { word: 'big', meaning: '大的' }, { word: 'color', meaning: '颜色' }, { word: 'quick', meaning: '快的' }]];
assert.strictEqual(C.findInLists(C.wordCandidates('analysed'), localLists).word, 'analyse');
assert.strictEqual(C.findInLists(C.wordCandidates('children'), localLists).word, 'child');
assert.strictEqual(C.findInLists(C.wordCandidates('went'), localLists).word, 'go');
assert.strictEqual(C.findInLists(C.wordCandidates('biggest'), localLists).word, 'big');
assert.strictEqual(C.findInLists(C.wordCandidates('colour'), localLists).word, 'color');
assert.strictEqual(C.findInLists(C.wordCandidates('quickly'), localLists).word, 'quick');
assert.strictEqual(C.findInLists(C.wordCandidates('zzzz'), localLists), null);
require('../data/t2s.js');
const fromEntry = C.parseWiktionaryEntry({ parse: { title: 'from', wikitext: { '*': "==English==\n===Pronunciation===\n* {{a|UK}} {{IPA|en|/frɒm/}}\n* {{IPA|en|/frʌm/|a=US}}\n===Preposition===\n# From.\n====Translations====\n* Chinese:\n*: Mandarin: {{t+|cmn|從|tr=cóng}}, {{t+|cmn|自|tr=zì}}\n==French==\n" } } });
assert.strictEqual(fromEntry.word, 'from'); assert.strictEqual(fromEntry.pos, 'prep.'); assert.strictEqual(fromEntry.ipa, '/frɒm/');
assert.ok(fromEntry.meaning.includes('从') && !fromEntry.meaning.includes('從'));
const form = C.parseWiktionaryEntry({ parse: { title: 'analysed', wikitext: { '*': "==English==\n===Verb===\n# {{infl of|en|analyse||ed-form}}\n" } } });
assert.ok(form.lemmas.includes('analyse') && !form.meaning);
const sub = C.parseWiktionaryEntry({ parse: { title: 'go', wikitext: { '*': "==English==\n===Verb===\n====Translations====\n{{see translation subpage|Verb}}\n===Noun===\n*: Mandarin: {{t+|cmn|輪到}}\n" } } });
assert.strictEqual(sub.subpage, true); assert.strictEqual(sub.word, 'go'); assert.ok(!sub.meaning);
const gone = C.parseWiktionaryEntry({ parse: { title: 'go/translations', wikitext: { '*': "==English==\n===Verb===\n====Translations====\n*: Mandarin: {{tt+|cmn|去}}, {{tt+|cmn|運作}}\n" } } });
assert.strictEqual(gone.word, 'go'); assert.strictEqual(gone.pos, 'v.');
assert.ok(gone.meaning.includes('去') && gone.meaning.includes('运作') && !gone.meaning.includes('運作'));
assert.strictEqual(C.parseWiktionaryEntry({ error: { code: 'missingtitle' } }), null);
assert.strictEqual(C.classifyLookupError({ name: 'AbortError' }, true), 'timeout');
assert.strictEqual(C.classifyLookupError({ name: 'TypeError', message: 'Failed to fetch' }, false), 'offline');
assert.strictEqual(C.classifyLookupError({ name: 'TypeError', message: 'Failed to fetch' }, true), 'http');
const offlineMsg = C.lookupFailureMessage('offline', 'from'), timeoutMsg = C.lookupFailureMessage('timeout', 'from'), httpMsg = C.lookupFailureMessage('http', 'from'), noneMsg = C.lookupFailureMessage('none', 'from');
assert.ok(offlineMsg.includes('联网') && !noneMsg.includes('联网') && noneMsg.includes('没有找到'));
assert.ok(timeoutMsg.includes('超时') && httpMsg.includes('失败'));
assert.strictEqual(new Set([offlineMsg, timeoutMsg, httpMsg, noneMsg]).size, 4);
assert.strictEqual(C.imeBottom(844, 508, 0), 336);
assert.strictEqual(C.imeBottom(844, 844, 0), 0);
// offsetTop 把「遮挡底部」吃掉时，仍保持键盘高度，而不是落到 0。
assert.strictEqual(C.imeBottom(844, 800, 50), 44);
assert.strictEqual(C.imeBottom(844, 400, 20), 444);
assert.strictEqual(C.imeBottom(844, 508, 200), 336);
assert.strictEqual(C.imeBottom(844, 508, 336), 336);
assert.strictEqual(C.imeBottom(844, 844, 40), 0);
// 布局高度短暂等于可视高度时，沿用上一次的键盘高度。
assert.strictEqual(C.imeBottom(508, 508, 0, 336), 336);
assert.strictEqual(C.imeBottom(508, 508, 180, 336), 336);
assert.strictEqual(C.imeBottom(508, 508, 0), 0);
assert.strictEqual(C.imeBottom(844, 508, 0, 100), 336);
assert.strictEqual(C.dictationMatch('  Analyse. ', 'analyse'), true);
assert.strictEqual(C.dictationMatch('ANALYZE!', 'analyse'), true);
assert.strictEqual(C.dictationMatch('analyze', 'analyse'), true);
assert.strictEqual(C.dictationMatch('analise', 'analyse'), false);
assert.strictEqual(C.dictationMatch('ana lyse', 'analyse'), false);
assert.strictEqual(C.dictationMatch('', 'analyse'), false);
assert.strictEqual(C.dictationMatch('analyse', ''), false);
assert.strictEqual(C.dictationMatch('color', 'colour'), true);
assert.strictEqual(C.dictationMatch('colour', 'color'), true);
const followA = C.followPress('analyse', 0, 'A');
assert.strictEqual(followA.wrong, '');
assert.strictEqual(followA.done, false);
assert.strictEqual(followA.expected, 'n');
assert.strictEqual(C.followView('analyse', followA.index, '').typed, 'a');
assert.ok(C.followView('analyse', followA.index, '').slots[0].cls.includes('on'));
assert.ok(C.followView('analyse', followA.index, '').slots[1].cls.includes('cur'));
const followBad = C.followPress('analyse', followA.index, 'x');
assert.strictEqual(followBad.wrong, 'x');
assert.strictEqual(followBad.index, followA.index);
assert.strictEqual(followBad.done, false);
assert.ok(C.followView('analyse', followBad.index, followBad.wrong).slots[1].cls.includes('miss'));
assert.strictEqual(C.followPress('analyse', 0, ' ').wrong, '');
assert.strictEqual(C.followPress('analyse', 0, ' ').index, 0);
assert.strictEqual(C.followPress('analyse', 0, '  ANALYSE').done, true);
assert.strictEqual(C.followPress('analyse', 0, 'analyze').done, false);
assert.strictEqual(C.followPress('analyse', 0, 'analyze').wrong, 'z');
assert.strictEqual(C.followPress("don't", 0, 'dont').done, true);
assert.strictEqual(C.followPress("don't", 0, "don't").done, true);
assert.strictEqual(C.followPress('well-known', 0, 'wellknown').done, true);
assert.strictEqual(C.followPress('well-known', 0, 'well-known').done, true);
assert.strictEqual(C.followPress('ad hoc', 0, 'adhoc').done, true);
assert.strictEqual(C.followPress('ad hoc', 0, 'ad hoc').done, true);
const followMid = C.followPress('well-known', 0, 'well');
assert.strictEqual(C.followView('well-known', followMid.index, '').expected, 'k');
assert.strictEqual(C.followPress('well-known', followMid.index, '-').wrong, '');
assert.strictEqual(C.followPress('well-known', followMid.index, '-').index, followMid.index);
assert.strictEqual(C.answerMatch('analyse.', 'analyse'), false, 'cloze matching still sees punctuation');
assert.strictEqual(C.answerMatch('Analyse', 'analyse'), true);
assert.strictEqual(C.learnDictationKind(1), 'gloss');
assert.strictEqual(C.learnDictationKind(2), 'listen');
assert.strictEqual(C.learnDictationKind(3), 'gloss');
assert.strictEqual(C.learnDictationKind(4), 'listen');
assert.strictEqual(C.maskExampleZh('研究人员{分析}了数据。'), '研究人员____了数据。');
assert.strictEqual(C.revealExampleZh('研究人员{分析}了数据。'), '研究人员分析了数据。');
assert.strictEqual(C.lemmaHint('n. 研究人员（researcher 的复数）'), 'researcher');
assert.strictEqual(C.lemmaHint('vt. 是；在（am、is 的过去式）'), '');
const youdao = C.parseYoudaoEntry({ input: 'from', ec: { word: [{ ukphone: 'frɒm; frəm', 'return-phrase': { l: { i: 'from' } }, trs: [{ tr: [{ l: { i: ['prep. 从，来自；由于'] } }] }, { tr: [{ l: { i: ['【名】 （From）（美）弗罗姆（人名）'] } }] }] }] } });
assert.strictEqual(youdao.word, 'from'); assert.strictEqual(youdao.pos, 'prep.'); assert.strictEqual(youdao.ipa, '/frɒm/');
assert.ok(youdao.meaning.includes('从') && !youdao.meaning.includes('人名'));
assert.strictEqual(C.parseYoudaoEntry({}), null);
assert.strictEqual(C.foxAge(11, 273).months, 3); assert.strictEqual(C.foxAge(11, 273).label, '3.0 个月');
assert.strictEqual(C.foxAge(0, 0).months, 0); assert.strictEqual(C.foxAge(96, 0).label, '1岁');
assert.strictEqual(C.foxAge(11, 273, 4.5).months, 4.5); assert.strictEqual(C.foxAge(11, 273, 2).months, 3);
let f = { food: 2, xp: 0, hunger: 100, lastCheck: '2026-11-01' };
f = C.applyHunger(f, ['2026-11-01'], '2026-11-04'); assert.strictEqual(f.hunger, 40);
assert.strictEqual(f.dayXpDay, '');
f = C.feed(f).fox; assert.deepStrictEqual([f.food, f.hunger, f.xp], [1, 60, 1]);
assert.strictEqual(C.HUNGER_PER_DAY, 30);
assert.strictEqual(C.FEED_HUNGER, 20);
assert.strictEqual(C.FEED_XP, 1);
assert.strictEqual(C.FOOD_DAILY_CAP, 6);
let bag = { food: 0, foodDay: '', foodGain: 0 };
const d = '2026-11-30';
for (let i = 0; i < 30; i++) { const r = C.addFood(bag, 0, d); bag = r.fox; assert.strictEqual(r.added, 0); assert.strictEqual(r.capped, false); }
assert.strictEqual(bag.food, 0); assert.strictEqual(bag.foodGain, 0);
let gained = 0, last;
for (let i = 0; i < 10; i++) { last = C.addFood(bag, i % 2 ? 5 : 1, d); bag = last.fox; gained += last.added; }
assert.strictEqual(gained, 6);
assert.strictEqual(bag.food, 6);
assert.strictEqual(bag.foodGain, 6);
assert.strictEqual(last.capped, true);
assert.strictEqual(last.added, 0);
const nextDay = C.addFood(bag, 5, '2026-12-01');
assert.strictEqual(nextDay.added, 5); assert.strictEqual(nextDay.fox.foodGain, 5); assert.strictEqual(nextDay.capped, false);
// 词书数据
global.window = {}; const books = {}; window.__registerBook = b => books[b.id] = b;
require('../data/books-index.js'); for (const b of window.VOCAB_BOOK_INDEX) require('../' + b.file);
const orig = require('../data/original-words.json');
for (const id in books) { const b = books[id]; const meta = window.VOCAB_BOOK_INDEX.find(x => x.id === id);
  if (id === 'ielts') {
    assert.strictEqual(b.words.length, 4958, 'ielts raw file count before days patch');
    assert.strictEqual(meta.count, 5023, 'ielts index count after days patch');
  } else {
    assert.strictEqual(b.words.length, meta.count);
  }
  const seen = new Set();
  for (const w of b.words) { assert.ok(w.word && w.meaning && (w.pos || /^nce-/.test(id)), id + ' ' + w.word); assert.ok(!seen.has(w.word), 'dup ' + w.word); seen.add(w.word); assert.ok(Array.isArray(w.examples)); if (w.examples.length && id !== 'anatomy' && !/^nce-/.test(id)) assert.ok(C.hasExample(w), 'cloze ' + w.word); } }
const core = books['ielts-toefl-core'];
for (let i = 0; i < orig.length; i++) { assert.strictEqual(core.words[i].word, orig[i].word); assert.deepStrictEqual(core.words[i].examples, orig[i].examples); }
require('../data/example-zh.js');
const zhMap = window.EXAMPLE_ZH;
for (const w of orig) {
  const raw = zhMap[w.examples[0]];
  assert.ok(raw, 'missing zh ' + w.word);
  const inner = raw.match(/\{([^{}]+)\}/);
  assert.ok(inner, 'no mask ' + w.word);
  const masked = C.maskExampleZh(raw);
  assert.ok(masked.includes('____') && !masked.includes(inner[1]) && !masked.includes('{'), 'spoiler ' + w.word + ' ' + masked);
  const full = C.revealExampleZh(raw);
  assert.ok(full.includes(inner[1]) && !full.includes('{') && !full.includes('}'));
}
assert.strictEqual(core.words.length, 2209, 'core count unchanged');
assert.strictEqual(books['ielts-toefl-full'].words.length, 12883, 'full count unchanged');
assert.deepStrictEqual(window.VOCAB_BOOK_INDEX.map(b => b.id), ['ielts-toefl-core', 'ielts-toefl-full', 'ielts', 'kaoyan', 'anatomy', 'wp-452', 'nce-1', 'nce-2', 'nce-3', 'nce-4']);
assert.deepStrictEqual(window.VOCAB_BOOK_INDEX.map(b => b.name), ['雅思托福核心词', '雅思托福全部词', '雅思专项', '考研英语', '解剖学基础词汇', 'WorldPower', '新概念第1册', '新概念第2册', '新概念第3册', '新概念第4册']);
const ielts = books.ielts, kaoyan = books.kaoyan;
assert.strictEqual(ielts.words.length, 4958, 'ielts raw file count before days patch');
assert.strictEqual(window.VOCAB_BOOK_INDEX.find(x => x.id === 'ielts').count, 5023);
assert.strictEqual(kaoyan.words.length, 5005);
assert.strictEqual(books['wp-452'].words.length, 434);
assert.strictEqual(window.VOCAB_BOOK_INDEX.find(x => x.id === 'wp-452').count, 434);
const origBy = {}; for (const o of orig) origBy[o.word] = o;
const lead = [];
for (const w of ielts.words) { if (!origBy[w.word]) break; lead.push(w); }
assert.deepStrictEqual(lead.map(w => w.word), orig.filter(o => lead.some(w => w.word === o.word)).map(o => o.word));
assert.strictEqual(lead.length, 274, 'only the ielts-tagged original words lead the book');
for (const w of lead) assert.strictEqual(w.examples[0], origBy[w.word].examples[0], 'original example first ' + w.word);
for (const w of ielts.words.slice(lead.length)) { assert.strictEqual(w.examples.length, 0); assert.ok(!origBy[w.word]); }
assert.ok(!ielts.words.some(w => w.word === 'analyse'), 'analyse has no ielts tag');
assert.ok(!ielts.words.some(w => w.word === 'concept'), 'concept is toefl-only');
assert.ok(!ielts.words.some(w => w.word === 'core'));
assert.strictEqual(ielts.words.find(w => w.word === 'approach').examples[0], origBy.approach.examples[0]);
require('../data/book-ielts-days.js');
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
applyDaysPatch(ielts);
assert.strictEqual(ielts.words.length, 5023, 'ielts count after days patch');
const ieltsSeen = new Set();
for (const w of ielts.words) {
  const k = String(w.word).toLowerCase();
  assert.ok(!ieltsSeen.has(k), 'dup after patch ' + w.word);
  ieltsSeen.add(k);
}
assert.strictEqual(ieltsSeen.size, 5023);

assert.deepStrictEqual(kaoyan.words.slice(0, 3).map(w => w.word), ['act', 'action', 'activate']);
assert.ok(!kaoyan.words.some(w => w.word === 'monday' || w.word === 'internet'));
const anatomy = books.anatomy;
assert.strictEqual(anatomy.words.length, 888);
assert.strictEqual(anatomy.description, '人体基础、恐龙专项、家畜、比较解剖、家禽、扬子鳄，共 888 词。英式拼写与音标。');
const muller = anatomy.words.find(w => w.word === 'Müllerian duct');
assert.ok(muller && muller.word.includes('ü'));
assert.strictEqual(muller.ipa, '/mjuːˈlɪəriən dʌkt/');
assert.strictEqual(muller.pos, 'n.');
assert.strictEqual(muller.meaning, '副中肾管');
assert.strictEqual(anatomy.words.find(w => w.word === 'Cretaceous').pos, 'adj./n.');
assert.strictEqual(anatomy.words.find(w => w.word === 'Jurassic').pos, 'adj./n.');
assert.strictEqual(anatomy.words.find(w => w.word === 'Cretaceous').ipa, '/krɪˈteɪʃəs/');
assert.strictEqual(anatomy.words.find(w => w.word === 'Jurassic').ipa, '/dʒʊˈræsɪk/');
let anatomyCloze = 0;
for (const w of anatomy.words) {
  assert.strictEqual(w.examples.length, 1, w.word);
  const raw = zhMap[w.examples[0]];
  assert.ok(raw, 'missing anatomy zh ' + w.word);
  assert.ok(/\{[^{}]+\}/.test(raw), 'anatomy zh blank ' + w.word);
  if (C.hasExample(w)) anatomyCloze++;
}
assert.strictEqual(anatomyCloze, 627, 'cloze matcher unchanged; multi-word and irregular forms stay on the card');
const fs = require('fs'), nodePath = require('path');
const ieltsHead = fs.readFileSync(nodePath.join(__dirname, '../data/book-ielts.js'), 'utf8').split('\n')[0];
const kyHead = fs.readFileSync(nodePath.join(__dirname, '../data/book-kaoyan.js'), 'utf8').split('\n')[0];
assert.strictEqual(ieltsHead, '// 自动生成：tools/build-books.py。来源 ECDICT(MIT)');
assert.ok(kyHead.includes('KyleBing/english-vocabulary(BSD-3)') && kyHead.includes('ECDICT(MIT)'));
const anatomyHead = fs.readFileSync(nodePath.join(__dirname, '../data/book-anatomy.js'), 'utf8').split('\n')[0];
assert.ok(anatomyHead.includes('Ariel') && anatomyHead.includes('英式拼写与音标按源表原样保留'));
for (const line of [ieltsHead, ielts.description, kyHead, kaoyan.description, anatomyHead, anatomy.description]) {
  assert.ok(!line.includes('不背') && !line.includes('新东方') && !line.includes('红宝书') && !line.includes('剑桥') && !line.includes('真题'), line);
}
assert.ok(!ieltsHead.includes('KyleBing') && !ielts.description.includes('KyleBing'));
const indexHtml = fs.readFileSync(nodePath.join(__dirname, '../index.html'), 'utf8');
const sw = fs.readFileSync(nodePath.join(__dirname, '../sw.js'), 'utf8');
assert.ok(sw.includes("const CACHE = 'dog-verb-shell-v71'"));
assert.ok(sw.includes('./app.js?v=58'));
assert.ok(sw.includes('./style.css?v=39') && sw.includes('./splash.js?v=2') && sw.includes('./data/core.js?v=2') && sw.includes('./core.js?v=36') && sw.includes('./dict-lookup.js?v=1'));
assert.ok(sw.includes("const CACHE = 'dog-verb-shell-v71'") && !sw.includes('Official Pages is at'));
assert.ok(indexHtml.includes('style.css?v=39') && indexHtml.includes('core.js?v=36') && indexHtml.includes('app.js?v=58') && indexHtml.includes('sw.js?v=61') && indexHtml.includes('sync-app.js?v=47') && indexHtml.includes('client-adapter.js?v=43'));
assert.ok(!indexHtml.includes('style.css?v=31') && !indexHtml.includes('core.js?v=31') && !indexHtml.includes('app.js?v=35') && !indexHtml.includes('sw.js?v=36'));
assert.ok(indexHtml.includes('data/senses.js?v=32') && sw.includes('./data/senses.js?v=32'));
assert.ok(indexHtml.includes('data/core.js?v=2') && indexHtml.indexOf('data/senses.js?v=32') < indexHtml.indexOf('data/core.js?v=2') && indexHtml.indexOf('data/core.js?v=2') < indexHtml.indexOf('core.js?v=36'));
assert.ok(indexHtml.includes('data/books-index.js?v=44') && sw.includes('./data/books-index.js?v=44'));
assert.ok(indexHtml.includes('data/notice.js?v=48') && sw.includes('./data/notice.js?v=48'));
assert.ok(indexHtml.indexOf('data/notice.js?v=48') < indexHtml.indexOf('app.js?v=58'));
assert.ok(indexHtml.includes('data/book-ielts-days.js?v=1'));
assert.ok(indexHtml.indexOf('data/books-index.js?v=44') < indexHtml.indexOf('data/book-ielts-days.js?v=1') && indexHtml.indexOf('data/book-ielts-days.js?v=1') < indexHtml.indexOf('app.js?v=58'));
global.window = global.window || {};
require('../data/notice.js');
assert.strictEqual(window.DV_NOTICE.version, '8.0');
assert.notStrictEqual(window.DV_NOTICE.version, '7.0.1');
assert.strictEqual(window.DV_NOTICE.body[0], '尊敬的内测用户，');
assert.strictEqual(window.DV_NOTICE.body[1], '您好');
assert.ok(window.DV_NOTICE.body[2].includes('V8.0') && window.DV_NOTICE.body[2].includes('修复两处') && !window.DV_NOTICE.body[2].includes('修复三处'));
// renderNotice strips /^([NF])([0-9]+)/ and inserts "N1: " itself, so the stored line has no colon and no space after the marker.
const noticeVisible = [
  '尊敬的内测用户，',
  '您好',
  '本周版本更新至 V8.0，本次更新三处、修复两处：',
  'N1: 新增中英搜索，首页搜索框英文、中文都能搜。搜英文词先看简明中文释义，再看核心象义和双语例句，例句里的目标词会高亮；词书里没有的词也能查到，英文释义和维基百科介绍直接显示，可一键加入生词本、跳转牛津和柯林斯看全文。搜中文会列出对应的英文词，点进去就是详情',
  'N2: 新增“核心象义”卡片：给单词配一个画面场景，把几个意思装进同一个画面里记，比如 remind 是“闹钟响了，把忘掉的事拉回脑子里”；考试重点义项标红。第一批已经上线，之后每天都会新增',
  'N3: 新词卡片原声播放 3 次，学新词时听清发音再记',
  'F1: 修复电脑端与手机端同步问题，学习进度两边自动一致，不用再手动同步',
  'F2: 例句下面逐词硬翻的假中文已去掉，没有现成译文的例句只显示英文，不再误导',
  '诚邀您开启今日学习并参与测试，验证功能与效果。',
  '有问题或者想要什么新功能，欢迎回邮件：putao0130@gmail.com 告诉我们。',
  '祝背词愉快！🐾'
];
function noticeRenderText(para) {
  const item = /^([NF])([0-9]+)/.exec(para);
  if (!item) return para;
  return item[1] + item[2] + ': ' + para.slice(item[0].length);
}
assert.deepStrictEqual(window.DV_NOTICE.body.map(noticeRenderText), noticeVisible);
for (const prefix of ['N1', 'N2', 'N3', 'F1', 'F2']) {
  const line = window.DV_NOTICE.body.find(l => l.startsWith(prefix));
  assert.ok(line && !line.startsWith(prefix + ':') && !line.startsWith(prefix + ' '), prefix);
}
assert.ok(window.DV_NOTICE.body[4].includes('\u201c核心象义\u201d') && window.DV_NOTICE.body[4].includes('\u201c闹钟响了，把忘掉的事拉回脑子里\u201d'));
assert.ok(!window.DV_NOTICE.body.some(l => l.startsWith('F3')));
assert.strictEqual(window.DV_NOTICE.tag, '内测版本 V8.0');
assert.strictEqual(window.DV_NOTICE.title, '本周内测版本已更新');
assert.deepStrictEqual(window.DV_NOTICE.sign, ['伟大的开发者']);
assert.strictEqual(window.DV_NOTICE.body.length, 11);
assert.strictEqual(window.DV_NOTICE.time, '2026年12月11日 11:19');
assert.strictEqual(window.DV_NOTICE.mail, 'putao0130@gmail.com');

assert.ok(!indexHtml.includes('?v=29') && !sw.includes('?v=29') && !sw.includes('shell-v29'));
assert.ok(!indexHtml.includes('?v=28') && !sw.includes('?v=28') && !sw.includes('shell-v28'));
assert.ok(!indexHtml.includes('?v=27') && !sw.includes('?v=27') && !sw.includes('shell-v27'));
assert.ok(!indexHtml.includes('?v=26') && !sw.includes('?v=26') && !sw.includes('shell-v26'));
assert.ok(!indexHtml.includes('?v=25') && !sw.includes('?v=25') && !sw.includes('shell-v25'));
assert.ok(!indexHtml.includes('?v=24') && !sw.includes('?v=24') && !sw.includes('shell-v24'));
assert.ok(sw.includes('./data/book-ielts.js') && sw.includes('./data/book-ielts-days.js?v=1') && sw.includes('./data/book-kaoyan.js') && sw.includes('./data/book-anatomy.js'));
assert.ok(indexHtml.includes('data/example-zh.js?v=31') && indexHtml.includes('data/t2s.js?v=22'));
assert.ok(sw.includes('example-zh.js?v=31') && sw.includes('t2s.js?v=22') && sw.includes('logo-doubao-2048.png?v=22'));
assert.ok(indexHtml.includes('data/etymology.js?v=31') && sw.includes('etymology.js?v=31'));
assert.ok(sw.includes('./assets/fonts/nunito-wght.woff2?v=32') && sw.includes('./assets/fonts/lxgw-wenkai-regular.woff2?v=32') && sw.includes('./assets/fonts/lxgw-wenkai-medium.woff2?v=32'));
assert.ok(sw.includes('inria-serif-italic.woff2?v=22') && sw.includes('noto-serif-sc-regular.woff2?v=22'));
assert.ok(indexHtml.includes('install-v18/apple-180.png?v=18') && sw.includes('install-v18/icon-512.png?v=18') && sw.includes('manifest.webmanifest?v=18'));
assert.ok(!indexHtml.includes('?v=23') && !sw.includes('?v=23') && !sw.includes('shell-v23'));
const appJs = fs.readFileSync(nodePath.join(__dirname, '../app.js'), 'utf8');
assert.ok(appJs.includes("k: '学习第'") && appJs.includes("k: '今日新学'") && appJs.includes("k: '今日复习'"));
assert.ok(appJs.includes('wallabi-beach.jpg?v=22') && appJs.includes('logo-doubao-2048.png?v=22'));
assert.ok(appJs.includes('kubota-garden-seattle.jpg?v=22') && appJs.includes('lyon-riverside-terrace.jpg?v=22'));
assert.ok(appJs.includes("const PET_SRC = ['assets/dog-s0.png?v=45','assets/dog-s1.png?v=45','assets/dog-s2.png?v=45','assets/dog-s3.png?v=45']") && appJs.includes('PET_SRC[st]') && appJs.includes('150 + fi.st * 35') && !appJs.includes('dog-mascot.png'));
assert.strictEqual((appJs.match(/dog-mascot-transparent/g) || []).length, 1);
assert.ok(!appJs.includes('?v=28') && !appJs.includes('?v=27') && !appJs.includes('?v=26') && !appJs.includes('?v=25'));
assert.strictEqual(C.coreOf('credit'), null);
assert.strictEqual(C.coreOf(''), null);
assert.strictEqual(C.coreOf(null), null);
assert.strictEqual(C.coreOf('Credit', { credit: { emoji: '🎫', scene: '票' } }).emoji, '🎫');
assert.strictEqual(C.coreOf('analyse', { credit: { emoji: '🎫', scene: '票' } }), null);
assert.strictEqual(C.coreOf('credit', { credit: { emoji: '🎫' } }), null);
console.log('core tests passed;', Object.entries(books).map(([k, b]) => k + '=' + b.words.length).join(', '), '; mastered after', path.length, 'Good reviews');
