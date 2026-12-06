import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  decideSync,
  isEmptyState,
  mergeRecords,
  signOutAccount,
} from "../js/cloud.js";
import { importData, resetLocalRecord, snapshotState, state } from "../js/store.js";

// Fixtures are minimal records: mergeRecords normalizes both sides, so
// missing fields get defaults. The two migration flags must be set,
// otherwise normalize() would run the one-time step-index migrations on
// the fixture lesson steps.
function record(patch = {}) {
  return { version: 2, listenStepsV3: true, listenFlowV1: true, ...patch };
}

function word(id, patch = {}) {
  const lang = id.split(":")[0];
  return {
    id,
    word: id.slice(3),
    lang,
    pos: "",
    ipa: "",
    meaning: "",
    example: "",
    exampleZh: "",
    sourceSentence: "",
    sourceLesson: "",
    contextMeaning: "",
    collocation: "",
    synonym: "",
    antonym: "",
    created: "2026-12-01",
    learnedDate: "2026-12-01",
    lastReviewed: "",
    bookId: "",
    streak: 0,
    wrongCount: 0,
    lapses: 0,
    unstable: true,
    reviews: 0,
    ...patch,
  };
}

// Mutating tests run against the shared module state: snapshot before,
// restore after, so tests stay independent.
function withState(patch, fn) {
  const before = snapshotState(state);
  try {
    importData(record(patch));
    return fn();
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
  }
}

test("mergeRecords: diary days, checkins and lessons union", () => {
  const local = record({
    diaryDays: {
      1: { steps: [0, 1], missed: ["a"], revealed: true },
      2: { steps: [0], missed: ["a"], revealed: false },
    },
    checkins: [{ date: "2026-12-01", source: "diary", lang: "ko" }],
    lessons: {
      "en-blue-cup": { steps: [1], replays: 1, listens: 3, reads: 0, gistCorrect: 0, gistTotal: 0, resume: 0, segSteps: { 0: [1] }, lineListens: { 0: 2 } },
    },
  });
  const cloud = record({
    diaryDays: {
      2: { steps: [1, 2], missed: ["b"], revealed: true },
      3: { steps: [0], missed: [], revealed: false },
    },
    checkins: [
      { date: "2026-12-02", source: "lesson", lang: "en" },
      { date: "2026-12-01", source: "lesson", lang: "ko" },
    ],
    lessons: {
      "en-blue-cup": { steps: [2, 3], replays: 0, listens: 5, reads: 1, gistCorrect: 1, gistTotal: 1, resume: 2, segSteps: { 0: [2], 1: [0] }, lineListens: { 0: 4, 1: 1 } },
      other: { steps: [0], replays: 0, listens: 0, reads: 0, gistCorrect: 0, gistTotal: 0, resume: 0 },
    },
  });
  const merged = mergeRecords(local, cloud);
  assert.deepEqual(merged.diaryDays[1], { steps: [0, 1], missed: ["a"], revealed: true });
  assert.deepEqual(merged.diaryDays[2], { steps: [0, 1, 2], missed: ["a", "b"], revealed: true });
  assert.deepEqual(merged.diaryDays[3], { steps: [0], missed: [], revealed: false });
  assert.equal(merged.checkins.length, 2);
  assert.equal(merged.checkins.find((c) => c.date === "2026-12-01").source, "diary", "same-day checkin keeps the local entry");
  const lesson = merged.lessons["en-blue-cup"];
  assert.deepEqual(lesson.steps, [1, 2, 3]);
  assert.equal(lesson.listens, 5, "listen counts take the max, never the sum");
  assert.equal(lesson.reads, 1);
  assert.equal(lesson.resume, 2);
  assert.deepEqual(lesson.segSteps[0], [1, 2]);
  assert.deepEqual(lesson.segSteps[1], [0]);
  assert.equal(lesson.lineListens[0], 4);
  assert.equal(lesson.lineListens[1], 1);
  assert.ok(merged.lessons.other, "a lesson only on the cloud side is kept");
});

test("mergeRecords: diary completedAt survives the merge", () => {
  const local = record({
    diaryDays: {
      1: { steps: [0, 1, 2, 3, 4, 5], missed: [], revealed: true, completedAt: "2026-12-05T10:00:00.000Z" },
      2: { steps: [0, 1, 2, 3, 4, 5], missed: [], revealed: true, completedAt: "2026-12-04T09:00:00.000Z" },
      3: { steps: [0, 1], missed: [], revealed: false },
    },
  });
  const cloud = record({
    diaryDays: {
      1: { steps: [0, 1], missed: ["x"], revealed: false },
      2: { steps: [0, 1, 2, 3, 4, 5], missed: [], revealed: true, completedAt: "2026-12-06T08:00:00.000Z" },
      3: { steps: [0, 1], missed: [], revealed: false },
    },
  });
  const merged = mergeRecords(local, cloud);
  assert.equal(merged.diaryDays[1].completedAt, "2026-12-05T10:00:00.000Z", "completedAt kept when only one side has it");
  assert.deepEqual(merged.diaryDays[1].steps, [0, 1, 2, 3, 4, 5]);
  assert.equal(merged.diaryDays[2].completedAt, "2026-12-04T09:00:00.000Z", "the earlier completion date wins when both sides have one");
  assert.ok(!("completedAt" in merged.diaryDays[3]), "no completedAt key when neither side finished the day");
});

test("mergeRecords: words take the higher familiarity, nickname follows mergeNickname", () => {
  const local = record({
    words: {
      ko: [word("ko:안녕", { streak: 2, wrongCount: 0, lapses: 0, reviews: 3, lastReviewed: "2026-12-05", lastGrade: 2, meaning: "你好" })],
      en: [],
    },
    user: { nickname: "弋杨", nicknameAt: 100, createdAt: 1000 },
    settings: { uiLang: "en" },
    devices: [{ id: "dev-local", name: "手机浏览器", primary: true, lastSeen: 1 }],
  });
  const cloud = record({
    words: {
      ko: [
        word("ko:안녕", { streak: 0, wrongCount: 3, lapses: 1, reviews: 5, lastReviewed: "2026-12-06", lastGrade: 0 }),
        word("ko:감사합니다", { streak: 1, wrongCount: 0, lapses: 0, reviews: 1 }),
      ],
      en: [],
    },
    user: { nickname: "小源", nicknameAt: 50, createdAt: 2000 },
    settings: { uiLang: "zh" },
    devices: [{ id: "dev-cloud", name: "桌面浏览器", primary: true, lastSeen: 2 }],
  });
  const merged = mergeRecords(local, cloud);
  const hello = merged.words.ko.find((w) => w.id === "ko:안녕");
  assert.equal(hello.streak, 2, "familiarity takes the higher side");
  assert.equal(hello.wrongCount, 3, "the often-wrong flag is kept too");
  assert.equal(hello.lapses, 1);
  assert.equal(hello.reviews, 5);
  assert.equal(hello.lastReviewed, "2026-12-06", "the most recent review date wins");
  assert.equal(hello.meaning, "你好", "local text wins when it has content");
  assert.equal(hello.unstable, false, "streak 2 with fewer than 2 lapses is stable");
  assert.ok(merged.words.ko.find((w) => w.id === "ko:감사합니다"), "a word only on the cloud side is kept");
  assert.equal(merged.user.nickname, "弋杨", "the more recently changed nickname wins");
  assert.equal(merged.user.nicknameAt, 100);
  assert.equal(merged.user.createdAt, 1000, "the earlier creation time is kept");
  assert.equal(merged.settings.uiLang, "en", "this device's settings win");
  assert.deepEqual(merged.devices.map((d) => d.id), ["dev-local"], "the cloud device list never overwrites this device's");
});

test("mergeRecords: stats, plans, listen caches and text conflicts", () => {
  const local = record({
    stats: { studyMs: 100, passiveMs: 0, blindCorrect: 1, blindTotal: 2, shadowSum: 10, shadowN: 2, vocabReuse: 0 },
    plans: { "topik-1": { bookId: "topik-1", lang: "ko", daily: 20, targetDate: "2026-12-31", nextIndex: 5, days: { "2026-12-01": { learned: true, learnedCount: 10, reviewed: false, reviewedCount: 0 } } } },
    listenSegs: { p1: { segments: [[0, 1]], ai: false, at: 1 } },
    listenWords: { "p1:0": { words: [{ word: "hello" }], at: 1 } },
    listenNotes: { "p1:0": "local note" },
    listenRetell: { p1: { messages: [{ role: "user", text: "hi" }, { role: "ai", text: "hello" }], at: 1 } },
    listenFavs: { "p1:0": { at: 5 } },
    edits: { p1: [{ text: "local line" }] },
    imports: [{ id: "imp1", status: "ready", title: "local" }],
  });
  const cloud = record({
    stats: { studyMs: 50, passiveMs: 30, blindCorrect: 3, blindTotal: 3, shadowSum: 4, shadowN: 5, vocabReuse: 1 },
    plans: { "topik-1": { bookId: "topik-1", lang: "ko", daily: 30, targetDate: "", nextIndex: 8, days: { "2026-12-01": { learned: false, learnedCount: 4, reviewed: true, reviewedCount: 2 }, "2026-12-02": { learned: true, learnedCount: 20, reviewed: false, reviewedCount: 0 } } } },
    listenSegs: { p1: { segments: [[0], [1]], ai: true, at: 2 } },
    listenWords: { "p1:0": { words: [{ word: "world" }], at: 2 } },
    listenNotes: { "p1:0": "cloud note" },
    listenRetell: { p1: { messages: [{ role: "user", text: "hey" }], at: 2 } },
    listenFavs: { "p1:0": { at: 3 }, "p1:1": { at: 4 } },
    edits: { p1: [{ text: "cloud line" }] },
    imports: [{ id: "imp1", status: "ready", title: "cloud" }, { id: "imp2", status: "ready", title: "only cloud" }],
  });
  const merged = mergeRecords(local, cloud);
  assert.equal(merged.stats.studyMs, 100);
  assert.equal(merged.stats.passiveMs, 30);
  assert.equal(merged.stats.shadowN, 5);
  const plan = merged.plans["topik-1"];
  assert.equal(plan.daily, 20, "the local daily target wins");
  assert.equal(plan.targetDate, "2026-12-31");
  assert.equal(plan.nextIndex, 8, "progress takes the max");
  assert.deepEqual(plan.days["2026-12-01"], { learned: true, learnedCount: 10, reviewed: true, reviewedCount: 2 });
  assert.ok(plan.days["2026-12-02"], "a plan day only on the cloud side is kept");
  assert.equal(merged.listenSegs.p1.ai, true, "the AI segmentation wins over the local fallback");
  assert.equal(merged.listenSegs.p1.segments.length, 2);
  assert.deepEqual(merged.listenWords["p1:0"].words.map((w) => w.word).sort(), ["hello", "world"]);
  assert.equal(merged.listenNotes["p1:0"], "local note", "a note conflict keeps the local copy");
  assert.equal(merged.listenRetell.p1.messages.length, 2, "a retell conflict keeps the longer conversation");
  assert.deepEqual(Object.keys(merged.listenFavs).sort(), ["p1:0", "p1:1"]);
  assert.equal(merged.listenFavs["p1:0"].at, 3, "the earlier mark time is kept");
  assert.deepEqual(merged.edits.p1, [{ text: "local line" }], "an edited transcript conflict keeps the local copy");
  assert.equal(merged.imports.find((i) => i.id === "imp1").title, "local");
  assert.ok(merged.imports.find((i) => i.id === "imp2"), "an import only on the cloud side is kept");
});

test("mergeRecords: idempotent, and inputs are never mutated", () => {
  const local = record({
    diaryDays: { 1: { steps: [0], missed: [], revealed: false } },
    words: { ko: [word("ko:안녕", { streak: 1, wrongCount: 1 })], en: [] },
    checkins: [{ date: "2026-12-01", source: "diary", lang: "ko" }],
  });
  const cloud = record({
    diaryDays: { 2: { steps: [0], missed: [], revealed: false } },
    words: { ko: [word("ko:안녕", { streak: 2, wrongCount: 0 })], en: [] },
    checkins: [{ date: "2026-12-02", source: "lesson", lang: "ko" }],
  });
  const localBefore = JSON.stringify(local);
  const cloudBefore = JSON.stringify(cloud);
  const once = mergeRecords(local, cloud);
  const twice = mergeRecords(once, cloud);
  assert.deepEqual(twice, once, "merging the result with the cloud side again changes nothing");
  const twiceLocal = mergeRecords(local, once);
  assert.deepEqual(twiceLocal, once, "merging the result with the local side again changes nothing");
  assert.equal(JSON.stringify(local), localBefore, "the local input is untouched");
  assert.equal(JSON.stringify(cloud), cloudBefore, "the cloud input is untouched");
});

test("mergeRecords: an unusable cloud record falls back to local", () => {
  const local = record({ diaryDays: { 1: { steps: [0], missed: [], revealed: false } } });
  assert.deepEqual(mergeRecords(local, null).diaryDays, { 1: { steps: [0], missed: [], revealed: false } });
  assert.deepEqual(mergeRecords(local, { version: 1, diaryDays: { 2: { steps: [0] } } }).diaryDays, { 1: { steps: [0], missed: [], revealed: false } });
  assert.deepEqual(mergeRecords(local, "garbage").diaryDays, { 1: { steps: [0], missed: [], revealed: false } });
});

test("decideSync + pull: an empty local record takes the cloud copy", () => {
  const cloudRecord = record({
    diaryDays: { 5: { steps: [0, 1], missed: [], revealed: true } },
    words: { ko: [word("ko:감사합니다", { streak: 1 })], en: [] },
  });
  assert.deepEqual(
    decideSync({ localEmpty: true, cloudRow: { data: cloudRecord, updated_at: "2026-12-06T00:00:00Z" } }),
    { action: "pull", reason: "local-empty" },
  );
  withState({}, () => {
    assert.equal(isEmptyState(state), true);
    importData(cloudRecord);
    assert.deepEqual(Object.keys(state.diaryDays), ["5"]);
    assert.equal(state.words.ko[0].id, "ko:감사합니다");
  });
});

test("resetLocalRecord: wipes learning, keeps a fresh guest identity", () => {
  withState(
    {
      diaryDays: { 1: { steps: [0], missed: [], revealed: false } },
      words: { ko: [word("ko:안녕", { streak: 2 })], en: [] },
      checkins: [{ date: "2026-12-01", source: "diary", lang: "ko" }],
      user: { nickname: "弋杨", nicknameAt: 100 },
    },
    () => {
      assert.equal(isEmptyState(state), false);
      resetLocalRecord();
      assert.equal(isEmptyState(state), true, "no learning survives a logout reset");
      assert.deepEqual(state.diaryDays, {});
      assert.deepEqual(state.words, { ko: [], en: [] });
      assert.deepEqual(state.checkins, []);
      assert.equal(state.user.nickname, "小源的同学");
      assert.match(state.user.id, /^user-/, "a fresh local user id is assigned");
    },
  );
});

test("signOutAccount without a session never wipes guest data", async () => {
  // The guard: resetLocalRecord only runs when a session existed. A guest
  // tapping sign-out (or a stale button) must not lose local progress.
  // (withState is sync-only, so this async test snapshots by hand.)
  const before = snapshotState(state);
  try {
    importData(record({
      diaryDays: { 1: { steps: [0], missed: [], revealed: false } },
      words: { ko: [word("ko:안녕", { streak: 2 })], en: [] },
    }));
    const result = await signOutAccount();
    assert.equal(result.ok, true);
    assert.equal(isEmptyState(state), false, "guest data is untouched when nobody was logged in");
    assert.deepEqual(Object.keys(state.diaryDays), ["1"]);
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
  }
});

test("KEY REGRESSION: A logs out, B logs in on the same device — B sees only B", () => {
  const aRecord = record({
    diaryDays: { 1: { steps: [0, 1], missed: [], revealed: true } },
    words: { ko: [word("ko:안녕", { streak: 2 })], en: [] },
    checkins: [{ date: "2026-12-01", source: "diary", lang: "ko" }],
    user: { nickname: "A同学", nicknameAt: 100 },
  });
  const bRecord = record({
    diaryDays: { 5: { steps: [0], missed: [], revealed: false } },
    words: { ko: [word("ko:감사합니다", { streak: 1 })], en: [] },
    checkins: [{ date: "2026-12-03", source: "diary", lang: "ko" }],
    user: { nickname: "B同学", nicknameAt: 200 },
  });
  withState({}, () => {
    // A used this device: A's record is local.
    importData(aRecord);
    assert.equal(state.words.ko[0].id, "ko:안녕");
    // A logs out: the local copy is wiped (what signOutAccount does once
    // the session is gone), the cloud row is untouched.
    resetLocalRecord();
    assert.equal(isEmptyState(state), true);
    // B logs in: local is empty, so the decision is a pull of B's row.
    assert.deepEqual(
      decideSync({ localEmpty: isEmptyState(state), cloudRow: { data: bRecord, updated_at: "2026-12-06T00:00:00Z" } }),
      { action: "pull", reason: "local-empty" },
    );
    importData(bRecord);
    assert.deepEqual(Object.keys(state.diaryDays), ["5"], "no trace of A's diary");
    assert.deepEqual(state.words.ko.map((w) => w.id), ["ko:감사합니다"], "no trace of A's words");
    assert.deepEqual(state.checkins.map((c) => c.date), ["2026-12-03"], "no trace of A's checkins");
    assert.equal(state.user.nickname, "B同学");
  });
  // Negative control: without the logout reset, B's login would have
  // merged A's leftover local record into B's account — the reset is
  // what prevents the leak.
  const leaked = mergeRecords(aRecord, bRecord);
  assert.ok(leaked.words.ko.find((w) => w.id === "ko:안녕"), "a merge of the leftover record would have mixed A into B");
  assert.ok(leaked.diaryDays[1], "A's diary day would have leaked too");
});

test("toasts: login says merged on merge, logout says the device copy is cleared", () => {
  const dispatch = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
  assert.match(dispatch, /本地记录已并进账号/, "the login toast names the merge");
  assert.match(dispatch, /账号的记录保存在云端，这台设备上已清空/, "the logout toast says the device copy is cleared");
  assert.doesNotMatch(dispatch, /已退出登录，学习记录还保存在这台设备/, "the old logout wording is gone");
  const cloud = readFileSync(new URL("../js/cloud.js", import.meta.url), "utf8");
  assert.match(cloud, /resetLocalRecord\(\)/, "signOutAccount clears the local record");
});
