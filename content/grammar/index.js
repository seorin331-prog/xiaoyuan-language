// Korean grammar library: the complete TOPIK 1-6 set (393 entries).
//
// The 377 new entries live one file per level (./level-N.js, ~40-65 KB
// each, ~320 KB total) and load lazily with a dynamic import() only when
// the grammar page is opened, like content/wordbooks/ does — the list
// page itself stays light. The 16 diary/extra entries (14 diary days +
// 고 싶다 + 안) are normalised here from content/diary.js and
// content/more.js, so the diary remains the single source of truth for
// them and keeps its original ids (ieyo, eseo, …) and day links.
//
// Sources (patterns + level assignment only; meanings, conjugation notes
// and example sentences are written in original wording):
// - Primary: the Korean standard-curriculum list (NIKL,
//   「국제 통용 한국어 표준 교육과정 적용 연구(4단계)」 2017, KOGL
//   Type 1) as published at shadowingkorean.com/korean-grammar-list/
//   — Level 1 (45) · Level 2 (45) · Level 3 (67) · Level 4 (67) ·
//   Level 5 (56) · Level 6 (56) · Extra (19). TOPIK itself publishes
//   no official grammar list.
// - Secondary: the TOPIK-Guide grammar lists (topikguide.com) for forms
//   the standard list does not cover at a level, and for the Extra
//   forms placed at a teaching level (e.g. -(으)ㄹ 거예요 at L1).
//   Where the two disagree on a level (e.g. -마는 L5/L6, -(으)ㄹ지라도
//   L5/L6, -거라 L5/L6), the standard-curriculum list wins.
// - Frequency (freq 1-5) is by centrality within the level, not
//   measured exam frequency.
//
// Entry shape: { id, title, level (1-6), category (one of the 10
//   meaning categories), freq (1-5), meaning (one-line Chinese),
//   structure, attach (conjugation notes), examples: [{ko, zh}],
//   drill: { prompt, choices: [{x, out}] }, day? (diary day), scene? }
import { diary } from "../diary.js";
import { grammarExtras } from "../more.js";

export const GRAMMAR_CATEGORIES = ["判断和身份", "时间和顺序", "原因和理由", "条件和假设", "转折和对比", "目的和意图", "程度和比较", "推测和可能", "请求建议命令", "连接和列举"];

// Totals including the 16 diary/extra entries (verified by tests).
export const GRAMMAR_TOTAL = 393;
export const GRAMMAR_LEVEL_TOTALS = { 1: 53, 2: 56, 3: 69, 4: 67, 5: 77, 6: 71 };

export function levelBand(level) {
  return level <= 2 ? "初级" : level <= 4 ? "中级" : "高级";
}

const DIARY_META = {
  ieyo: { level: 1, category: "判断和身份", freq: 5, meaning: "是（判断句）" },
  eseo: { level: 1, category: "时间和顺序", freq: 4, meaning: "从……来" },
  juseyo: { level: 1, category: "请求建议命令", freq: 5, meaning: "请给我……" },
  man: { level: 1, category: "程度和比较", freq: 5, meaning: "只；仅仅" },
  eodi: { level: 2, category: "判断和身份", freq: 4, meaning: "在哪里；是什么地方" },
  myeon: { level: 2, category: "条件和假设", freq: 4, meaning: "如果……就可以" },
  isseoyo: { level: 2, category: "判断和身份", freq: 4, meaning: "在……（存在）" },
  ado: { level: 2, category: "请求建议命令", freq: 5, meaning: "可以……吗" },
  igeo: { level: 2, category: "判断和身份", freq: 4, meaning: "这 / 那 / 那（远处）" },
  eolma: { level: 2, category: "判断和身份", freq: 4, meaning: "多少钱" },
  "ji-anhge": { level: 2, category: "转折和对比", freq: 3, meaning: "不……地（方式）" },
  geyo: { level: 2, category: "目的和意图", freq: 5, meaning: "我会（做某事）" },
  mot: { level: 2, category: "推测和可能", freq: 4, meaning: "做不到；不能" },
  myeon2: { level: 2, category: "条件和假设", freq: 5, meaning: "如果" },
  want: { level: 2, category: "目的和意图", freq: 5, meaning: "想（做某事）" },
  an: { level: 1, category: "判断和身份", freq: 4, meaning: "不（主观否定）" },
};

export function diaryGrammarEntries() {
  // Diary items whose pattern already lives in the level files (the 90-day
  // diary teaches the whole library) must NOT be re-added here, or the
  // grammar page would list the same pattern twice. Only the diary-unique
  // items (the 16 in DIARY_META) belong to the catalog. Dedupe by id so
  // "an" / "want" (taught on diary days 15 / 27 and also in grammarExtras)
  // appear once, keeping the diary day link.
  const seen = new Set();
  const dedupe = (list) =>
    list.filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    });
  const fromDiary = diary.flatMap((day) =>
    day.grammar
      .filter((item) => DIARY_META[item.id])
      .map((item) => ({ ...item, ...DIARY_META[item.id], day: day.day, scene: day.title })),
  );
  const fromExtras = grammarExtras.map((item) => ({ ...item, ...DIARY_META[item.id], day: null, scene: "" }));
  return dedupe([...fromDiary, ...fromExtras]);
}

const cache = new Map();
const failed = new Set();

export function grammarLoadFailed(level) {
  return failed.has(level);
}

export function resetGrammarLoad(level) {
  failed.delete(level);
}

export async function loadGrammarLevel(level) {
  if (cache.has(level)) return cache.get(level);
  try {
    const mod = await import(`./level-${level}.js`);
    cache.set(level, mod.words);
    failed.delete(level);
    return mod.words;
  } catch {
    failed.add(level);
    return null;
  }
}

export async function loadAllGrammar() {
  const levels = await Promise.all([1, 2, 3, 4, 5, 6].map((level) => loadGrammarLevel(level)));
  if (levels.some((words) => !words)) return null;
  return [...diaryGrammarEntries(), ...levels.flat()];
}

export function getGrammar() {
  if (![1, 2, 3, 4, 5, 6].every((level) => cache.has(level))) return null;
  return [...diaryGrammarEntries(), ...[1, 2, 3, 4, 5, 6].flatMap((level) => cache.get(level))];
}

export function grammarById(id) {
  return getGrammar()?.find((entry) => entry.id === id) || null;
}

// Search matches the Korean pattern text (title/structure/examples) and
// Chinese meaning keywords (meaning/attach/translations) at once. A
// leading "-" in the query is ignored, so "-(으)면" also finds the diary
// entry titled "(으)면".
export function matchGrammar(entry, q) {
  const query = String(q || "").trim().toLowerCase().replace(/^[-–—]+/, "");
  if (!query) return true;
  const haystack = [
    entry.title,
    entry.structure,
    entry.meaning,
    entry.attach,
    ...(entry.examples || []).flatMap((example) => [example.ko, example.zh]),
  ]
    .join(" ")
    .toLowerCase()
    .replace(/(^|\s)[-–—]+/g, "$1");
  return haystack.includes(query);
}

function levelMatches(entry, level) {
  if (level === "all") return true;
  if (level === "1-2") return entry.level <= 2;
  if (level === "3-4") return entry.level >= 3 && entry.level <= 4;
  if (level === "5-6") return entry.level >= 5;
  return true;
}

// Pure: filter + sort the library. sort is "cat" (grouped by category,
// then level, then frequency), "level" (1-6, frequency inside) or
// "freq" (most-used first, level inside).
export function filterGrammar(list, { cat = "全部", level = "all", sort = "cat", q = "" } = {}) {
  const filtered = (list || []).filter(
    (entry) =>
      (cat === "全部" || entry.category === cat) && levelMatches(entry, level) && matchGrammar(entry, q),
  );
  const byTitle = (a, b) => a.title.localeCompare(b.title, "ko");
  if (sort === "level") return [...filtered].sort((a, b) => a.level - b.level || b.freq - a.freq || byTitle(a, b));
  if (sort === "freq") return [...filtered].sort((a, b) => b.freq - a.freq || a.level - b.level || byTitle(a, b));
  return [...filtered].sort(
    (a, b) =>
      GRAMMAR_CATEGORIES.indexOf(a.category) - GRAMMAR_CATEGORIES.indexOf(b.category) ||
      a.level - b.level ||
      b.freq - a.freq ||
      byTitle(a, b),
  );
}
