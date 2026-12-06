import assert from "node:assert/strict";
import test from "node:test";
import { dispatch } from "../js/dispatch.js";
import { ui } from "../js/session.js";
import { exportData, importData, state } from "../js/store.js";
import { dayKey } from "../js/util.js";

// Any real study counts toward the week number: finishing a diary step, a
// learn batch, or a review round records a checkin for today (checkIn
// dedupes by date, so several study sessions on one day still count once).
// Past days are not backfilled — no per-day diary-step dates were recorded.
const hasCheckinToday = () => state.checkins.some((item) => item.date === dayKey());

test("checkin: finishing a diary step records today", async () => {
  const before = exportData();
  const locBefore = globalThis.location;
  globalThis.location = { hash: "#/diary/1/0" };
  try {
    assert.equal(hasCheckinToday(), false);
    await dispatch("diary-next", { dataset: { day: "1", step: "0" } });
    assert.equal(hasCheckinToday(), true);
    assert.equal(state.checkins.find((item) => item.date === dayKey()).source, "diary-1");
  } finally {
    if (locBefore === undefined) delete globalThis.location;
    else globalThis.location = locBefore;
    importData(before);
  }
});

test("checkin: re-completing an already-done diary step does not check in", async () => {
  const before = exportData();
  const locBefore = globalThis.location;
  globalThis.location = { hash: "#/diary/1/0" };
  try {
    const incoming = JSON.parse(before);
    incoming.diaryDays = { 1: { steps: [0] } };
    importData(JSON.stringify(incoming));
    assert.equal(hasCheckinToday(), false);
    await dispatch("diary-next", { dataset: { day: "1", step: "0" } });
    assert.equal(hasCheckinToday(), false);
  } finally {
    if (locBefore === undefined) delete globalThis.location;
    else globalThis.location = locBefore;
    importData(before);
  }
});

test("checkin: finishing a learn batch records today", async () => {
  const before = exportData();
  const docBefore = globalThis.document;
  // gradeLearn toasts on completion; the toast needs document in Node.
  globalThis.document = { getElementById: () => null };
  const learnBefore = ui.learn;
  try {
    ui.learn = {
      bookId: "topik-1",
      lang: "ko",
      items: [{ word: "가다", zh: "去", pos: "", ipa: "", example: "", exampleZh: "" }],
      i: 0,
      flipped: false,
      round: 1,
      grades: {},
      done: false,
      total: 1,
    };
    assert.equal(hasCheckinToday(), false);
    await dispatch("learn-grade", { dataset: { grade: "2" } });
    assert.equal(hasCheckinToday(), true);
    assert.equal(state.checkins.find((item) => item.date === dayKey()).source, "learn-topik-1");
  } finally {
    ui.learn = learnBefore;
    if (docBefore === undefined) delete globalThis.document;
    else globalThis.document = docBefore;
    importData(before);
  }
});

test("checkin: finishing a review round records today", async () => {
  const before = exportData();
  const sessionBefore = ui.reviewSession;
  try {
    const incoming = JSON.parse(before);
    incoming.words = {
      ko: [{ id: "ko:rev", word: "가다", lang: "ko", meaning: "去", example: "", streak: 0, wrongCount: 0 }],
      en: [],
    };
    importData(JSON.stringify(incoming));
    ui.reviewSession = {
      lang: "ko",
      items: [{
        id: "ko:rev", word: "가다", lang: "ko", meaning: "去", example: "",
        kind: "listen", choices: ["去", "来", "吃", "看"],
        picked: null, correct: null, graded: null, wrongCounted: false,
      }],
      i: 0, retry: [], done: false, total: 1, correct: 0, wrong: 0,
    };
    assert.equal(hasCheckinToday(), false);
    await dispatch("review-pick", { dataset: { choice: "去" } });
    await dispatch("review-grade", { dataset: { grade: "2" } });
    assert.equal(ui.reviewSession.done, true);
    assert.equal(hasCheckinToday(), true);
    assert.equal(state.checkins.find((item) => item.date === dayKey()).source, "review");
  } finally {
    ui.reviewSession = sessionBefore;
    importData(before);
  }
});
