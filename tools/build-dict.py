#!/usr/bin/env python3
"""裁一份离线 ECDICT 词头索引到 data/dict/，按首字母分片。

来源：ECDICT (MIT) https://github.com/skywind3000/ECDICT
只收单个词头（不含空格短语），且至少有一项排名或标签：
collins、oxford、bnc、frq 或 tag。释义和音标的清洗与 tools/build-books.py 相同。
目标大约 5 万到 10 万条。分片不进 service worker 的 SHELL，由页面按需加载。

用法：
  curl -L -o /tmp/ecdict.csv https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv
  python3 tools/build-dict.py /tmp/ecdict.csv
"""
import csv, gzip, json, os, re, sys

csv.field_size_limit(10 ** 9)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'dict')
HEAD = re.compile(r"^[A-Za-z][A-Za-z'’-]{0,40}$")
POS_RE = re.compile(r'^(n|v|vt|vi|adj|a|adv|ad|prep|conj|pron|num|art|int|interj|aux|abbr|pl|s)\.\s*', re.I)
POS_MAP = {'a': 'adj', 'ad': 'adv', 'vt': 'v', 'vi': 'v', 'interj': 'int', 's': 'n', 'pl': 'n'}
HEADER = (
    '/* ECDICT © Linwei (skywind3000), MIT. '
    'Trimmed headwords: word, phonetic, pos, Chinese translation. '
    'https://github.com/skywind3000/ECDICT — see LICENSES/ECDICT-LICENSE.txt */\n'
)


def clean(trans):
    senses = []
    for line in (trans or '').replace('\\n', '\n').split('\n'):
        line = line.strip()
        if not line or line.startswith('['):
            continue
        m = POS_RE.match(line)
        pos = ''
        if m:
            p = m.group(1).lower()
            pos = POS_MAP.get(p, p) + '.'
            line = line[m.end():]
        line = re.sub(r'\[[^\]]*\]', '', line)
        line = re.sub(r'（[^）]{12,}）|\([^)]{12,}\)', '', line)
        parts = [x.strip() for x in re.split(r'[；;,，]', line) if x.strip()]
        if not parts:
            continue
        senses.append((pos, '；'.join(parts[:3])))
        if len(senses) >= 3:
            break
    if not senses:
        return '', ''
    merged = {}
    for p, s in senses:
        lst = merged.setdefault(p, [])
        for x in s.split('；'):
            if x not in lst and len(lst) < 3:
                lst.append(x)
    items = list(merged.items())
    main_pos = items[0][0] or 'n.'
    meaning = ' '.join((p + ' ' if p and i else '') + '；'.join(v) for i, (p, v) in enumerate(items)).strip()
    return main_pos, meaning


def ipa(ph):
    if not ph:
        return ''
    s = ph.replace("'", 'ˈ').replace(',', 'ˌ').replace('ә', 'ə').replace('є', 'e').replace(':', 'ː').replace('ɡ', 'g')
    for a, b in [('əu', 'əʊ'), ('ai', 'aɪ'), ('au', 'aʊ'), ('ei', 'eɪ'), ('ɔi', 'ɔɪ'), ('iə', 'ɪə'), ('uə', 'ʊə')]:
        s = s.replace(a, b)
    s = re.sub(r'i(?!ː)', 'ɪ', s)
    s = re.sub(r'u(?!ː)', 'ʊ', s)
    return '/' + s + '/'


def num(row, key):
    try:
        return int(row.get(key) or 0)
    except ValueError:
        return 0


def ranked(row):
    return num(row, 'collins') > 0 or num(row, 'oxford') > 0 or bool((row.get('tag') or '').strip()) or num(row, 'bnc') > 0 or num(row, 'frq') > 0


def rank_score(row):
    return num(row, 'collins') * 100000 + num(row, 'oxford') * 1000 + (1 if (row.get('tag') or '').strip() else 0)


def main():
    if len(sys.argv) != 2:
        print('usage: python3 tools/build-dict.py ecdict.csv', file=sys.stderr)
        sys.exit(2)
    best = {}
    with open(sys.argv[1], newline='', encoding='utf-8') as f:
        for row in csv.DictReader(f):
            raw = row.get('word') or ''
            if not HEAD.match(raw) or not ranked(row):
                continue
            pos, meaning = clean(row.get('translation') or '')
            if not meaning:
                continue
            key = raw.lower().replace('’', "'")
            if not key or not ('a' <= key[0] <= 'z'):
                continue
            score = rank_score(row)
            prev = best.get(key)
            if prev and prev[0] >= score:
                continue
            best[key] = (score, [key, ipa((row.get('phonetic') or '').strip()), pos, meaning])
    if not (50000 <= len(best) <= 100000):
        print('headword count %s is outside 50000-100000' % len(best), file=sys.stderr)
        sys.exit(1)
    os.makedirs(OUT, exist_ok=True)
    buckets = {chr(c): [] for c in range(ord('a'), ord('z') + 1)}
    for key in sorted(best):
        buckets[key[0]].append(best[key][1])
    total_raw = 0
    total_gz = 0
    sizes = []
    for letter, rows in buckets.items():
        body = HEADER + 'window.__registerDictShard(%s,%s);\n' % (
            json.dumps(letter), json.dumps(rows, ensure_ascii=False, separators=(',', ':')))
        path = os.path.join(OUT, letter + '.js')
        data = body.encode('utf-8')
        with open(path, 'wb') as out:
            out.write(data)
        gz = len(gzip.compress(data, mtime=0))
        total_raw += len(data)
        total_gz += gz
        sizes.append((letter, len(rows), len(data), gz))
    sizes.sort(key=lambda x: -x[2])
    print('words %d' % len(best))
    print('total_bytes %d' % total_raw)
    print('gzip_bytes %d' % total_gz)
    print('largest %s words=%d bytes=%d gzip=%d' % (sizes[0][0], sizes[0][1], sizes[0][2], sizes[0][3]))
    for letter, count, raw, gz in sorted(sizes):
        print('shard %s %d %d %d' % (letter, count, raw, gz))


if __name__ == '__main__':
    main()
