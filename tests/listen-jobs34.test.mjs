import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { playerHtml } from "../js/bits.js";
import { catalog } from "../content/index.js";
import { render } from "../js/views.js";
import { ui } from "../js/session.js";
import { exportData, importData, state } from "../js/store.js";

// Job 3 (2026-12-06):精听详情底页按听点点 p1/p2 排版(意群条+重点表达+
// 举一反三+快问+输入条+笔记),跟读按 p3 排版(一次一张卡+已听次数+控制行+
// 其余句子+统计),听力流程里每个词都能点开查词。Job 4:中文翻译打开就自动
// 补(不用点按钮),字幕设置是 显示/单击显示/不显示 三档。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};
const lessonId = catalog.lessons[0].id;
const sheetsSrc = readFileSync(new URL("../js/sheets.js", import.meta.url), "utf8");
const dispatchSrc = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
const bitsSrc = readFileSync(new URL("../js/bits.js", import.meta.url), "utf8");

test("shadowing step renders one card at a time like the p3 screenshot", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/practice?seg=0&step=3`));
    // 一张卡:原文(可点词)+中文、已听次数徽章。
    assert.match(html, /shadow-card-now/);
    assert.match(html, /已听 0 次/);
    assert.match(html, /shadow-text/);
    // 控制行:循环/播放/录音/听录音/倍速/字幕(没录过音,听录音也在,点它会提示先录音)。
    assert.match(html, /data-act="loop"/);
    assert.match(html, /data-act="shadow-start"/);
    assert.match(html, /data-act="record-toggle"/);
    assert.match(html, /data-act="record-play"/);
    assert.match(html, /data-act="listen-rate"/);
    assert.match(html, /data-act="listen-sub"/);
    // 下面是这段其余的句子,点哪句练哪句;底下是统计。
    assert.match(html, /shadow-list/);
    assert.match(html, /data-act="shadow-pick"/);
    assert.match(html, /🎧 已听 0 次 · 🎙 录了 0 句 · ⭐ 收藏 0 句/);
    // 旧的模式按钮没了,发音小标签没了,底下那行发音提示也没了。
    assert.doesNotMatch(html, /放慢/);
    assert.doesNotMatch(html, /缩短/);
    assert.doesNotMatch(html, /先听完再跟/);
    assert.doesNotMatch(html, /先抓节奏/);
    assert.doesNotMatch(html, /link-pill/);
    assert.doesNotMatch(html, /shadow-tip/);
  } finally {
    importData(before);
  }
});

test("words are tappable in transcript, practice, shadowing and retell", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const transcript = render(route(`#/listen/${lessonId}/transcript`));
    assert.match(transcript, /data-act="word"/);
    const intensive = render(route(`#/listen/${lessonId}/practice?seg=0&step=2`));
    assert.match(intensive, /data-act="word"/);
    const shadow = render(route(`#/listen/${lessonId}/practice?seg=0&step=3`));
    assert.match(shadow, /data-act="word"/);
    // 复述默认的开场白是中文(没词可点);放一句英文回复,词就能点了。
    state.listenRetell[lessonId] = { mode: "chat", messages: [{ role: "ai", text: "Tell me what you remember about the blue cup." }] };
    const retell = render(route(`#/listen/${lessonId}/retell`));
    assert.match(retell, /data-act="word"/);
  } finally {
    ui.retell.piece = "";
    importData(before);
  }
});

test("sentence-detail sheet follows the p1/p2 layout", () => {
  // 底页是 DOM 操作(Node 里画不出来),这里查源码里有这些排版件。
  assert.match(sheetsSrc, /chunk-strip/);
  assert.match(sheetsSrc, /chunk-card/);
  assert.match(sheetsSrc, /它在整句里的作用/);
  assert.match(sheetsSrc, /expr-card/);
  assert.match(sheetsSrc, /加入生词/);
  assert.match(sheetsSrc, /sentence-askbar/);
  assert.match(sheetsSrc, /AI 生成，仅供参考/);
  assert.match(sheetsSrc, /这句话适合在什么场景用？/);
  assert.match(sheetsSrc, /再给我几个相似句/);
  assert.match(sheetsSrc, /这里最值得记的表达是什么？/);
  assert.match(sheetsSrc, /句子笔记/);
  assert.match(dispatchSrc, /sentence-chunk/);
  assert.match(dispatchSrc, /sentence-ask-focus/);
});

test("no manual fill-zh button anywhere; translation is automatic", () => {
  const html = playerHtml({
    id: "test-piece",
    lines: [
      { text: "Hello world.", zh: "" },
      { text: "Good morning.", zh: "早上好。" },
    ],
    lang: "en",
  });
  assert.doesNotMatch(html, /补中文翻译/);
  assert.doesNotMatch(bitsSrc, /补中文翻译/);
  assert.doesNotMatch(dispatchSrc, /fill-zh/);
  assert.doesNotMatch(dispatchSrc, /fillMissingZh/);
});

test("subtitle settings: hide / tap-to-reveal apply to transcript and player lines", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    state.settings.captions = "hide";
    state.settings.captionsZh = "tap";
    const hidden = render(route(`#/listen/${lessonId}/transcript`));
    // 原文不显示,翻译单击显示(还没点,都藏着)。
    assert.match(hidden, /class="line-text hidden"/);
    assert.match(hidden, /class="line-zh hidden"/);
    const zhHiddenCount = (hidden.match(/class="line-zh hidden"/g) || []).length;
    assert.ok(zhHiddenCount > 0);
    // 点开第 0 句(再打开还露着),那句的翻译露出来,别的还藏着。
    ui.revealed.add(`${lessonId}:0`);
    const revealed = render(route(`#/listen/${lessonId}/transcript`));
    assert.equal((revealed.match(/class="line-zh hidden"/g) || []).length, zhHiddenCount - 1);
    // 精听页的播放器行也一样按设置藏。
    const intensive = render(route(`#/listen/${lessonId}/practice?seg=0&step=2`));
    assert.match(intensive, /class="src hidden"/);
    assert.match(intensive, /class="zh hidden"/);
    // 字幕按钮开的是设置底页,不是旧的开关/下拉。
    assert.match(hidden, /data-act="subtitle-settings"/);
    assert.match(intensive, /data-act="subtitle-settings"/);
    assert.doesNotMatch(bitsSrc, /data-act="cap"/);
    assert.doesNotMatch(dispatchSrc, /ui\.cap =/);
  } finally {
    ui.revealed.clear();
    importData(before);
  }
});

test("subtitle settings sheet has the three choices per row and Simplified Chinese", () => {
  assert.match(sheetsSrc, /openSubtitleSettings/);
  assert.match(sheetsSrc, /字幕（原文）/);
  assert.match(sheetsSrc, /翻译（译文与解释）/);
  assert.match(sheetsSrc, /单击显示/);
  assert.match(sheetsSrc, /不显示/);
  assert.match(sheetsSrc, /简体中文/);
  assert.match(sheetsSrc, /字幕译文、查词和 AI 解释使用此语言/);
  assert.match(dispatchSrc, /sub-set/);
  assert.match(dispatchSrc, /subtitle-settings/);
});
