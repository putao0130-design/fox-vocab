// Legacy preview and learning-event fold for optional account sync.
// Preview never writes. Differing values become conflicts and are not overwritten.
// Live events apply once per stable id. A repeated id does not add counts again.
import { randomId } from './account-id.mjs';

export function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

export function canonical(value) {
  if (value === undefined) return 'null';
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(function (key) {
      return JSON.stringify(key) + ':' + canonical(value[key]);
    }).join(',') + '}';
  }
  return JSON.stringify(value);
}

export function count(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

export function emptyLearning() {
  return { cards: {}, extras: {}, books: {}, days: {}, conflicts: [], appliedIds: [] };
}

export function stripAccountFields(event) {
  const next = clone(event) || {};
  delete next.userId;
  delete next.accountId;
  delete next.user_id;
  delete next.account_id;
  return next;
}

export async function migrationIdFor(snapshot) {
  const text = canonical(snapshot == null ? null : snapshot);
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const hex = Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  return 'legacy:' + hex;
}

function dayRow(raw) {
  return {
    new: count(raw && raw.new),
    review: count(raw && raw.review),
    correct: count(raw && raw.correct),
    wrong: count(raw && raw.wrong)
  };
}

function addDay(days, day, delta) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return;
  const cur = days[day] || { new: 0, review: 0, correct: 0, wrong: 0 };
  days[day] = {
    new: cur.new + count(delta && delta.new),
    review: cur.review + count(delta && delta.review),
    correct: cur.correct + count(delta && delta.correct),
    wrong: cur.wrong + count(delta && delta.wrong)
  };
}

function cardText(card) {
  const c = card || {};
  const due = c.due ? new Date(c.due).toISOString().slice(0, 10) : '未排期';
  return '到期 ' + due + ' · 复习 ' + count(c.reps) + ' 次';
}

function fillGaps(state, imported) {
  const bag = imported || {};
  (bag.cards || []).forEach(function (item) {
    if (!item || !item.bookId || !item.word || !item.card) return;
    const key = item.bookId + '\n' + item.word;
    if (!state.cards[key]) state.cards[key] = { bookId: item.bookId, word: item.word, card: clone(item.card) };
  });
  (bag.extras || []).forEach(function (item) {
    if (!item || !item.bookId || !item.entry || !item.entry.word) return;
    const key = item.bookId + '\n' + item.entry.word;
    if (!state.extras[key]) state.extras[key] = { bookId: item.bookId, entry: clone(item.entry) };
  });
  (bag.books || []).forEach(function (book) {
    if (!book || !book.id || state.books[book.id]) return;
    state.books[book.id] = clone(book);
  });
  (bag.days || []).forEach(function (row) {
    if (!row || !row.day || state.days[row.day]) return;
    state.days[row.day] = dayRow(row);
  });
}

export function applyLearningEvent(state, event) {
  const ev = stripAccountFields(event);
  if (!ev || typeof ev.id !== 'string' || !ev.id) return state || emptyLearning();
  const base = state || emptyLearning();
  if ((base.appliedIds || []).indexOf(ev.id) >= 0) return base;
  const next = clone(base);
  if (!next.cards) next.cards = {};
  if (!next.extras) next.extras = {};
  if (!next.books) next.books = {};
  if (!next.days) next.days = {};
  if (!Array.isArray(next.conflicts)) next.conflicts = [];
  if (!Array.isArray(next.appliedIds)) next.appliedIds = [];
  next.appliedIds.push(ev.id);
  if (ev.type === 'card' && ev.bookId && ev.word && ev.card && typeof ev.card === 'object') {
    next.cards[ev.bookId + '\n' + ev.word] = { bookId: ev.bookId, word: ev.word, card: clone(ev.card) };
  } else if (ev.type === 'extra' && ev.bookId && ev.entry && ev.entry.word) {
    next.extras[ev.bookId + '\n' + ev.entry.word] = { bookId: ev.bookId, entry: clone(ev.entry) };
  } else if (ev.type === 'custom-book' && ev.book && ev.book.id) {
    next.books[ev.book.id] = clone(ev.book);
  } else if (ev.type === 'study-day') {
    addDay(next.days, ev.day, ev);
  } else if (ev.type === 'legacy-bind') {
    fillGaps(next, ev.imported);
    (ev.conflicts || []).forEach(function (row) { next.conflicts.push(clone(row)); });
  }
  return next;
}

export function projectEvents(events) {
  let state = emptyLearning();
  (events || []).forEach(function (event) { state = applyLearningEvent(state, event); });
  return state;
}

function snapshotCards(snapshot) {
  const out = {};
  const books = (snapshot && snapshot.books) || {};
  Object.keys(books).forEach(function (bookId) {
    const cards = (books[bookId] && books[bookId].cards) || {};
    Object.keys(cards).forEach(function (word) { out[bookId + '\n' + word] = cards[word]; });
  });
  return out;
}

function snapshotExtras(snapshot) {
  const out = {};
  const books = (snapshot && snapshot.books) || {};
  Object.keys(books).forEach(function (bookId) {
    const list = (books[bookId] && books[bookId].extra) || [];
    list.forEach(function (entry) {
      if (entry && entry.word) out[bookId + '\n' + entry.word] = entry;
    });
  });
  return out;
}

function snapshotBooks(snapshot) {
  const out = {};
  ((snapshot && snapshot.customBooks) || []).forEach(function (book) {
    if (book && book.id) out[book.id] = book;
  });
  return out;
}

function bookSig(book) {
  const words = ((book && book.words) || []).map(function (entry) { return entry && entry.word; }).filter(Boolean).sort();
  return canonical({ name: (book && book.name) || '', words: words });
}

function bookText(book) {
  const words = ((book && book.words) || []).filter(function (entry) { return entry && entry.word; });
  return (book && book.name ? book.name : '未命名') + ' · ' + words.length + ' 个词';
}

function dayText(row) {
  const d = dayRow(row);
  return '新词 ' + d.new + ' · 复习 ' + d.review + ' · 对 ' + d.correct + ' · 错 ' + d.wrong;
}

function extraText(entry) {
  return (entry && (entry.meaning || entry.gloss || entry.word)) || '';
}

export function buildLegacyPlan(snapshot, learning) {
  const localCards = snapshotCards(snapshot);
  const accountCards = {};
  Object.keys((learning && learning.cards) || {}).forEach(function (key) {
    accountCards[key] = learning.cards[key].card;
  });
  const localExtras = snapshotExtras(snapshot);
  const accountExtras = {};
  Object.keys((learning && learning.extras) || {}).forEach(function (key) {
    accountExtras[key] = learning.extras[key].entry;
  });
  const localBooks = snapshotBooks(snapshot);
  const accountBooks = (learning && learning.books) || {};
  const localDays = (snapshot && snapshot.days) || {};
  const accountDays = (learning && learning.days) || {};
  const conflicts = [];
  const imported = { cards: [], extras: [], books: [], days: [] };

  const cardKeys = {};
  Object.keys(localCards).forEach(function (key) { cardKeys[key] = 1; });
  Object.keys(accountCards).forEach(function (key) { cardKeys[key] = 1; });
  let sameCards = 0;
  let onlyLocalCards = 0;
  let onlyAccountCards = 0;
  let cardConflicts = 0;
  Object.keys(cardKeys).sort().forEach(function (key) {
    const local = localCards[key];
    const account = accountCards[key];
    const parts = key.split('\n');
    const bookId = parts[0];
    const word = parts.slice(1).join('\n');
    if (local && account && canonical(local) === canonical(account)) { sameCards += 1; return; }
    if (local && account) {
      cardConflicts += 1;
      conflicts.push({
        area: '复习计划', key: word, bookId: bookId,
        local: clone(local), account: clone(account),
        localText: cardText(local), accountText: cardText(account)
      });
      return;
    }
    if (local) {
      onlyLocalCards += 1;
      imported.cards.push({ bookId: bookId, word: word, card: clone(local) });
      return;
    }
    onlyAccountCards += 1;
  });

  const extraKeys = {};
  Object.keys(localExtras).forEach(function (key) { extraKeys[key] = 1; });
  Object.keys(accountExtras).forEach(function (key) { extraKeys[key] = 1; });
  let extraConflicts = 0;
  let onlyLocalExtras = 0;
  Object.keys(extraKeys).sort().forEach(function (key) {
    const local = localExtras[key];
    const account = accountExtras[key];
    const parts = key.split('\n');
    const bookId = parts[0];
    const word = parts.slice(1).join('\n');
    if (local && account && canonical(local) === canonical(account)) return;
    if (local && account) {
      extraConflicts += 1;
      conflicts.push({
        area: '生词', key: word, bookId: bookId,
        local: clone(local), account: clone(account),
        localText: extraText(local), accountText: extraText(account)
      });
      return;
    }
    if (local) {
      onlyLocalExtras += 1;
      imported.extras.push({ bookId: bookId, entry: clone(local) });
    }
  });

  const bookIds = {};
  Object.keys(localBooks).forEach(function (id) { bookIds[id] = 1; });
  Object.keys(accountBooks).forEach(function (id) { bookIds[id] = 1; });
  let bookConflicts = 0;
  let onlyLocalBooks = 0;
  Object.keys(bookIds).sort().forEach(function (id) {
    const local = localBooks[id];
    const account = accountBooks[id];
    if (local && account && bookSig(local) === bookSig(account)) return;
    if (local && account) {
      bookConflicts += 1;
      conflicts.push({
        area: '自建词书', key: (local.name || account.name || id), bookId: id,
        local: clone(local), account: clone(account),
        localText: bookText(local), accountText: bookText(account)
      });
      return;
    }
    if (local) {
      onlyLocalBooks += 1;
      imported.books.push(clone(local));
    }
  });

  const dayKeys = {};
  Object.keys(localDays).forEach(function (day) { if (/^\d{4}-\d{2}-\d{2}$/.test(day)) dayKeys[day] = 1; });
  Object.keys(accountDays).forEach(function (day) { if (/^\d{4}-\d{2}-\d{2}$/.test(day)) dayKeys[day] = 1; });
  let dayConflicts = 0;
  let onlyLocalDays = 0;
  Object.keys(dayKeys).sort().forEach(function (day) {
    const local = localDays[day];
    const account = accountDays[day];
    if (local && account && canonical(dayRow(local)) === canonical(dayRow(account))) return;
    if (local && account) {
      dayConflicts += 1;
      conflicts.push({
        area: '每日记录', key: day,
        local: dayRow(local), account: dayRow(account),
        localText: dayText(local), accountText: dayText(account)
      });
      return;
    }
    if (local) {
      onlyLocalDays += 1;
      const row = dayRow(local);
      row.day = day;
      imported.days.push(row);
    }
  });

  return {
    wrote: false,
    summary: {
      words: {
        local: Object.keys(localCards).length,
        account: Object.keys(accountCards).length,
        same: sameCards,
        onlyLocal: onlyLocalCards,
        onlyAccount: onlyAccountCards,
        conflicts: cardConflicts
      },
      schedule: { conflicts: cardConflicts },
      newWords: {
        local: Object.keys(localExtras).length,
        account: Object.keys(accountExtras).length,
        onlyLocal: onlyLocalExtras,
        conflicts: extraConflicts
      },
      customBooks: {
        local: Object.keys(localBooks).length,
        account: Object.keys(accountBooks).length,
        onlyLocal: onlyLocalBooks,
        conflicts: bookConflicts
      },
      days: {
        local: Object.keys(localDays).filter(function (day) { return /^\d{4}-\d{2}-\d{2}$/.test(day); }).length,
        account: Object.keys(accountDays).length,
        onlyLocal: onlyLocalDays,
        conflicts: dayConflicts
      }
    },
    conflicts: conflicts,
    imported: imported
  };
}

export function mergeLearningIntoState(local, learning) {
  const next = clone(local || { v: 2, books: {}, customBooks: [], days: {} });
  next.books = next.books || {};
  next.customBooks = Array.isArray(next.customBooks) ? next.customBooks.slice() : [];
  next.days = next.days || {};
  Object.keys((learning && learning.cards) || {}).forEach(function (key) {
    const item = learning.cards[key];
    if (!item || !item.bookId || !item.word) return;
    const book = next.books[item.bookId] || { cards: {}, sentences: {}, extra: [], today: [] };
    book.cards = book.cards || {};
    if (!book.cards[item.word]) book.cards[item.word] = clone(item.card);
    if (!Array.isArray(book.extra)) book.extra = [];
    next.books[item.bookId] = book;
  });
  Object.keys((learning && learning.extras) || {}).forEach(function (key) {
    const item = learning.extras[key];
    if (!item || !item.entry || !item.entry.word) return;
    const book = next.books[item.bookId] || { cards: {}, sentences: {}, extra: [], today: [] };
    if (!Array.isArray(book.extra)) book.extra = [];
    if (!book.extra.some(function (entry) { return entry && entry.word === item.entry.word; })) book.extra.push(clone(item.entry));
    next.books[item.bookId] = book;
  });
  const haveBooks = {};
  next.customBooks.forEach(function (book) { if (book && book.id) haveBooks[book.id] = 1; });
  Object.keys((learning && learning.books) || {}).forEach(function (id) {
    if (!haveBooks[id]) next.customBooks.push(clone(learning.books[id]));
  });
  Object.keys((learning && learning.days) || {}).forEach(function (day) {
    if (!next.days[day]) next.days[day] = clone(learning.days[day]);
  });
  return next;
}

export function captureDelta(before, after, newId) {
  const events = [];
  const id = typeof newId === 'function' ? newId : function () { return randomId(); };
  const prevCards = snapshotCards(before || {});
  const nextCards = snapshotCards(after || {});
  Object.keys(nextCards).sort().forEach(function (key) {
    if (prevCards[key] && canonical(prevCards[key]) === canonical(nextCards[key])) return;
    const parts = key.split('\n');
    events.push({
      id: id(), type: 'card', bookId: parts[0], word: parts.slice(1).join('\n'), card: clone(nextCards[key])
    });
  });
  const prevExtras = snapshotExtras(before || {});
  const nextExtras = snapshotExtras(after || {});
  Object.keys(nextExtras).sort().forEach(function (key) {
    if (prevExtras[key] && canonical(prevExtras[key]) === canonical(nextExtras[key])) return;
    if (!prevExtras[key]) {
      const parts = key.split('\n');
      events.push({ id: id(), type: 'extra', bookId: parts[0], entry: clone(nextExtras[key]) });
    }
  });
  const prevBooks = snapshotBooks(before || {});
  const nextBooks = snapshotBooks(after || {});
  Object.keys(nextBooks).sort().forEach(function (bookId) {
    if (!prevBooks[bookId]) events.push({ id: id(), type: 'custom-book', book: clone(nextBooks[bookId]) });
  });
  const prevDays = (before && before.days) || {};
  const nextDays = (after && after.days) || {};
  const days = {};
  Object.keys(prevDays).forEach(function (day) { days[day] = 1; });
  Object.keys(nextDays).forEach(function (day) { days[day] = 1; });
  Object.keys(days).sort().forEach(function (day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    const left = dayRow(prevDays[day]);
    const right = dayRow(nextDays[day]);
    const delta = {
      new: Math.max(0, right.new - left.new),
      review: Math.max(0, right.review - left.review),
      correct: Math.max(0, right.correct - left.correct),
      wrong: Math.max(0, right.wrong - left.wrong)
    };
    if (delta.new || delta.review || delta.correct || delta.wrong) {
      events.push({
        id: id(), type: 'study-day', day: day,
        new: delta.new, review: delta.review, correct: delta.correct, wrong: delta.wrong
      });
    }
  });
  return events;
}
