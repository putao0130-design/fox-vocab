#!/usr/bin/env python3
"""生成词书数据 data/book-*.js。
数据来源（均为宽松许可证，详见 LICENSES/THIRD_PARTY_NOTICES.md）：
  - ECDICT (MIT)  https://github.com/skywind3000/ECDICT  -> ecdict.csv
  - KyleBing/english-vocabulary (BSD-3-Clause)
      json/6-托福-顺序.json  托福顺序词表（雅思托福词书）
      json/5-考研-顺序.json  考研顺序词表（README 记 9602 条）
用法：
  curl -L -o /tmp/ecdict.csv https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv
  curl -L -o /tmp/toefl.json "https://raw.githubusercontent.com/KyleBing/english-vocabulary/master/json/6-%E6%89%98%E7%A6%8F-%E9%A1%BA%E5%BA%8F.json"
  curl -L -o /tmp/kaoyan.json "https://raw.githubusercontent.com/KyleBing/english-vocabulary/master/json/5-%E8%80%83%E7%A0%94-%E9%A1%BA%E5%BA%8F.json"
  python3 tools/build-books.py /tmp/ecdict.csv /tmp/toefl.json /tmp/kaoyan.json
原 v1 的 359 个词（data/original-words.json，原创例句）放在两本雅思托福词书最前面，释义/音标用 ECDICT 校正。
雅思专项只收 ECDICT 标签含 ielts 的词；其中也出现在这 359 词里的，原例句放在该词条最前。
考研英语按 KyleBing 考研顺序词表去重保序，释义与英式音标取 ECDICT，没有释义或词性的词跳过。
解剖学基础词汇（data/book-anatomy.js）是 Ariel 自编词表，不从 ECDICT 清洗。重新生成其它词书时原样读回并写回，音标和拼写保持源表，不改成美式。
例句的中文译文在 data/example-zh.js，按英文原句索引，不写进词书文件。
"""
import csv, json, re, sys, os
csv.field_size_limit(10**9)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
POS_RE = re.compile(r'^(n|v|vt|vi|adj|a|adv|ad|prep|conj|pron|num|art|int|interj|aux|abbr|pl|s)\.\s*', re.I)
POS_MAP = {'a': 'adj', 'ad': 'adv', 'vt': 'v', 'vi': 'v', 'interj': 'int', 's': 'n', 'pl': 'n'}
LEGACY_SOURCE = 'ECDICT(MIT) + KyleBing/english-vocabulary(BSD-3)'
ANATOMY_SOURCE = 'Ariel 自编《解剖学基础词汇》，英式拼写与音标按源表原样保留'
ecd = {}
kb = []
kb_set = set()
orig = []
corrected = []

def clean(trans):
    """返回 (pos, meaning)。去掉 [网络]/[计] 等行，按行取词性，每个词性最多 3 个义项，总共最多 3 行。"""
    senses = []
    for line in trans.replace('\\n', '\n').split('\n'):
        line = line.strip()
        if not line or line.startswith('['): continue
        m = POS_RE.match(line)
        pos = ''
        if m:
            p = m.group(1).lower(); pos = POS_MAP.get(p, p) + '.'; line = line[m.end():]
        line = re.sub(r'\[[^\]]*\]', '', line)          # 去掉 [医] 等领域标签
        line = re.sub(r'（[^）]{12,}）|\([^)]{12,}\)', '', line)  # 去掉过长括注
        parts = [x.strip() for x in re.split(r'[；;,，]', line) if x.strip()]
        if not parts: continue
        senses.append((pos, '；'.join(parts[:3])))
        if len(senses) >= 3: break
    if not senses: return '', ''
    merged = {}
    for p, s in senses:  # 同词性合并（vt./vi. -> v.），每个词性最多 3 个义项
        lst = merged.setdefault(p, [])
        for x in s.split('；'):
            if x not in lst and len(lst) < 3: lst.append(x)
    items = list(merged.items())
    main_pos = items[0][0] or 'n.'
    return main_pos, ' '.join((p + ' ' if p and i else '') + '；'.join(v) for i, (p, v) in enumerate(items)).strip()

def has_pos(trans):
    """译文里是否有词性标记。clean() 在没有词性时会默认 n.，考研词书用这个判断来跳过。"""
    if not trans: return False
    for line in trans.replace('\\n', '\n').split('\n'):
        line = line.strip()
        if not line or line.startswith('['): continue
        if POS_RE.match(line): return True
    return False

def ipa(ph):
    """把 ECDICT 的旧式英音音标规范成现代英式 IPA（ˈ ˌ ə ɪ ʊ aɪ əʊ eə ...）。"""
    if not ph: return ''
    s = ph.replace("'", 'ˈ').replace(',', 'ˌ').replace('ә', 'ə').replace('є', 'e').replace(':', 'ː').replace('ɡ', 'g')
    for a, b in [('əu', 'əʊ'), ('ai', 'aɪ'), ('au', 'aʊ'), ('ei', 'eɪ'), ('ɔi', 'ɔɪ'), ('iə', 'ɪə'), ('uə', 'ʊə')]: s = s.replace(a, b)
    s = re.sub(r'i(?!ː)', 'ɪ', s); s = re.sub(r'u(?!ː)', 'ʊ', s)
    return '/' + s + '/'

def tagged(r): t = r['tag'].split(); return 'ielts' in t or 'toefl' in t
def has_tag(r, tag): return tag in (r.get('tag') or '').split()
def entry(w, r):
    pos, meaning = clean(r['translation'])
    return {'word': w, 'ipa': ipa(r['phonetic'].strip()), 'pos': pos, 'meaning': meaning, 'examples': []}
def score(r):
    frq = int(r['frq'] or 0) or 10**6; bnc = int(r['bnc'] or 0) or 10**6
    return min(frq, bnc)

def is_core(w):
    r = ecd[w]; col = int(r['collins'] or 0)
    return (tagged(r) and w in kb_set and (col >= 3 or (r['oxford'] == '1' and col >= 2))) or (tagged(r) and col >= 4)
def build(words):
    out, seen = [], set()
    for o in orig:  # 原 359 词优先，保留原创例句
        w = o['word']; r = ecd.get(w)
        e = dict(o)
        if r:
            pos, meaning = clean(r['translation'])
            if meaning:
                # 原释义里经 ECDICT 原文证实、且属于同一词性的首个义项保留在最前（学术语境义），其余以 ECDICT 为准
                first = re.split(r'[；;，,]', o['meaning'])[0].strip()
                if pos == o['pos'] and first and first in r['translation'] and first not in meaning.split(' ')[0].split('；'):
                    meaning = first + '；' + meaning
                e['meaning'] = meaning; e['pos'] = pos or e['pos']
            if not e.get('ipa') and r['phonetic'].strip(): e['ipa'] = ipa(r['phonetic'].strip())  # 原音标已是现代英式 IPA，仅缺失时补
            if e['meaning'] != o['meaning'] and w not in corrected: corrected.append(w)
        out.append(e); seen.add(w)
    rest = sorted((w for w in words if w not in seen), key=lambda w: (score(ecd[w]), w))
    for w in rest:
        e = entry(w, ecd[w])
        if e['meaning'] and e['pos']: out.append(e)
    return out

def build_ielts(words):
    """只收选定词。原创词表里也有的词排在最前，原例句放在该词 examples 最前。"""
    out, seen = [], set()
    for o in orig:
        w = o['word']
        if w not in words or w in seen: continue
        r = ecd.get(w)
        if not r: continue
        e = entry(w, r)
        if not (e['meaning'] and e['pos']): continue
        orig_ex = [x for x in (o.get('examples') or []) if x]
        e['examples'] = orig_ex + [x for x in e['examples'] if x not in orig_ex]
        out.append(e); seen.add(w)
    rest = sorted((w for w in words if w not in seen), key=lambda w: (score(ecd[w]), w))
    for w in rest:
        e = entry(w, ecd[w])
        if e['meaning'] and e['pos']: out.append(e)
    return out

def build_ordered(words):
    """按词表顺序去重。ECDICT 没有释义，或译文里没有词性的，跳过。"""
    out, seen = [], set()
    for raw in words:
        w = str(raw).strip().lower()
        if not w or w in seen: continue
        seen.add(w)
        r = ecd.get(w)
        if not r or not has_pos(r.get('translation') or ''): continue
        e = entry(w, r)
        if e['meaning'] and e['pos']: out.append(e)
    return out


def clip_meaning(s, limit=120):
    """过长释义按标点截到 limit 字以内；不超过则原样返回。不改 clean() 本身。"""
    if not s or len(s) <= limit:
        return s
    cut = s[:limit]
    marks = '；;。！？，、,.!?'
    pos = max((cut.rfind(m) for m in marks), default=-1)
    if pos >= 1:
        return cut[:pos].rstrip('；;，,、 ')
    return cut.rstrip()

def load_ecdict(ecd_path):
    """只载入 ECDICT，不改写已有词书、不依赖托福/考研词表。"""
    table = {}
    with open(ecd_path, encoding='utf-8') as f:
        for r in csv.DictReader(f):
            w = r['word']
            if not re.fullmatch(r'[a-z][a-z-]*', w):
                continue
            if w not in table or r['translation']:
                table[w] = r
    return table

def build_word_list(words, table):
    """按词表顺序去重。ECDICT 查不到、或没有词性/释义的，跳过且不编造。"""
    out, skipped, seen = [], [], set()
    for raw in words:
        w = str(raw).strip().lower()
        if not w or w in seen:
            continue
        seen.add(w)
        r = table.get(w)
        if not r or not has_pos(r.get('translation') or ''):
            skipped.append(w)
            continue
        e = entry(w, r)
        if not (e['meaning'] and e['pos']):
            skipped.append(w)
            continue
        e['meaning'] = clip_meaning(e['meaning'], 120)
        e['examples'] = []
        out.append(e)
    return out, skipped

def append_book(bid, name, desc, words, source, index_path=None):
    """只写一本新书，并在 VOCAB_BOOK_INDEX 末尾追加；不改已有条目的 id/名称/count。"""
    if any(c.isspace() or c in '/\\' for c in bid) or bid in ('.', '..'):
        raise SystemExit('illegal book id')
    fn = 'data/book-' + bid + '.js'
    out_path = os.path.join(ROOT, fn)
    payload = {'id': bid, 'name': name, 'description': desc, 'words': words}
    with open(out_path, 'w', encoding='utf-8') as f:
        f.write('// 自动生成：tools/build-books.py。来源 ' + source + '\n')
        f.write('window.__registerBook(' + json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + ');\n')
    idx_path = index_path or os.path.join(ROOT, 'data/books-index.js')
    text = open(idx_path, encoding='utf-8').read()
    marker = 'window.VOCAB_BOOK_INDEX = '
    start = text.find(marker)
    if start < 0:
        raise SystemExit('books-index 缺少 VOCAB_BOOK_INDEX')
    payload_txt = text[start + len(marker):].strip()
    if payload_txt.endswith(';'):
        payload_txt = payload_txt[:-1].rstrip()
    index = json.loads(payload_txt)
    existing_ids = [b.get('id') for b in index]
    if bid in existing_ids:
        raise SystemExit('book id already in index: ' + bid)
    # do not alter existing rows
    index.append({'id': bid, 'name': name, 'description': desc, 'count': len(words), 'file': fn})
    with open(idx_path, 'w', encoding='utf-8') as f:
        f.write('// 自动生成：词书目录（词书文件按需加载）\nwindow.VOCAB_BOOK_INDEX = ' + json.dumps(index, ensure_ascii=False, indent=1) + ';\n')
    return index

def load(ecd_path, toefl_path):
    global ecd, kb, kb_set, orig
    ecd = {}
    with open(ecd_path, encoding='utf-8') as f:
        for r in csv.DictReader(f):
            w = r['word']
            if not re.fullmatch(r'[a-z][a-z-]*', w): continue
            if w not in ecd or r['translation']: ecd[w] = r
    kb = [x['word'].strip() for x in json.load(open(toefl_path, encoding='utf-8'))]
    kb_set = {w for w in kb if w in ecd}
    orig = json.load(open(os.path.join(ROOT, 'data/original-words.json'), encoding='utf-8'))

def load_shipped_book(fn):
    """读回已发行的 window.__registerBook 词书。解剖学基础词汇不经 clean()/ipa()。"""
    path = os.path.join(ROOT, fn)
    if not os.path.isfile(path):
        return None
    text = open(path, encoding='utf-8').read()
    marker = 'window.__registerBook('
    start = text.find(marker)
    if start < 0:
        raise SystemExit('词书文件缺少 __registerBook: ' + fn)
    payload = text[start + len(marker):].strip()
    if payload.endswith(';'):
        payload = payload[:-1].rstrip()
    if not payload.endswith(')'):
        raise SystemExit('词书文件结尾异常: ' + fn)
    return json.loads(payload[:-1])

def write_books(books):
    index = []
    for bid, name, desc, words, source in books:
        fn = 'data/book-' + bid + '.js'
        with open(os.path.join(ROOT, fn), 'w', encoding='utf-8') as f:
            f.write('// 自动生成：tools/build-books.py。来源 ' + source + '\n')
            f.write('window.__registerBook(' + json.dumps({'id': bid, 'name': name, 'description': desc, 'words': words}, ensure_ascii=False, separators=(',', ':')) + ');\n')
        index.append({'id': bid, 'name': name, 'description': desc, 'count': len(words), 'file': fn})
    with open(os.path.join(ROOT, 'data/books-index.js'), 'w', encoding='utf-8') as f:
        f.write('// 自动生成：词书目录（词书文件按需加载）\nwindow.VOCAB_BOOK_INDEX = ' + json.dumps(index, ensure_ascii=False, indent=1) + ';\n')
    return index

def generate(ecd_path, toefl_path, kaoyan_path):
    global corrected
    load(ecd_path, toefl_path)
    corrected = []
    full_words = {w for w, r in ecd.items() if tagged(r)} | kb_set
    core = build({w for w in full_words if is_core(w)})
    full = build(full_words)
    ielts_set = {w for w, r in ecd.items() if has_tag(r, 'ielts')}
    ielts_book = build_ielts(ielts_set)
    ky = [x['word'].strip() for x in json.load(open(kaoyan_path, encoding='utf-8'))]
    kaoyan_book = build_ordered(ky)
    bare = [e['word'] for e in ielts_book if not has_tag(ecd[e['word']], 'ielts')]
    if bare: raise SystemExit('雅思专项收录了没有 ielts 标签的词: ' + ', '.join(bare[:8]))
    orig_by = {o['word']: o for o in orig}
    missed = [e['word'] for e in ielts_book if e['word'] in orig_by and (orig_by[e['word']].get('examples') or []) and (not e['examples'] or e['examples'][0] != orig_by[e['word']]['examples'][0])]
    if missed: raise SystemExit('雅思专项没有把原例句放在词条最前: ' + ', '.join(missed[:8]))
    books = [
        ('ielts-toefl-core', '雅思托福核心词', '雅思/托福标签且出现在托福词表或 Collins/牛津高频的词；前 359 词带原创例句。', core, LEGACY_SOURCE),
        ('ielts-toefl-full', '雅思托福全部词', 'ECDICT 中标为雅思或托福的全部词 + KyleBing 托福词表。', full, LEGACY_SOURCE),
        ('ielts', '雅思专项', 'ECDICT 中标签含 ielts 的词。若该词也在原创例句词表里，原例句放在该词条最前。', ielts_book, 'ECDICT(MIT)'),
        ('kaoyan', '考研英语', 'KyleBing 考研顺序词表，释义与英式音标取自 ECDICT。没有释义或词性的词不收录。', kaoyan_book, 'KyleBing/english-vocabulary(BSD-3) 词表 + ECDICT(MIT) 释义与音标'),
    ]
    anatomy = load_shipped_book('data/book-anatomy.js')
    if not anatomy or anatomy.get('id') != 'anatomy' or len(anatomy.get('words') or []) != 888:
        raise SystemExit('缺少原样保留的解剖学基础词汇（data/book-anatomy.js，888 条）')
    by_word = {w['word']: w for w in anatomy['words']}
    muller = by_word.get('Müllerian duct')
    if not muller or 'ü' not in muller['word'] or muller.get('ipa') != '/mjuːˈlɪəriən dʌkt/' or muller.get('pos') != 'n.':
        raise SystemExit('Müllerian duct 的拼写或音标被改动')
    if by_word.get('Cretaceous', {}).get('pos') != 'adj./n.' or by_word.get('Jurassic', {}).get('pos') != 'adj./n.':
        raise SystemExit('Cretaceous / Jurassic 的词性必须保持 adj./n.')
    books.append((anatomy['id'], anatomy['name'], anatomy['description'], anatomy['words'], ANATOMY_SOURCE))
    index = write_books(books)
    overlap = sum(1 for e in ielts_book if e['word'] in orig_by)
    print({b['id']: b['count'] for b in index}, 'original words with ECDICT-corrected meaning:', len(corrected), 'missing from ECDICT:', [o['word'] for o in orig if o['word'] not in ecd], 'ielts with original example:', overlap, 'kaoyan source entries:', len(ky))
    return index

if __name__ == '__main__':
    if len(sys.argv) >= 2 and sys.argv[1] == '--append-word-list':
        # python3 tools/build-books.py --append-word-list ecdict.csv words.txt id name description
        if len(sys.argv) != 7:
            sys.exit('usage: python3 tools/build-books.py --append-word-list ecdict.csv words.txt id name description')
        ecd_path, list_path, bid, name, desc = sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5], sys.argv[6]
        table = load_ecdict(ecd_path)
        raw = open(list_path, encoding='utf-8-sig').read().splitlines()
        words, skipped = build_word_list(raw, table)
        append_book(bid, name, desc, words, 'ECDICT(MIT)')
        print('词数=' + str(len(words)))
        print('缺词=' + str(len(skipped)))
        print('缺词前10=' + ','.join(skipped[:10]))
    elif len(sys.argv) == 4:
        generate(sys.argv[1], sys.argv[2], sys.argv[3])
    else:
        sys.exit('usage: python3 tools/build-books.py ecdict.csv toefl.json kaoyan.json\n       python3 tools/build-books.py --append-word-list ecdict.csv words.txt id name description')
