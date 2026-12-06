import assert from "node:assert/strict";
import test from "node:test";
import { catalog } from "../content/index.js";
import { render } from "../js/views.js";
import { dispatch } from "../js/dispatch.js";
import { ui } from "../js/session.js";
import { exportData, importData, state } from "../js/store.js";

// 转录页分段片(2026-12-06):点一下在本页滚到那一段,不再跳去练习页。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};
const lessonId = catalog.lessons[0].id;

test("transcript segment chips are in-page buttons, not practice links", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0, segSteps: { 0: [0, 1, 2, 3] } };
    const html = render(route(`#/listen/${lessonId}/transcript`));
    // 片是按钮,点的是 goto-segment,不是跳去练习的链接。
    assert.match(html, /<button[^>]*data-act="goto-segment"[^>]*>分段 1/);
    assert.doesNotMatch(html, /<a class="seg-chip"/);
    // 练完的那段还打 ✓。
    assert.match(html, /分段 1 ✓/);
    // 提示改了:点分段就滚到那一段。
    assert.match(html, /点分段就滚到那一段。/);
    assert.doesNotMatch(html, /点分段可以跳去练那一段/);
    // 练习入口还在:顶上“练习”页签还是去练习页的链接。
    assert.match(html, /#\/listen\/[^/]+\/practice\?seg=0&step=0/);
  } finally {
    importData(before);
  }
});

test("goto-segment scrolls to the segment's first line and follows the index", async () => {
  const before = exportData();
  const prevLocation = globalThis.location;
  const prevDocument = globalThis.document;
  const hadDocument = typeof prevDocument !== "undefined";
  const scrolled = [];
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    // 这课 8 句,先按 3 段切好(本地兜底只有 1 段,所以直接存 AI 分段)。
    state.listenSegs[lessonId] = { segments: [[0, 1, 2], [3, 4, 5], [6, 7]], ai: true, at: Date.now() };
    globalThis.location = { hash: `#/listen/${lessonId}/transcript` };
    globalThis.document = {
      getElementById: (id) => {
        scrolled.push(id);
        return { scrollIntoView: (opts) => scrolled.push(opts) };
      },
      querySelector: () => null,
    };
    ui.listenSeg = 0;
    ui.index = 0;
    await dispatch("goto-segment", { dataset: { seg: "1", id: lessonId } });
    assert.equal(ui.listenSeg, 1);
    assert.equal(ui.index, 3, "first line of segment 2");
    assert.ok(scrolled.includes("line-3"), "scrolled to line-3");
    assert.ok(scrolled.some((x) => x && x.block === "center"), "lands mid-screen, clear of the player bar");
  } finally {
    if (prevLocation === undefined) delete globalThis.location;
    else globalThis.location = prevLocation;
    if (hadDocument) globalThis.document = prevDocument;
    else delete globalThis.document;
    importData(before);
  }
});
