import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { catalog } from "../content/index.js";
import { render } from "../js/views.js";
import { exportData, importData, state } from "../js/store.js";

// 编辑句子(2026-12-06):原来点“编辑句子”后,唯一的出口“完成编辑”藏在整段
// 字幕的最底下,长文章里根本看不到。改成单独一页,照着听点点的编辑页排版
// (返回 + 句子卡片 + 底下 AI 拆分/重置/保存),还是粉粉的可爱风。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};
const lessonId = catalog.lessons[0].id;

test("listen edit screen renders like the 听点点 edit page", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/edit`));
    // 顶上:返回 + 标题 + 新增句子。
    assert.match(html, /编辑句子/);
    assert.match(html, new RegExp(`href="#\\/listen\\/${lessonId}\\/transcript"`));
    assert.match(html, /\+ 新增句子/);
    // 每句一张卡:原文 + 中文输入框,合并/新增句子在卡片下,拆句在卡片上。
    assert.match(html, /edit-src/);
    assert.match(html, /edit-zh/);
    assert.match(html, /合并/);
    assert.match(html, /拆句/);
    assert.match(html, /edit-row-0/);
    // 底下固定的操作条。
    assert.match(html, /AI 拆分/);
    assert.match(html, /重置/);
    assert.match(html, /保存/);
    // 不是旧的内联编辑卡,编辑页上也不显示转录/练习/复述那三个页签。
    assert.doesNotMatch(html, /正在编辑字幕/);
    assert.doesNotMatch(html, /listen-tabs/);
  } finally {
    importData(before);
  }
});

test("edit route is not treated as a legacy step number", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/edit`));
    assert.match(html, /编辑句子/);
    assert.doesNotMatch(html, /盲听大意/);
  } finally {
    importData(before);
  }
});

test("edit entry points go to the edit screen (static guard)", () => {
  // Node 里没有 location,只能静态守住:两个入口都要跳去 #/listen/:id/edit。
  const dispatch = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
  const toggle = dispatch.indexOf('"edit-toggle"');
  assert.ok(toggle > -1);
  assert.match(dispatch.slice(toggle, toggle + 400), /\/edit/);
  const editLine = dispatch.indexOf("function editLine");
  assert.ok(editLine > -1);
  assert.match(dispatch.slice(editLine, editLine + 500), /\/edit/);
  // 新的编辑操作都要有对应的处理。
  for (const act of ["edit-add", "edit-move", "edit-reset", "edit-save"]) {
    assert.ok(dispatch.includes(`"${act}"`), `dispatch must handle ${act}`);
  }
});
