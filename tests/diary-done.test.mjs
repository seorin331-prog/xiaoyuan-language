import assert from "node:assert/strict";
import test from "node:test";
import { mergeRecords } from "../js/cloud.js";
import { dayDone } from "../js/progress.js";

// Fixtures are minimal records: mergeRecords normalizes both sides, so
// missing fields get defaults. The two migration flags must be set,
// otherwise normalize() would run the one-time step-index migrations on
// the fixture lesson steps.
function record(patch = {}) {
  return { version: 2, listenStepsV3: true, listenFlowV1: true, ...patch };
}

test("dayDone: all six steps count as done even without completedAt", () => {
  // The exact reported symptom: the map pill and the diary aside both
  // show 6/6 steps, but the day does not count as finished because an
  // account merge dropped completedAt. Step 5 only ever enters a diary
  // day's steps via finishDay, so six steps present means the day was
  // finished.
  assert.equal(dayDone({ diaryDays: { 1: { steps: [0, 1, 2, 3, 4, 5] } } }, 1), true);
  assert.equal(dayDone({ diaryDays: { 1: { steps: [0, 1, 2, 3, 4] } } }, 1), false, "five steps without completedAt is not done");
  assert.equal(dayDone({ diaryDays: { 1: { steps: [0, 1], completedAt: "2026-12-05T10:00:00.000Z" } } }, 1), true, "completedAt still counts on its own");
  assert.equal(dayDone({ diaryDays: {} }, 1), false);
  assert.equal(dayDone({}, 1), false);
});

test("dayDone after merge: a completed day merged with a partial same day stays done", () => {
  const local = record({
    diaryDays: { 1: { steps: [0, 1, 2, 3, 4, 5], missed: [], revealed: true, completedAt: "2026-12-05T10:00:00.000Z" } },
  });
  const cloud = record({
    diaryDays: { 1: { steps: [0, 1], missed: ["x"], revealed: false } },
  });
  const merged = mergeRecords(local, cloud);
  assert.equal(merged.diaryDays[1].completedAt, "2026-12-05T10:00:00.000Z");
  assert.equal(dayDone({ diaryDays: merged.diaryDays }, 1), true);

  // The other direction: the completed copy lives on the cloud side.
  const flipped = mergeRecords(cloud, local);
  assert.equal(flipped.diaryDays[1].completedAt, "2026-12-05T10:00:00.000Z");
  assert.equal(dayDone({ diaryDays: flipped.diaryDays }, 1), true);

  // Already-damaged records: both sides kept the six steps but lost
  // completedAt in an earlier merge. The steps fallback repairs them
  // without inventing a completion date.
  const damagedLocal = record({ diaryDays: { 1: { steps: [0, 1, 2, 3, 4, 5], missed: [], revealed: true } } });
  const damagedCloud = record({ diaryDays: { 1: { steps: [0, 1, 2, 3, 4, 5], missed: ["x"], revealed: true } } });
  const repaired = mergeRecords(damagedLocal, damagedCloud);
  assert.ok(!("completedAt" in repaired.diaryDays[1]), "the merge does not invent a completion date");
  assert.equal(dayDone({ diaryDays: repaired.diaryDays }, 1), true, "six steps alone count as done");
});
