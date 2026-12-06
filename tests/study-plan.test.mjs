import assert from "node:assert/strict";
import test from "node:test";
import { familiarity, isMastered, scheduleWord } from "../js/progress.js";
import {
  buildChoices,
  completeDates,
  dayComplete,
  filterWordList,
  learnBatch,
  nextLearnRound,
  pickDistractors,
  planDay,
  planProgress,
  roundComplete,
  studyStreak,
  todayTasks,
  weekReport,
} from "../js/study-plan.js";

const BOOK = [
  { word: "가다", zh: "去" },
  { word: "오다", zh: "来" },
  { word: "먹다", zh: "吃" },
  { word: "보다", zh: "看" },
  { word: "듣다", zh: "听" },
];

test("familiarity: 新词 → 眼熟 (1 correct) → 掌握 (2 consecutive correct)", () => {
  assert.equal(familiarity({ streak: 0 }), "新词");
  assert.equal(familiarity({}), "新词");
  assert.equal(familiarity({ streak: 1 }), "眼熟");
  assert.equal(familiarity({ streak: 2 }), "掌握");
  assert.equal(familiarity({ streak: 5 }), "掌握");
  assert.equal(isMastered({ streak: 1 }), false);
  assert.equal(isMastered({ streak: 2 }), true);
});

test("scheduleWord advances intervals [0,1,2,4,7,15] and tracks streak/wrongCount", () => {
  let word = scheduleWord({ intervalIndex: -1, lapses: 0 }, 2, "2026-01-01");
  assert.equal(word.intervalIndex, 0);
  assert.equal(word.due, "2026-01-01");
  assert.equal(word.streak, 1);
  assert.equal(familiarity(word), "眼熟");
  word = scheduleWord(word, 2, "2026-01-01");
  assert.equal(word.intervalIndex, 1);
  assert.equal(word.due, "2026-01-02");
  assert.equal(word.streak, 2);
  assert.equal(familiarity(word), "掌握");
  word = scheduleWord(word, 2, "2026-01-02");
  assert.equal(word.intervalIndex, 2);
  assert.equal(word.due, "2026-01-04");
  word = scheduleWord(word, 2, "2026-01-04");
  assert.equal(word.due, "2026-01-08");
  word = scheduleWord(word, 2, "2026-01-08");
  assert.equal(word.due, "2026-01-15");
  word = scheduleWord(word, 2, "2026-01-15");
  assert.equal(word.intervalIndex, 5);
  assert.equal(word.due, "2026-01-30");
  // grade 1 stays and breaks the streak; grade 0 goes back to interval 0.
  const fuzzy = scheduleWord({ intervalIndex: 3, lapses: 0, streak: 2 }, 1, "2026-01-10");
  assert.equal(fuzzy.intervalIndex, 3);
  assert.equal(fuzzy.due, "2026-01-11");
  assert.equal(fuzzy.streak, 0);
  const wrong = scheduleWord({ intervalIndex: 3, lapses: 0, streak: 2, wrongCount: 1 }, 0, "2026-01-10");
  assert.equal(wrong.intervalIndex, 0);
  assert.equal(wrong.due, "2026-01-10");
  assert.equal(wrong.streak, 0);
  assert.equal(wrong.wrongCount, 2);
  assert.equal(wrong.lapses, 1);
});

test("learnBatch slices from nextIndex by daily count", () => {
  const plan = { nextIndex: 2, daily: 2 };
  assert.deepEqual(learnBatch(BOOK, plan).map((w) => w.word), ["먹다", "보다"]);
  assert.deepEqual(learnBatch(BOOK, { nextIndex: 0, daily: 20 }).map((w) => w.word), BOOK.map((w) => w.word));
  assert.deepEqual(learnBatch(BOOK, { nextIndex: 5, daily: 20 }), []);
});

test("flip-card rounds: only 认识 leaves the round; 不认识/模糊 come back", () => {
  const grades = { "가다": 2, "오다": 0, "먹다": 1, "보다": 2 };
  assert.equal(roundComplete(BOOK.slice(0, 4), grades), true);
  assert.equal(roundComplete(BOOK.slice(0, 4), { "가다": 2 }), false);
  assert.deepEqual(nextLearnRound(BOOK.slice(0, 4), grades).map((w) => w.word), ["오다", "먹다"]);
  assert.deepEqual(nextLearnRound(BOOK.slice(0, 4), { "가다": 2, "오다": 2, "먹다": 2, "보다": 2 }), []);
});

test("quiz choices: correct always present, 4 unique, never the correct as distractor", () => {
  const pool = BOOK.map((w) => w.zh);
  for (let i = 0; i < 20; i++) {
    const choices = buildChoices("去", pool);
    assert.equal(choices.length, 4);
    assert.ok(choices.includes("去"));
    assert.equal(new Set(choices).size, 4);
  }
  const distractors = pickDistractors(pool, "去", 3);
  assert.equal(distractors.length, 3);
  assert.ok(!distractors.includes("去"));
  assert.equal(new Set(distractors).size, 3);
  // A tiny pool still yields 4 choices via generic fallbacks.
  assert.equal(buildChoices("去", ["来"]).length, 4);
});

test("planDay defaults and dayComplete rules", () => {
  const plan = { days: {} };
  const day = planDay(plan, "2026-01-03");
  assert.deepEqual(day, { learned: false, learnedCount: 0, reviewed: false, reviewedCount: 0 });
  assert.equal(planDay(plan, "2026-01-03"), day, "same object on second call");
  assert.equal(dayComplete(plan, "2026-01-03", 5), false, "not learned yet");
  day.learned = true;
  assert.equal(dayComplete(plan, "2026-01-03", 5), false, "learned but reviews still due");
  day.reviewed = true;
  assert.equal(dayComplete(plan, "2026-01-03", 5), true);
  const plan2 = { days: { "2026-01-03": { learned: true, reviewed: false } } };
  assert.equal(dayComplete(plan2, "2026-01-03", 0), true, "nothing due counts as reviewed");
});

test("studyStreak counts complete days, ending today or yesterday", () => {
  const state = {
    plans: {
      "topik-1": {
        days: {
          "2026-01-01": { learned: true, reviewed: true },
          "2026-01-02": { learned: true, reviewed: true },
          "2026-01-03": { learned: true, reviewed: true },
        },
      },
    },
  };
  assert.deepEqual(completeDates(state), ["2026-01-01", "2026-01-02", "2026-01-03"]);
  assert.equal(studyStreak(state, "2026-01-03"), 3);
  assert.equal(studyStreak(state, "2026-01-04"), 3, "today not done yet, streak still shows");
  assert.equal(studyStreak(state, "2026-01-05"), 0, "a missed day breaks the streak");
});

test("todayTasks counts remaining new words and due reviews", () => {
  const state = {
    plans: {
      "topik-1": { bookId: "topik-1", lang: "ko", daily: 20, nextIndex: 40, days: { "2026-01-03": { learned: false, learnedCount: 0, reviewed: false, reviewedCount: 0 } } },
      ielts: { bookId: "ielts", lang: "en", daily: 10, nextIndex: 0, days: { "2026-01-03": { learned: true, learnedCount: 10, reviewed: false, reviewedCount: 0 } } },
    },
    words: {
      ko: [{ word: "가다", meaning: "去", due: "2026-01-03" }, { word: "오다", meaning: "来", due: "2026-01-04" }],
      en: [{ word: "go", meaning: "去", due: "2026-01-02" }, { word: "nope", meaning: "", due: "2026-01-01" }],
    },
  };
  const tasks = todayTasks(state, "2026-01-03");
  assert.equal(tasks.newRemaining, 20, "only the unfinished plan counts");
  assert.equal(tasks.newDone, 10);
  assert.equal(tasks.dueKo, 1);
  assert.equal(tasks.dueEn, 1, "words without a meaning are not quizable");
});

test("planProgress and weekReport: learned/mastered, weekly counts", () => {
  const state = {
    words: {
      ko: [
        { word: "가다", lang: "ko", bookId: "topik-1", streak: 2, learnedDate: "2026-01-02", lastReviewed: "2026-01-03", wrongCount: 0 },
        { word: "오다", lang: "ko", bookId: "topik-1", streak: 1, learnedDate: "2026-01-03", lastReviewed: "", wrongCount: 3 },
        { word: "먹다", lang: "ko", bookId: "topik-1", streak: 0, learnedDate: "2025-12-20", lastReviewed: "2025-12-28", wrongCount: 1 },
        { word: "보다", lang: "ko", bookId: "", streak: 0, learnedDate: "2026-01-03", lastReviewed: "", wrongCount: 0 },
      ],
      en: [
        { word: "go", lang: "en", bookId: "ielts", streak: 0, learnedDate: "2026-01-01", lastReviewed: "2026-01-03", wrongCount: 5 },
      ],
    },
  };
  const progress = planProgress(state, "topik-1", 894);
  assert.equal(progress.learned, 3);
  assert.equal(progress.mastered, 1);
  const report = weekReport(state, "2026-01-03");
  assert.equal(report.learnedWeek, 3, "only book words learned in the last 7 days");
  assert.equal(report.reviewedWeek, 3, "lastReviewed within the last 7 days, 12-28 included");
});

// 错词榜 is gone (it became the 常错的 filter in the 词库 tab); the
// underlying wrongCount data is now consumed by filterWordList.
test("filterWordList: familiarity statuses and 常错的", () => {
  const list = [
    { word: "가다", streak: 0, wrongCount: 0 },
    { word: "오다", streak: 1, wrongCount: 1 },
    { word: "먹다", streak: 2, wrongCount: 3 },
    { word: "보다", streak: 0, wrongCount: 2 },
    { word: "go", streak: 2, wrongCount: 0 },
  ];
  assert.deepEqual(filterWordList(list, "all").map((word) => word.word), ["가다", "오다", "먹다", "보다", "go"]);
  assert.deepEqual(filterWordList(list, "新词").map((word) => word.word), ["가다", "보다"]);
  assert.deepEqual(filterWordList(list, "眼熟").map((word) => word.word), ["오다"]);
  assert.deepEqual(filterWordList(list, "掌握").map((word) => word.word), ["먹다", "go"]);
  assert.deepEqual(filterWordList(list, "wrong").map((word) => word.word), ["먹다", "보다"], "wrongCount >= 2; missed once is not 常错");
  assert.deepEqual(filterWordList(list, "nope"), list);
  assert.deepEqual(filterWordList(null, "掌握"), []);
});
