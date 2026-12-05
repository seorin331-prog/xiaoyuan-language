// Wordbooks: complete books, not samples.
//
// The metadata table below is tiny and statically imported, so the list
// page stays light. Each book's words live in their own file
// (./<id>.js, ~120-640 KB each, ~2.9 MB total) and load lazily with a
// dynamic import() only when that book is opened.
//
// Sources (free, no key/signup; meanings copied from source, nothing
// invented):
// - Korean: NIKL official learner list via topikvocab.foldalpha.com
//   (KOGL Type 1). Grades are NIKL grades (A beginner / B intermediate /
//   C advanced), NOT official TOPIK levels — TOPIK publishes no official
//   word list, so books are labelled by NIKL grade.
// - English: ECDICT (github.com/skywind3000/ECDICT, MIT).
//   IELTS = tag token `ielts` (5,040), 考研 = tag token `ky` (4,801),
//   牛津 3000 = oxford flag (3,461), 柯林斯 = collins stars 4-5 (1,639).
//   ECDICT has no example sentences; the word popup's AI fallback
//   supplies examples on demand.
export const wordbookMeta = [
  {
    id: "topik-1",
    lang: "ko",
    title: "TOPIK 初级",
    desc: "NIKL 初级词（A 级）全集，按频率排序，共 894 个，带中文意思和例句。",
    source: "韩国国立国语院官方学习词表（topikvocab.foldalpha.com，KOGL Type 1）",
    count: 894,
  },
  {
    id: "topik-2",
    lang: "ko",
    title: "TOPIK 中级",
    desc: "NIKL 中级词（B 级）全集，按频率排序，共 2,028 个，带中文意思和例句。",
    source: "韩国国立国语院官方学习词表（topikvocab.foldalpha.com，KOGL Type 1）",
    count: 2028,
  },
  {
    id: "topik-3",
    lang: "ko",
    title: "TOPIK 高级",
    desc: "NIKL 高级词（C 级）全集，按频率排序，共 2,786 个，带中文意思和例句。",
    source: "韩国国立国语院官方学习词表（topikvocab.foldalpha.com，KOGL Type 1）",
    count: 2786,
  },
  {
    id: "ielts",
    lang: "en",
    title: "雅思核心词",
    desc: "ECDICT 雅思标签词全集，按词频排序，共 5,040 个，带音标、词性和中文意思。",
    source: "ECDICT 英汉词典数据库（github.com/skywind3000/ECDICT，MIT）",
    count: 5040,
  },
  {
    id: "kaoyan",
    lang: "en",
    title: "考研高频词",
    desc: "ECDICT 考研标签词全集，按词频排序，共 4,801 个，带音标、词性和中文意思。",
    source: "ECDICT 英汉词典数据库（github.com/skywind3000/ECDICT，MIT）",
    count: 4801,
  },
  {
    id: "oxford3000",
    lang: "en",
    title: "牛津 3000 核心词",
    desc: "ECDICT 牛津 3000 标志词全集，按词频排序，共 3,461 个，带音标、词性和中文意思。",
    source: "ECDICT 英汉词典数据库（github.com/skywind3000/ECDICT，MIT）",
    count: 3461,
  },
  {
    id: "collins",
    lang: "en",
    title: "柯林斯高频词",
    desc: "ECDICT 柯林斯 4–5 星高频词全集，按词频排序，共 1,639 个，带音标、词性和中文意思。",
    source: "ECDICT 英汉词典数据库（github.com/skywind3000/ECDICT，MIT）",
    count: 1639,
  },
];

const cache = new Map();
const failed = new Set();

export function wordbookById(id) {
  return wordbookMeta.find((book) => book.id === id) || null;
}

export function getWordbookWords(id) {
  return cache.get(id) || null;
}

export function wordbookLoadFailed(id) {
  return failed.has(id);
}

export function resetWordbookLoad(id) {
  failed.delete(id);
}

export async function loadWordbook(id) {
  if (cache.has(id)) return cache.get(id);
  const meta = wordbookById(id);
  if (!meta) return null;
  try {
    const mod = await import(`./${id}.js`);
    cache.set(id, mod.words);
    failed.delete(id);
    return mod.words;
  } catch {
    failed.add(id);
    return null;
  }
}

export function loadedWordbooks() {
  return [...cache.entries()].map(([id, words]) => ({ ...wordbookById(id), words }));
}
