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
  assert.deepStrictEqual(names(placed.round), ['b', 'a'], 'one other card: largest gap is the end');
  const alone = grade(Q.create(['solo'], 0), Q.AGAIN, () => 0);
  assert.strictEqual(alone.event.type, 'schedule');
  assert.deepStrictEqual(names(alone.round), ['solo'], 'no other card: still show it, gap 0');
  assert.strictEqual(alone.round.queue[0].kind, 'repeat');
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
  // 队尾这张再忘了：仍留在队尾，不提前移出。
  const before = parked.queue.length;
  while (parked.queue[0].word !== 'a') parked = grade(parked, Q.EASY).round;
  const again = grade(parked, Q.AGAIN, () => 0);
  assert.strictEqual(again.event.type, 'schedule');
  assert.ok(names(again.round).includes('a'));
  assert.strictEqual(again.round.queue[again.round.queue.length - 1].word, 'a');
  assert.ok(before >= 1);
}

// B1：最后一张打「记得」时，前面没有 2 张可隔，跳过确认，直接算通过。
{
  let round = Q.create(['a', 'b', 'c'], 0);
  round = grade(round, Q.EASY).round;
  round = grade(round, Q.EASY).round;
  assert.deepStrictEqual(names(round), ['c']);
  const out = Q.grade(round, { rating: Q.GOOD, now: 0 }, () => { throw new Error('跳过确认不应使用随机数'); });
  assert.strictEqual(out.event.type, 'graduate');
  assert.strictEqual(out.event.reason, 'confirm');
  assert.strictEqual(out.event.rating, Q.GOOD);
  assert.deepStrictEqual(names(out.round), []);
  let one = Q.create(['a', 'b'], 0);
  one = grade(one, Q.EASY).round;
  const skipped = grade(one, Q.GOOD);
  assert.strictEqual(skipped.event.type, 'graduate');
  assert.deepStrictEqual(names(skipped.round), []);
}

// 这些情况以前会把词提前移出本轮，现在都留在队尾。
{
  const lastHard = grade(Q.create(['only'], 0), Q.HARD, () => 0);
  assert.strictEqual(lastHard.event.type, 'schedule');
  assert.deepStrictEqual(names(lastHard.round), ['only']);
  assert.strictEqual(lastHard.round.queue[0].kind, 'repeat');

  let confirm = Q.create(['a', 'b', 'c', 'd'], 0);
  confirm = grade(confirm, Q.GOOD).round;
  while (confirm.queue[0].kind !== 'confirm') confirm = grade(confirm, Q.EASY).round;
  assert.strictEqual(confirm.queue.length, 1, names(confirm).join(','));
  const wrongLast = Q.grade(confirm, { correct: false, now: 1 }, () => 0);
  assert.strictEqual(wrongLast.event.type, 'schedule');
  assert.deepStrictEqual(names(wrongLast.round), ['a']);
  assert.strictEqual(wrongLast.round.queue[0].kind, 'repeat');

  let round = Q.create(['a', 'b', 'c'], 0);
  let hardHits = 0;
  for (let steps = 0; hardHits < 10 && steps < 40; steps++) {
    assert.ok(names(round).includes('a'), '难 超过 8 次仍在本轮 ' + names(round).join(','));
    if (round.queue[0].word === 'a') hardHits++;
    round = grade(round, Q.HARD, () => 0).round;
  }
  assert.ok(hardHits >= 10);
  assert.ok(names(round).includes('a'));
}

// 用户最终答对时本轮结束。调度函数本身不循环。
{
  function untilClear(list, rating) {
    let round = Q.create(list, 0);
    let steps = 0;
    while (round.queue.length) {
      const front = round.queue[0];
      const action = front.kind === 'confirm' ? { correct: true, now: steps } : { rating: rating, now: steps };
      const out = Q.grade(round, action, () => 0);
      assert.notStrictEqual(out.round, round);
      round = out.round;
      steps++;
      assert.ok(steps <= list.length * 3, names(round).join(','));
    }
    return steps;
  }
  assert.strictEqual(untilClear(words(6), Q.EASY), 6);
  assert.ok(untilClear(words(6), Q.GOOD) <= 12);
  assert.ok(untilClear(['solo'], Q.GOOD) === 1);
}

console.log('learn-queue tests ok');
