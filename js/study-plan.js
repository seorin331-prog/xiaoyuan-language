// Study-plan logic for the 不背单词-style memorisation flow.
// Pure functions only (no DOM, no localStorage): every function takes plain
// data and returns plain data, so tests can drive them directly.
// Storage shape (state.plans[bookId]):
//   { bookId, lang, daily, targetDate, nextIndex,
//     days: { [date]: { learned: bool, learnedCount: n, reviewed: bool, reviewedCount: n } } }

import { familiarity, isMastered, prevDay, streakFrom } from "./progress.js";

export const DAILY_OPTIONS = [10, 20, 30, 50];
export const DEFAULT_DAILY = 20;

const FALLBACK_MEANINGS = ["另一个意思", "先跳过", "不确定"];

// --- plans ---------------------------------------------------------------

export function blankPlan(bookId, lang, daily = DEFAULT_DAILY) {
  return { bookId, lang, daily, targetDate: "", nextIndex: 0, days: {} };
}

export function getPlan(state, bookId) {
  return state?.plans?.[bookId] || null;
}

export function ensurePlan(state, bookId, lang) {
  if (!state.plans) state.plans = {};
  if (!state.plans[bookId]) state.plans[bookId] = blankPlan(bookId, lang);
  return state.plans[bookId];
}

export function planDay(plan, date) {
  if (!plan.days) plan.days = {};
  if (!plan.days[date]) plan.days[date] = { learned: false, learnedCount: 0, reviewed: false, reviewedCount: 0 };
  return plan.days[date];
}

// --- today's batch --------------------------------------------------------

export function learnBatch(bookWords, plan) {
  const words = bookWords || [];
  const start = Math.max(0, plan?.nextIndex || 0);
  const daily = plan?.daily || DEFAULT_DAILY;
  return words.slice(start, start + daily);
}

export function remainingNewToday(plan, bookTotal) {
  if (!plan) return 0;
  return Math.max(0, Math.min(plan.daily || DEFAULT_DAILY, (bookTotal || 0) - (plan.nextIndex || 0)));
}

// --- flip-card learn rounds ----------------------------------------------
// A round is one pass over the batch. After a round, words graded 0 （不认识）
// or 1 （模糊） come back for another round; words graded 2 （认识） are done.
// grades is keyed by word text, so it stays valid when the next round
// re-indexes the remaining items.
export function nextLearnRound(items, grades) {
  return items.filter((item) => grades[item.word] === 0 || grades[item.word] === 1);
}

export function roundComplete(items, grades) {
  if (!items.length) return true;
  return items.every((item) => grades[item.word] !== undefined);
}

// --- quiz choices (review testing only — no spelling anywhere) ------------

export function shuffle(list, rand = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Pick n distractor meanings from a pool of meaning strings, never the
// correct one, never duplicated. Falls back to generic labels when the
// pool is too small, so a quiz always has 4 choices.
export function pickDistractors(pool, correct, n = 3, rand = Math.random) {
  const seen = new Set([String(correct || "").trim()]);
  const candidates = shuffle(
    [...new Set((pool || []).map((item) => String(item || "").trim()))].filter((item) => item && !seen.has(item)),
    rand,
  );
  const out = candidates.slice(0, n);
  for (const fallback of FALLBACK_MEANINGS) {
    if (out.length >= n) break;
    if (!seen.has(fallback) && !out.includes(fallback)) out.push(fallback);
  }
  return out;
}

export function buildChoices(correct, pool, rand = Math.random) {
  const distractors = pickDistractors(pool, correct, 3, rand);
  return shuffle([correct, ...distractors], rand);
}

// Meaning pool for quiz distractors: Chinese meanings from the loaded
// wordbooks of one language plus the user's own saved words of that language.
export function meaningPool(bookWordLists, savedMeanings) {
  const out = [];
  for (const list of bookWordLists || []) for (const word of list || []) if (word?.zh) out.push(word.zh);
  for (const meaning of savedMeanings || []) if (meaning) out.push(meaning);
  return out;
}

// --- review ---------------------------------------------------------------
// Review is user-chosen, never scheduled: there are no due dates. A word is
// quizable when it has a Chinese meaning (otherwise there is nothing to
// test it against). Priority inside any pool: 常错的 first, then words not
// yet mastered, then mastered words to fill the rest.
export function quizableWords(words) {
  return (words || []).filter((word) => (word.meaning || "").trim());
}

export function unmasteredCount(words) {
  return quizableWords(words).filter((word) => familiarity(word) !== "掌握").length;
}

// scope: "all" | "wrong" | "unmastered" | "today" | "book".
// For "book", opts.bookId limits the pool to one wordbook. count is a
// number, or "all" for no cap. today is a "YYYY-MM-DD" key, needed only
// for the "today" scope (words whose learnedDate is today).
export function pickReviewPool(words, scope, count, today = "", opts = {}) {
  const quizable = quizableWords(words);
  let scoped = quizable;
  if (scope === "wrong") scoped = quizable.filter((word) => (word.wrongCount || 0) >= 2);
  else if (scope === "unmastered") scoped = quizable.filter((word) => familiarity(word) !== "掌握");
  else if (scope === "today") scoped = quizable.filter((word) => word.learnedDate === today);
  else if (scope === "book") scoped = quizable.filter((word) => word.bookId === opts.bookId);
  const rank = (word) => ((word.wrongCount || 0) >= 2 ? 0 : familiarity(word) === "掌握" ? 2 : 1);
  const ordered = [...scoped].sort((a, b) => rank(a) - rank(b));
  if (count === "all") return ordered;
  return ordered.slice(0, Math.max(0, count || 0));
}

export function reviewQuizKind(index) {
  return index % 2 === 0 ? "listen" : "meaning";
}

// A day counts as complete when today's new-word batch is done OR a review
// round was finished that day — either one on its own is enough.
export function dayComplete(plan, date) {
  const day = plan?.days?.[date];
  return Boolean(day?.learned || day?.reviewed);
}

export function completeDates(state) {
  const dates = new Set();
  for (const plan of Object.values(state?.plans || {})) {
    for (const [date, day] of Object.entries(plan.days || {})) {
      if (day.learned || day.reviewed) dates.add(date);
    }
  }
  return [...dates];
}

// Streak ending today; if today is not complete yet, the streak ending
// yesterday still counts (the user may simply not have studied yet today).
export function studyStreak(state, today) {
  const dates = completeDates(state);
  return Math.max(streakFrom(dates, today), streakFrom(dates, prevDay(today)));
}

export function todayTasks(state, today) {
  const plans = Object.values(state?.plans || {});
  let newRemaining = 0;
  let newDone = 0;
  for (const plan of plans) {
    const day = plan.days?.[today];
    if (day?.learned) newDone += day.learnedCount || 0;
    else newRemaining += plan.daily || DEFAULT_DAILY;
  }
  const unmasteredKo = unmasteredCount(state.words?.ko || []);
  const unmasteredEn = unmasteredCount(state.words?.en || []);
  return { plans, newRemaining, newDone, unmasteredKo, unmasteredEn };
}

export function planProgress(state, bookId, total) {
  const words = [...(state.words?.ko || []), ...(state.words?.en || [])].filter((word) => word.bookId === bookId);
  const learned = words.length;
  const mastered = words.filter(isMastered).length;
  return { learned, mastered, total: total || 0 };
}

// --- weekly report --------------------------------------------------------

function inLastWeek(date, today) {
  if (!date) return false;
  let cursor = today;
  for (let i = 0; i < 7; i++) {
    if (date === cursor) return true;
    cursor = prevDay(cursor);
  }
  return false;
}

export function weekReport(state, today) {
  const all = [...(state.words?.ko || []), ...(state.words?.en || [])];
  const learnedWeek = all.filter((word) => word.bookId && inLastWeek(word.learnedDate, today)).length;
  const reviewedWeek = all.filter((word) => inLastWeek(word.lastReviewed, today)).length;
  return { learnedWeek, reviewedWeek };
}

// 词库 tab filter chips: "all" | "新词" | "眼熟" | "掌握" | "wrong" （常错的）.
// "wrong" is wrongCount >= 2 (a word missed once is not "常错"). Pure: takes
// plain word objects, so the hub list and tests can share it.
export const WORD_FILTERS = ["all", "新词", "眼熟", "掌握", "wrong"];
export function filterWordList(list, filter) {
  const words = list || [];
  if (filter === "wrong") return words.filter((word) => (word.wrongCount || 0) >= 2);
  if (filter === "新词" || filter === "眼熟" || filter === "掌握") return words.filter((word) => familiarity(word) === filter);
  return [...words];
}

export { familiarity, isMastered };
