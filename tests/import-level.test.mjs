import assert from "node:assert/strict";
import test from "node:test";
import { aiPracticePrompt } from "../js/api.js";
import { render } from "../js/views.js";
import { state } from "../js/store.js";

// 导入页"自己定制"的难度下拉框(2026-12-07):韩语原来只有 TOPIK 1、2,
// 现在是 TOPIK 1-6;生成用的 prompt 原来写死了 TOPIK 1 or TOPIK 2,
// 现在按选中的等级生成。

const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};

const genLevelOptions = (html) => {
  const match = html.match(/<select id="gen-level">([\s\S]*?)<\/select>/);
  return match ? [...match[1].matchAll(/<option>([^<]+)<\/option>/g)].map((item) => item[1]) : [];
};

test("import page: Korean gen-level dropdown offers TOPIK 1-6", () => {
  state.activeLang = "ko";
  try {
    const html = render(route("#/import"));
    assert.deepEqual(genLevelOptions(html), ["TOPIK 1", "TOPIK 2", "TOPIK 3", "TOPIK 4", "TOPIK 5", "TOPIK 6"]);
  } finally {
    state.activeLang = "ko";
  }
});

test("import page: English gen-level dropdown still offers A1-C2", () => {
  state.activeLang = "en";
  try {
    const html = render(route("#/import"));
    assert.deepEqual(genLevelOptions(html), ["A1", "A2", "B1", "B2", "C1", "C2"]);
  } finally {
    state.activeLang = "ko";
  }
});

test("aiPracticePrompt: Korean prompt uses the selected level", () => {
  const prompt = aiPracticePrompt({ lang: "ko", topic: "面试", level: "TOPIK 5", scene: "职场" });
  assert.match(prompt, /TOPIK 5/);
  assert.match(prompt, /advanced/);
  assert.doesNotMatch(prompt, /TOPIK 1 or TOPIK 2/);
});

test("aiPracticePrompt: TOPIK 6 and TOPIK 3 carry the selected level", () => {
  assert.match(aiPracticePrompt({ lang: "ko", topic: "旅行", level: "TOPIK 6", scene: "机场" }), /TOPIK 6/);
  assert.match(aiPracticePrompt({ lang: "ko", topic: "问路", level: "TOPIK 3", scene: "街头" }), /TOPIK 3/);
});

test("aiPracticePrompt: English branch unchanged", () => {
  const prompt = aiPracticePrompt({ lang: "en", topic: "travel", level: "B1", scene: "airport" });
  assert.match(prompt, /CEFR level: B1\./);
  assert.doesNotMatch(prompt, /TOPIK/);
});
