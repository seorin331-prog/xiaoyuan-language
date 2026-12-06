import assert from "node:assert/strict";
import test from "node:test";
import { parseTranslations, splitBatches, translateBatchPrompt } from "../js/api.js";
import { clearTranslationFailure, ensureTranslations, translationStatus } from "../js/listen-flow.js";
import { catalog } from "../content/index.js";
import { render } from "../js/views.js";
import { exportData, importData, state } from "../js/store.js";

// 转录页翻译进度(2026-12-06):“正在补中文…”改成“正在翻译中，已翻译 X/Y 句”,
// 数字跟着每批翻译落地往上涨;补失败了还是那个重试按钮。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};
const lessonId = catalog.lessons[0].id;
const baseLines = catalog.lessons[0].lines;

test("translationStatus counts translated/total among text lines", () => {
  const lines = [
    { text: "Hello.", zh: "你好。" },
    { text: "Thank you.", zh: "谢谢。" },
    { text: "Goodbye.", zh: "" },
    { text: "See you.", zh: "   " },
    { text: "", zh: "" },
  ];
  const st = translationStatus("x", lines);
  assert.equal(st.translated, 2);
  assert.equal(st.total, 4);
  assert.equal(st.missing, 2);
  // 旧字段的意思没变:main.js 的重试调度还靠它们。
  assert.equal(st.working, false);
  assert.equal(st.failed, false);
});

test("transcript note shows live translation progress with counts", () => {
  const before = exportData();
  try {
    state.edits[lessonId] = baseLines.map((line, i) => ({ ...line, zh: i < 3 ? "中文。" : "" }));
    const html = render(route(`#/listen/${lessonId}/transcript`));
    assert.match(html, new RegExp(`正在翻译中，已翻译 3/${baseLines.length} 句`));
    assert.doesNotMatch(html, /正在补中文/);
  } finally {
    importData(before);
  }
});

test("failed pass updates the note per batch and shows the retry button", async () => {
  const before = exportData();
  const prevDocument = globalThis.document;
  const hadDocument = prevDocument !== undefined;
  const noteEl = { dataset: { id: lessonId }, textContent: "" };
  try {
    // Node 里没有真的 document:只给一个假的提示元素,看每批翻完有没有就地改数字。
    globalThis.document = { querySelector: () => noteEl };
    state.edits[lessonId] = baseLines.map((line, i) => ({ ...line, zh: i < 3 ? "中文。" : "" }));
    const ok = await ensureTranslations(lessonId, state.edits[lessonId], "en");
    assert.equal(ok, false, "Node 里连不上 AI,这一遍按失败走");
    assert.equal(translationStatus(lessonId, state.edits[lessonId]).failed, true);
    // 批失败了也不算翻好,数字停在 3/8,但每批都来改过一次。
    assert.equal(noteEl.textContent, `正在翻译中，已翻译 3/${baseLines.length} 句`);
    const html = render(route(`#/listen/${lessonId}/transcript`));
    assert.match(html, /翻译没取到，点一下重试/);
  } finally {
    clearTranslationFailure(lessonId);
    if (hadDocument) globalThis.document = prevDocument;
    else delete globalThis.document;
    importData(before);
  }
});

test("splitBatches chunks lines into batches of the given size", () => {
  assert.deepEqual(splitBatches([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(splitBatches([], 15), []);
  assert.deepEqual(splitBatches(["a"], 15), [["a"]]);
});

test("translate prompt numbers the source lines and demands numbered Chinese only", () => {
  const prompt = translateBatchPrompt({ lang: "ko", lines: ["안녕하세요.", "감사합니다."] });
  assert.match(prompt, /韩语/);
  assert.match(prompt, /简体中文/);
  assert.match(prompt, /1\. 안녕하세요\./);
  assert.match(prompt, /2\. 감사합니다\./);
  assert.match(prompt, /不要多余文字/);
  const en = translateBatchPrompt({ lang: "en", lines: ["Hello."] });
  assert.match(en, /英语/);
});

test("parseTranslations aligns translations by their numbers", () => {
  assert.deepEqual(
    parseTranslations("1. 你好。\n2. 谢谢。\n3. 再见。", 3),
    ["你好。", "谢谢。", "再见。"]
  );
  // Other separators, out of order, and extra lines are tolerated.
  assert.deepEqual(
    parseTranslations("2：谢谢。\n1、你好。\n4. 多余的一句。", 2),
    ["你好。", "谢谢。"]
  );
  // A missing number stays empty so no translation lands on the wrong line.
  assert.deepEqual(parseTranslations("1. 你好。\n3. 再见。", 3), ["你好。", "", "再见。"]);
});

test("parseTranslations falls back to plain lines only when the count matches", () => {
  assert.deepEqual(parseTranslations("你好。\n谢谢。", 2), ["你好。", "谢谢。"]);
  // Wrong count: refuse to guess the alignment.
  assert.deepEqual(parseTranslations("你好。", 2), ["", ""]);
  assert.deepEqual(parseTranslations("", 2), ["", ""]);
  assert.deepEqual(parseTranslations("注意：下面是翻译\n1. 你好。", 2), ["你好。", ""]);
});
