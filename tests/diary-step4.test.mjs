import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { render } from "../js/views.js";
import { shadowIntro } from "../js/shadow.js";
import { catalog } from "../content/index.js";
import { exportData, importData, state } from "../js/store.js";

// Diary step 4 (2026-12-06 22:10):用户不要发音提示了——关键句卡片上的
// 连音/紧音化/鼻音化小标签删掉,跟读按钮不再是灰色默认按钮,卡片也做可爱一点。
// 2026-12-06 22:11 她又说“我不要发音提示”:听力跟读页底下那行
// “注意连读、弱读……”小提示、以及第一次跟读时 shadowIntro 里那两句
// 发音提示也一起删了,只留麦克风怎么允许那句。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};
const lessonId = catalog.lessons[0].id;
const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
const dispatchSrc = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");

test("diary step 4: no pronunciation pills, cute key-line cards, pink shadow button", () => {
  const before = exportData();
  try {
    state.diaryDays[1] = { steps: [0, 1, 2, 3] };
    const html = render(route("#/diary/1/4"));
    // 发音提示全没了:小标签、连音/紧音化/鼻音化字样都不出现。
    assert.doesNotMatch(html, /link-pill/);
    assert.doesNotMatch(html, /连音|紧音化|鼻音化/);
    // 关键句卡片是可爱的粉底虚线卡,韩语那行大一点、绿色。
    assert.match(html, /class="card key-line"/);
    assert.match(html, /class="key-line-ko"/);
    // “跟读这句”是粉色圆角按钮,不再是没 class 的灰色默认按钮。
    assert.match(html, /class="shadow-btn"[^>]*data-act="shadow-start"[^>]*>🎙 跟读这句</);
    assert.doesNotMatch(html, /<button type="button" data-act="shadow-start"/);
    // 下一步、去咖啡馆还在。
    assert.match(html, /下一步/);
    assert.match(html, /去咖啡馆/);
  } finally {
    importData(before);
  }
});

test("listen shadowing step: no pronunciation tip line, controls still there", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/practice?seg=0&step=3`));
    assert.doesNotMatch(html, /shadow-tip/);
    assert.doesNotMatch(html, /注意连读|注意连音/);
    assert.match(html, /shadow-card-now/);
    assert.match(html, /data-act="record-toggle"/);
    assert.match(html, /已听/);
  } finally {
    importData(before);
  }
});

test("shadowIntro: only the mic sentence, no pronunciation tips", () => {
  const text = shadowIntro();
  assert.match(text, /第一次会请求麦克风/);
  assert.match(text, /锁定图标里允许麦克风/);
  assert.doesNotMatch(text, /连读|连音|弱读|收音|重音|半拍/);
});

test("shadow-box buttons are cute pills in dispatch source (no bare grey buttons)", () => {
  // 跟读盒子只在点了“跟读这句”又录了音之后才出现,静态守住它的按钮有 class。
  assert.match(dispatchSrc, /class="shadow-btn"[^>]*data-act="shadow-start"[^>]*>🎙 再跟一次</);
  assert.match(dispatchSrc, /class="shadow-btn soft"[^>]*data-act="save-hard"[^>]*>收下读错的词</);
  assert.doesNotMatch(dispatchSrc, /<button type="button" data-act="shadow-start"/);
  assert.doesNotMatch(dispatchSrc, /<button type="button" data-act="save-hard"/);
});

test("cute shadow CSS exists, dead pill/tip CSS is gone", () => {
  assert.match(css, /\.shadow-btn \{[^}]*background: #F9A8B8/);
  assert.match(css, /\.shadow-btn\.soft \{[^}]*border: 2px solid #F6C9D4/);
  assert.match(css, /\.key-line \{[^}]*border: 2px dashed #F6C9D4/);
  assert.match(css, /\.key-line-ko \{[^}]*"Noto Sans KR"/);
  assert.doesNotMatch(css, /\.link-pill/);
  assert.doesNotMatch(css, /\.link-pills/);
  assert.doesNotMatch(css, /\.shadow-tip/);
});
