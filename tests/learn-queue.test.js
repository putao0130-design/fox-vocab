// 学新词本轮队列。node tests/learn-queue.test.js
const assert = require('assert');
const Q = require('../app.js');

function words(n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(String.fromCharCode(97 + i));
  return out;
}
function names(round) { return round.queue.map(item => item.word); }
function grade(round, rating, rng, now) {
  return Q.grade(round, { rating: rating, now: now == null ? 0 : now }, rng || (() => 0));
}
function indexOf(round, word) {
  return round.queue.findIndex(item => item.word === word);
}

// 词书原序。创建阶段不洗牌，也不用随机数。
{
  const round = Q.create(['analyse', 'approach', 'area', 'assume'], 0);
  assert.deepStrictEqual(names(round), ['analyse', 'approach', 'area', 'assume']);
  assert.ok(round.queue.every(item => item.kind === 'intro' && item.streak === 0 && !item.parked));
  const easy = grade(round, Q.EASY, () => { throw new Error('简单不应使用随机数'); });
  assert.strictEqual(easy.event.type, 'graduate');
  assert.deepStrictEqual(names(easy.round), ['approach', 'area', 'assume']);
  const good = Q.grade(round, { rating: Q.GOOD, now: 0 }, () => { throw new Error('记得插入队尾不应使用随机数'); });
  assert.strictEqual(good.event.kind, 'confirm');
  assert.deepStrictEqual(names(good.round), ['approach', 'area', 'assume', 'analyse']);
  assert.strictEqual(good.round.queue[3].kind, 'confirm');
}

// 忘了：随机落在后面第 2–5 张，其它新词的相对顺序不变。
{
  const expectAt = { 0: 2, 0.25: 3, 0.5: 4, 0.999: 5 };
  Object.keys(expectAt).forEach(key => {
    const u = +key;
    const out = grade(Q.create(words(10), 0), Q.AGAIN, () => u);
    const idx = indexOf(out.round, 'a');
    assert.strictEqual(idx, expectAt[key], 'rng ' + u + ' → ' + idx);
    assert.ok(idx >= 2 && idx <= 5);
    assert.strictEqual(out.round.queue[idx].kind, 'repeat');
    assert.strictEqual(out.round.queue[idx].streak, 1);
    assert.deepStrictEqual(names(out.round).filter(w => w !== 'a'), words(10).slice(1));
  });
}

// 两次出现之间至少隔 2 张。随机点落在 0 也会被抬到 2；不够两张时放到队尾，不空转。
{
  const out = Q.grade(Q.create(words(8), 0), { rating: Q.HARD, now: 1000 }, () => 0);
  const idx = indexOf(out.round, 'a');
  assert.ok(idx >= Q.MIN_GAP, 'min gap ' + idx);
  assert.notStrictEqual(out.round.queue[0].word, 'a');
  assert.notStrictEqual(out.round.queue[1].word, 'a');
  const short = Q.create(['a', 'b'], 0);
  const placed = grade(short, Q.AGAIN, () => 0);
  assert.deepStrictEqual(names(placed.round), ['b', 'a']);
  let round = Q.create(['solo'], 0);
  let steps = 0;
  while (round.queue.length && steps < 10) {
    const front = round.queue[0];
    const action = front.kind === 'confirm' ? { correct: false, now: steps } : { rating: Q.AGAIN, now: steps };
    round = Q.grade(round, action, () => 0).round;
    steps++;
  }
  assert.strictEqual(round.queue.length, 0, 'single word does not loop');
  assert.ok(steps < 10);
}

// 难：按平均用时估计 5–8 分钟后的位置。没有用时样本时按 20 秒一张。
// 20 张、rng=0 → 5 分钟 / 20 秒 = 下标 15。rng=1 → 8 分钟，超出则夹到队尾，不越过本轮。
{
  assert.strictEqual(Q.DEFAULT_CARD_MS, 20000);
  const early = grade(Q.create(words(20), 0), Q.HARD, () => 0);
  assert.strictEqual(indexOf(early.round, 'a'), 15, names(early.round).join(','));
  const late = grade(Q.create(words(20), 0), Q.HARD, () => 1);
  assert.strictEqual(indexOf(late.round, 'a'), late.round.queue.length - 1);
  assert.ok(indexOf(late.round, 'a') < late.round.queue.length);
  // 剩余队列估时不足 5 分钟：在剩余队列里随机，再遵守最小间隔，仍不超出队尾。
  const fast = Q.grade(Q.create(words(8), 0), { rating: Q.HARD, now: 1000 }, () => 0.5);
  const fastIdx = indexOf(fast.round, 'a');
  assert.ok(fastIdx >= 2 && fastIdx < fast.round.queue.length, 'short round idx ' + fastIdx);
  const fastEnd = Q.grade(Q.create(words(8), 0), { rating: Q.HARD, now: 1000 }, () => 1);
  assert.strictEqual(indexOf(fastEnd.round, 'a'), fastEnd.round.queue.length - 1);
}

// 记得：队尾确认。答对移出并按「记得」毕业；答错按忘了重新插入。
{
  let round = Q.create(words(6), 0);
  round = grade(round, Q.GOOD).round;
  assert.strictEqual(round.queue[round.queue.length - 1].kind, 'confirm');
  assert.strictEqual(round.queue[round.queue.length - 1].word, 'a');
  // 把确认留在队首，后面仍有其它词，才能看出答错后的间隔。
  for (let i = 0; i < 3; i++) round = grade(round, Q.AGAIN, () => 1).round;
  while (round.queue[0].kind !== 'confirm') round = grade(round, Q.EASY).round;
  assert.strictEqual(round.queue[0].word, 'a');
  assert.ok(round.queue.length > 3, names(round).join(','));
  const wrong = Q.grade(round, { correct: false, now: 1 }, () => 0);
  const wrongIdx = indexOf(wrong.round, 'a');
  assert.ok(wrongIdx >= 2 && wrongIdx <= 5, 'wrong confirm reinterleaved at ' + wrongIdx + ' ' + names(wrong.round).join(','));
  assert.strictEqual(wrong.round.queue[wrongIdx].kind, 'repeat');
  assert.strictEqual(wrong.round.queue[wrongIdx].streak, 1);
  const right = Q.grade(round, { correct: true, now: 1 }, () => { throw new Error('答对不应使用随机数'); });
  assert.strictEqual(right.event.type, 'graduate');
  assert.strictEqual(right.event.rating, Q.GOOD);
  assert.strictEqual(right.event.reason, 'confirm');
  assert.ok(!names(right.round).includes('a'));
}

// 连续忘了 3 次：第三次放到本轮队尾，而不是再隔 2 张。
{
  let round = Q.create(words(8), 0);
  let parked = null;
  for (let n = 0; n < 3; n++) {
    assert.strictEqual(round.queue[0].word, 'a');
    const out = grade(round, Q.AGAIN, () => 0);
    round = out.round;
    if (n === 2) parked = round;
    else while (round.queue[0].word !== 'a') round = grade(round, Q.EASY).round;
  }
  assert.ok(parked.queue[parked.queue.length - 1].parked);
  assert.strictEqual(parked.queue[parked.queue.length - 1].word, 'a');
  assert.strictEqual(parked.queue[parked.queue.length - 1].streak, 3);
  assert.notStrictEqual(indexOf(parked, 'a'), 2);
  // 队尾这张再忘了：移出，不再插回。
  while (parked.queue[0].word !== 'a') parked = grade(parked, Q.EASY).round;
  const done = grade(parked, Q.AGAIN, () => 0);
  assert.strictEqual(done.event.type, 'graduate');
  assert.strictEqual(done.event.reason, 'parked');
  assert.ok(!names(done.round).includes('a'));
}

// 只按忘了、只按难、记得却确认失败，本轮都会结束。
function drain(list, rating) {
  let round = Q.create(list, 0);
  let steps = 0;
  const limit = list.length * 40 + 5;
  while (round.queue.length) {
    const front = round.queue[0];
    const action = front.kind === 'confirm' ? { correct: false, now: steps } : { rating: rating, now: steps * 1000 };
    const out = Q.grade(round, action, () => 0.3);
    assert.notStrictEqual(out.round, round, 'grade returns a new round');
    round = out.round;
    steps++;
    assert.ok(steps <= limit, list.join(',') + ' rating ' + rating + ' still ' + names(round).join(','));
  }
  return steps;
}
assert.ok(drain(words(6), Q.AGAIN) > 0);
assert.ok(drain(words(10), Q.HARD) > 0);
assert.ok(drain(words(8), Q.GOOD) > 0);
assert.ok(drain(['solo'], Q.AGAIN) > 0);
assert.ok(drain(['solo'], Q.HARD) > 0);

console.log('learn-queue tests ok');
