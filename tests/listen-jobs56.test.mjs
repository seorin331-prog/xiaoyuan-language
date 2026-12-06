import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fmtTime, linkify } from "../js/util.js";
import { getPhrases, parsePhrases } from "../js/listen-flow.js";
import { catalog } from "../content/index.js";
import { render } from "../js/views.js";
import { exportData, importData, state } from "../js/store.js";

// Job 5 (2026-12-06):转录页悬浮“回到当前”(正在播的句滑出屏幕才露出来),
// 重点短语画彩线(蓝/橙/绿/紫轮着来),点短语开解释 + 加入生词。
// Job 6:转录页时间行(有原音频是时间+可拖滑块,没原音频是第 X 句 / 共 Y 句),
// 右上角下载(有音频下音频,没音频下双语 .txt)和 ••• 菜单。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};
const lessonId = catalog.lessons[0].id;
const dispatchSrc = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
const sheetsSrc = readFileSync(new URL("../js/sheets.js", import.meta.url), "utf8");
const mainSrc = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");

test("transcript has one floating 回到当前 button, not the old text link", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/transcript`));
    assert.match(html, /listen-back-fab/);
    assert.match(html, /回到当前/);
    assert.equal((html.match(/data-act="listen-back"/g) || []).length, 1);
    assert.doesNotMatch(html, /linklike" data-act="listen-back"/);
    // 只有一条回路:悬浮按钮是唯一的回到当前入口。
    assert.doesNotMatch(html, /回到当前句<\/button>/);
  } finally {
    importData(before);
  }
  assert.match(dispatchSrc, /export function updateBackFab/);
  assert.match(dispatchSrc, /fab-hidden/);
  assert.match(mainSrc, /updateBackFab\(\)/);
  assert.match(mainSrc, /addEventListener\("scroll"/);
});

test("parsePhrases groups phrases per line and caps at three", () => {
  const parsed = parsePhrases(JSON.stringify([
    { line: 0, text: "make room for", meaning: "腾出地方" },
    { line: 0, text: "kind of", meaning: "有点" },
    { line: 0, text: "stayed the same", meaning: "保持不变" },
    { line: 0, text: "mourn", meaning: "哀悼" },
    { line: 1, text: "kill off", meaning: "干掉" },
    { line: 9, text: "too far", meaning: "太远了" },
    { line: 1, text: "", meaning: "空的不要" },
    { line: 1, text: "kill off", meaning: "重复的不要" },
  ]), 2);
  assert.deepEqual(Object.keys(parsed).sort(), ["0", "1"]);
  assert.equal(parsed[0].length, 3);
  assert.equal(parsed[0][0].text, "make room for");
  assert.equal(parsed[1].length, 1);
  assert.equal(parsePhrases("not json", 2), null);
  assert.equal(parsePhrases("{}", 2), null);
});

test("getPhrases prefers the sentence-detail expressions, then the piece pass", () => {
  const before = exportData();
  try {
    state.listenPhrases[lessonId] = { 0: [{ text: "make room for", meaning: "腾出地方" }] };
    assert.deepEqual(getPhrases(lessonId, 0), [{ text: "make room for", meaning: "腾出地方" }]);
    assert.deepEqual(getPhrases(lessonId, 1), []);
    state.listenExplain[`${lessonId}:0`] = { expressions: [{ text: "kind of", meaning: "有点", note: "口语里常用" }], chunks: [], parallel: null, questions: [], qa: {} };
    assert.deepEqual(getPhrases(lessonId, 0), [{ text: "kind of", meaning: "有点", note: "口语里常用" }]);
  } finally {
    importData(before);
  }
});

test("linkify underlines key phrases in colour and keeps other words tappable", () => {
  const html = linkify("We need to make room for the new books, kind of.", "en", {
    sentence: "We need to make room for the new books, kind of.",
    phrases: [
      { text: "make room for", meaning: "腾出地方" },
      { text: "kind of", meaning: "有点" },
      { text: "not in the sentence", meaning: "找不到就跳过" },
    ],
  });
  assert.match(html, /class="key-phrase c0" data-act="phrase" data-phrase="make room for" data-meaning="腾出地方"/);
  assert.match(html, /class="key-phrase c1" data-act="phrase" data-phrase="kind of" data-meaning="有点"/);
  assert.doesNotMatch(html, /not in the sentence/);
  // 短语里的词不再是单独的查词按钮,短语外面的词还是。
  assert.doesNotMatch(html, /data-word="make"/);
  assert.doesNotMatch(html, /data-word="room"/);
  assert.match(html, /data-word="We"/);
  assert.match(html, /data-word="books"/);
  // 韩文短语也一样。
  const ko = linkify("한국어를 공부해요.", "ko", { phrases: [{ text: "공부해요", meaning: "在学习" }] });
  assert.match(ko, /class="key-phrase c0" data-act="phrase" data-phrase="공부해요"/);
  assert.doesNotMatch(ko, /data-word="공부해요"/);
});

test("transcript and practice lines render the phrase underlines", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    // 第 1 句是 "Hot tea? The blue cup is clean."(第 0 句没有 blue cup)。
    state.listenPhrases[lessonId] = { 1: [{ text: "blue cup", meaning: "蓝杯子" }] };
    const transcript = render(route(`#/listen/${lessonId}/transcript`));
    assert.match(transcript, /key-phrase c0/);
    const intensive = render(route(`#/listen/${lessonId}/practice?seg=0&step=2`));
    assert.match(intensive, /key-phrase c0/);
  } finally {
    importData(before);
  }
  assert.match(dispatchSrc, /act === "phrase"/);
  assert.match(sheetsSrc, /openPhrase/);
  assert.match(sheetsSrc, /加入生词/);
});

test("fmtTime formats seconds with hours only when needed", () => {
  assert.equal(fmtTime(0), "0:00");
  assert.equal(fmtTime(65), "1:05");
  assert.equal(fmtTime(3599), "59:59");
  assert.equal(fmtTime(3918), "1:05:18");
  assert.equal(fmtTime(NaN), "0:00");
});

test("transcript time row: TTS lessons show sentence progress", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/transcript`));
    assert.match(html, /listen-timerow/);
    assert.match(html, /id="listen-seek"/);
    assert.match(html, /id="listen-time-cur">第 1 句</);
    const total = html.match(/id="listen-time-total">共 (\d+) 句</);
    assert.ok(total, "total sentence count shown");
    assert.match(html, new RegExp(`id="listen-seek"[^>]*max="${Number(total[1]) - 1}"`));
    // 控制行还在:循环/分段/上一句/播放/下一句/倍速/字幕。
    assert.match(html, /data-act="listen-loop"/);
    assert.match(html, /data-act="listen-seg-btn"/);
    assert.match(html, /data-act="listen-play"/);
    assert.match(html, /data-act="listen-next-line"/);
    assert.match(html, /data-act="listen-rate"/);
    assert.match(html, /data-act="subtitle-settings"/);
    assert.doesNotMatch(html, /id="media"/);
  } finally {
    importData(before);
  }
});

test("transcript time row: media pieces show time and a percent slider", () => {
  const before = exportData();
  try {
    state.imports.unshift({
      id: "imp-test", title: "测试音频", lang: "en", status: "ready",
      lines: [
        { text: "Hello world.", zh: "你好，世界。" },
        { text: "Good morning.", zh: "早上好。" },
      ],
      mediaKey: "imp-test-media", mediaKind: "audio", topic: "导入", words: [],
    });
    const html = render(route("#/listen/imp-test/transcript"));
    assert.match(html, /<audio id="media"[^>]*data-media="imp-test-media"/);
    assert.match(html, /id="listen-time-cur">0:00</);
    assert.match(html, /id="listen-time-total">--:--</);
    assert.match(html, /id="listen-seek"[^>]*max="100"/);
  } finally {
    importData(before);
  }
  assert.match(dispatchSrc, /listen-seek/);
  assert.match(dispatchSrc, /export function syncListenTime/);
  assert.match(mainSrc, /syncListenTime/);
  assert.match(mainSrc, /addEventListener\("timeupdate"/);
  assert.match(mainSrc, /addEventListener\("loadedmetadata"/);
});

test("transcript header has download and more buttons", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/transcript`));
    assert.match(html, /data-act="listen-download"[^>]*>↓</);
    assert.match(html, /data-act="listen-more"[^>]*>•••</);
  } finally {
    importData(before);
  }
  assert.match(dispatchSrc, /listen-download/);
  assert.match(dispatchSrc, /downloadPiece/);
  assert.match(dispatchSrc, /idbGet\(piece\.mediaKey\)/);
  assert.match(dispatchSrc, /toTxt\(lines\)/);
  assert.match(sheetsSrc, /openListenMore/);
  assert.match(sheetsSrc, /导出 SRT/);
  assert.match(sheetsSrc, /导出 TXT/);
  assert.match(sheetsSrc, /重新分段/);
  assert.match(sheetsSrc, /复制全文/);
  assert.match(dispatchSrc, /listen-more/);
  assert.match(dispatchSrc, /copy-all/);
});
