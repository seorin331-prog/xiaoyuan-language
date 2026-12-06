import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadWordbook } from "../content/wordbooks/index.js";
import { render } from "../js/views.js";
import { exportData, importData, state } from "../js/store.js";
import { ui } from "../js/session.js";
import { dayKey } from "../js/util.js";
import { ensurePlan, planDay } from "../js/study-plan.js";

// “今天的新词”翻卡片页(2026-12-06):手机上底下五个按钮(上一个 / 认识 /
// 模糊 / 不认识 / 下一个)要排在一行里,不许折成两行。翻开状态才有五个
// 钮,没翻开只有三个,所以测翻开的那一面。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};

test("learn page: flipped card shows all five buttons in one row container", async () => {
  const before = exportData();
  const prevLearn = ui.learn;
  try {
    const words = await loadWordbook("topik-1");
    assert.ok(words?.length, "topik-1 words load");
    // 今天还没背完,不然画的是“今天完成”页而不是卡片。
    planDay(ensurePlan(state, "topik-1", "ko"), dayKey()).learned = false;
    ui.learn = { bookId: "topik-1", lang: "ko", items: words.slice(0, 5), i: 0, flipped: true, round: 1, grades: {}, done: false, total: 5 };
    const html = render(route("#/learn/topik-1"));
    const row = html.match(/<div class="vocab-swipe-controls learn-controls">([\s\S]*?)<\/div>/);
    assert.ok(row, "learn controls row renders with learn-controls class");
    assert.equal((row[1].match(/<button/g) || []).length, 5, "five buttons in the row");
    for (const label of ["← 上一个", "认识", "模糊", "不认识", "下一个 →"]) {
      assert.match(row[1], new RegExp(label), `button ${label} present`);
    }
    // 认识还是绿的 primary。
    assert.match(row[1], /<button[^>]*class="primary"[^>]*data-act="learn-grade" data-grade="2">认识<\/button>/);
  } finally {
    ui.learn = prevLearn;
    importData(before);
  }
});

test("diary vocab card: the same five buttons in one row on mobile", () => {
  const before = exportData();
  try {
    const html = render(route("#/diary/1/1"));
    const row = html.match(/<div class="vocab-swipe-controls">([\s\S]*?)<\/div>/);
    assert.ok(row, "diary vocab controls row renders");
    assert.equal((row[1].match(/<button/g) || []).length, 5, "five buttons in the row");
    for (const label of ["← 上一个", "发音", "加入生词本", "还不熟", "下一个 →"]) {
      assert.match(row[1], new RegExp(label), `button ${label} present`);
    }
  } finally {
    importData(before);
  }
});

test("learn controls CSS: one non-wrapping flex row, buttons share the width", () => {
  const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  // 不只背词页,日记里那张翻卡片也用同一排五个钮,所以规则不绑
  // learn-controls,所有 .vocab-swipe-controls 都是一行不折行。
  assert.match(css, /\.vocab-swipe-controls\{flex-wrap:nowrap\}/);
  assert.match(css, /\.vocab-swipe-controls button\{flex:1 1 0;min-width:0;white-space:nowrap\}/);
  // 手机上再收紧一点(间距和内边距),五个钮才挤得下。2026-12-06 日记
  // 第 1 步在 390px 上溢出 111px:钮的字 11px 时最宽的“加入生词本”
  // 要 89px,五个钮一行塞不下,改成 10px 字 + 1px 内边距 + 3px 间距。
  // 内边距必须用 .primary/.secondary 的高特指选择器:文件后面的
  // button.primary/button.secondary 规则(padding 12px 20px)与
  // .vocab-swipe-controls button 特指度相同、位置更靠后,会盖掉它。
  assert.match(css, /\.vocab-swipe-controls\{gap:3px\}/);
  assert.match(css, /\.vocab-swipe-controls button\.primary, \.vocab-swipe-controls button\.secondary\{padding:9px 1px\}/);
  assert.match(css, /\.vocab-swipe-controls button\{font-size:10px\}/);
});
