/* 查词：先在词书列表里挑释义最全的一条，没有再查离线 ECDICT 分片。分片是按单词排序的 [word, ipa, pos, meaning]。 */
(function (root) {
  'use strict';
  var OFFLINE_NOTE = '离线时只能查词书里和已缓存的词';

  function normWord(s) {
    return String(s == null ? '' : s).trim().toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ');
  }

  function richness(w) {
    if (!w || typeof w !== 'object') return -1;
    var score = 0;
    if (Array.isArray(w.senses) && w.senses.length) score += 4;
    if (w.affix) score += 2;
    if (Array.isArray(w.examples) && w.examples.some(function (e) { return !!e; })) score += 1;
    return score;
  }

  function bestBookHit(word, lists) {
    var key = normWord(word);
    if (!key) return null;
    var best = null, score = -1, i, j, list, w, sc;
    lists = lists || [];
    for (i = 0; i < lists.length; i++) {
      list = lists[i] || [];
      for (j = 0; j < list.length; j++) {
        w = list[j];
        if (!w || normWord(w.word) !== key) continue;
        sc = richness(w);
        if (sc > score) { best = w; score = sc; }
      }
    }
    return best;
  }

  function shardKey(word) {
    var c = normWord(word).charAt(0);
    return c >= 'a' && c <= 'z' ? c : '';
  }

  function lowerBound(rows, prefix) {
    var lo = 0, hi = rows.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (rows[mid][0] < prefix) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function shardFind(rows, word) {
    if (!rows || !rows.length) return null;
    var key = normWord(word);
    var i = lowerBound(rows, key);
    if (i < rows.length && rows[i][0] === key) return rows[i];
    return null;
  }

  function shardPrefix(rows, prefix, limit) {
    var out = [], p, i;
    if (!rows || !rows.length) return out;
    p = normWord(prefix);
    if (!p) return out;
    limit = limit || 8;
    i = lowerBound(rows, p);
    for (; i < rows.length && out.length < limit; i++) {
      if (rows[i][0].indexOf(p) !== 0) break;
      out.push(rows[i]);
    }
    return out;
  }

  function toEntry(row) {
    return { word: row[0], ipa: row[1] || '', pos: row[2] || '', meaning: row[3] || '', examples: [] };
  }

  function insertSorted(arr, item, limit) {
    var i = 0;
    while (i < arr.length && arr[i].word < item.word) i++;
    if (i < arr.length && arr[i].word === item.word) {
      if (item.source === 'book' && arr[i].source !== 'book') arr[i] = item;
      return;
    }
    if (arr.length >= limit && i === arr.length) return;
    arr.splice(i, 0, item);
    if (arr.length > limit) arr.pop();
  }

  function suggest(prefix, lists, rows, limit) {
    var p = normWord(prefix);
    var out = [];
    var seen = Object.create(null);
    limit = limit || 8;
    if (p.length < 2) return out;
    (lists || []).forEach(function (list) {
      (list || []).forEach(function (w) {
        if (!w) return;
        var key = normWord(w.word);
        if (key.indexOf(p) !== 0 || seen[key]) return;
        seen[key] = 1;
        insertSorted(out, { word: w.word, meaning: w.meaning || '', source: 'book' }, limit);
      });
    });
    shardPrefix(rows, p, limit).forEach(function (row) {
      insertSorted(out, { word: row[0], meaning: row[3] || '', source: 'dict' }, limit);
    });
    return out;
  }

  function editDistance(a, b, max) {
    var la = a.length, lb = b.length, i, j, prev, cur, tmp, cost, v, rowMin;
    if (Math.abs(la - lb) > max) return max + 1;
    prev = new Array(lb + 1);
    cur = new Array(lb + 1);
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur[0] = i;
      rowMin = cur[0];
      for (j = 1; j <= lb; j++) {
        cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        v = prev[j] + 1;
        if (cur[j - 1] + 1 < v) v = cur[j - 1] + 1;
        if (prev[j - 1] + cost < v) v = prev[j - 1] + cost;
        cur[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      tmp = prev;
      prev = cur;
      cur = tmp;
    }
    return prev[lb];
  }

  function consider(best, candidate, key) {
    if (!candidate || candidate === key) return best;
    if (candidate.charAt(0) !== key.charAt(0)) return best;
    if (Math.abs(candidate.length - key.length) > 2) return best;
    var d = editDistance(key, candidate, best ? best.d : 2);
    if (d > 2) return best;
    if (!best || d < best.d || (d === best.d && candidate < best.word)) return { word: candidate, d: d };
    return best;
  }

  function spellHint(word, lists, rows) {
    var key = normWord(word);
    var best = null;
    if (key.length < 4) return null;
    (lists || []).forEach(function (list) {
      (list || []).forEach(function (w) {
        if (w) best = consider(best, normWord(w.word), key);
      });
    });
    (rows || []).forEach(function (row) {
      if (row) best = consider(best, row[0], key);
    });
    return best ? best.word : null;
  }

  function lookup(word, lists, rows) {
    var key = normWord(word);
    var entry, row, missing;
    if (!key) return { kind: 'miss', entry: null, hint: null, shardMissing: false };
    entry = bestBookHit(key, lists);
    if (entry) return { kind: 'book', entry: entry, hint: null, shardMissing: false };
    missing = rows == null;
    if (!missing) {
      row = shardFind(rows, key);
      if (row) return { kind: 'dict', entry: toEntry(row), hint: null, shardMissing: false };
    }
    return { kind: 'miss', entry: null, hint: spellHint(key, lists, missing ? null : rows), shardMissing: missing };
  }

  function offlineNote(result) {
    return result && result.shardMissing && !result.entry ? OFFLINE_NOTE : '';
  }

  var api = {
    OFFLINE_NOTE: OFFLINE_NOTE,
    normWord: normWord,
    richness: richness,
    bestBookHit: bestBookHit,
    shardKey: shardKey,
    shardFind: shardFind,
    shardPrefix: shardPrefix,
    toEntry: toEntry,
    suggest: suggest,
    spellHint: spellHint,
    lookup: lookup,
    offlineNote: offlineNote
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DictLookup = api;
})(typeof window !== 'undefined' ? window : globalThis);
