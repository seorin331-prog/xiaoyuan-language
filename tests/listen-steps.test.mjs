import assert from "node:assert/strict";
import test from "node:test";
import { catalog } from "../content/index.js";
import { lessonDone } from "../js/progress.js";
import { render } from "../js/views.js";
import { exportData, importData, state } from "../js/store.js";

// 预习生词 step was deleted (2026-12-06): it provided no vocabulary, so
// the imported-material listening flow is now 3 steps for both English and
// Korean — 0 盲听大意, 1 双语精听, 2 影子跟读. The diary flow (6 steps)
// is untouched.
const route = (hash, step) => ({
  parts: hash.replace(/^#\/?/, "").split("/").filter(Boolean),
  query: new URLSearchParams(step === undefined ? "" : `step=${step}`),
});
const lessonId = catalog.lessons[0].id;

test("listen flow has 3 steps and no 预习生词", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    for (const step of [0, 1, 2]) {
      const html = render(route(`#/listen/${lessonId}/${step}`, step));
      assert.doesNotMatch(html, /预习生词/);
      assert.doesNotMatch(html, /预习完成/);
      assert.match(html, /01 · 盲听大意/);
      assert.match(html, /02 · 双语精听/);
      assert.match(html, /03 · 影子跟读/);
      assert.doesNotMatch(html, /04 ·/);
      assert.match(html, /三步都点完成才算这段结束/);
      assert.match(html, /0 \/ 3/);
    }
    // Step buttons follow the diary: steps 0-1 say 下一步 and sit at the
    // bottom-right; step 2 is the lesson finish, so it keeps 跟读完成.
    // The player tools sit behind 更多 on steps 0-1, like diary step 2.
    const step0 = render(route(`#/listen/${lessonId}/0`, 0));
    assert.match(step0, /下一步/);
    assert.match(step0, /listen-next/);
    assert.match(step0, /更多/);
    assert.doesNotMatch(step0, /编辑字幕/);
    assert.match(step0, /正在听第 1 句，共/);
    const step1 = render(route(`#/listen/${lessonId}/1`, 1));
    assert.match(step1, /下一步/);
    assert.match(step1, /listen-next/);
    assert.match(step1, /更多/);
    assert.doesNotMatch(step1, /编辑字幕/);
    assert.doesNotMatch(step1, /逐句听完了/);
    const step2 = render(route(`#/listen/${lessonId}/2`, 2));
    assert.match(step2, /跟读完成/);
    assert.match(step2, /listen-next/);
    // An old step-3 URL clamps to the last step instead of breaking.
    assert.match(render(route(`#/listen/${lessonId}/3`, 3)), /跟读完成/);
  } finally {
    importData(before);
  }
});

test("stored lesson steps migrate from 4-step to 3-step numbering", () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    delete incoming.listenStepsV3;
    incoming.lessons = {
      "old-preview-only": { steps: [0], replays: 0 },
      "old-blind-bilingual": { steps: [0, 1, 2], replays: 0 },
      "old-complete": { steps: [0, 1, 2, 3], replays: 0 },
      "old-shadow-only": { steps: [3], replays: 0 },
    };
    importData(JSON.stringify(incoming));
    // Old step 0 (预习) is dropped; 1->0, 2->1, 3->2.
    assert.deepEqual(state.lessons["old-preview-only"].steps, []);
    assert.deepEqual(state.lessons["old-blind-bilingual"].steps, [0, 1]);
    assert.deepEqual(state.lessons["old-complete"].steps, [0, 1, 2]);
    assert.deepEqual(state.lessons["old-shadow-only"].steps, [2]);
    assert.equal(lessonDone(state.lessons["old-complete"]), true);
    assert.equal(lessonDone(state.lessons["old-blind-bilingual"]), false);
    // Idempotent: importing the migrated state again must not shift again.
    importData(exportData());
    assert.deepEqual(state.lessons["old-complete"].steps, [0, 1, 2]);
    assert.deepEqual(state.lessons["old-blind-bilingual"].steps, [0, 1]);
  } finally {
    importData(before);
  }
});
