import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { longestWord } from "../js/util.js";
import { ensurePhrases, fallbackPhrases, getPhrases, parsePhrases, segKey } from "../js/listen-flow.js";
import { catalog } from "../content/index.js";
import { render } from "../js/views.js";
import { ui } from "../js/session.js";
import { exportData, importData, state } from "../js/store.js";

// Bugs 1-3 (2026-12-06,桌面核验后修):转录工具条 AI 讲解开的还是旧底页;
// 跟读缺听录音、下面只露一句关键句、重点词没标出来;词组画线 AI 一失败就
// 整会话锁死,什么线都不画。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};
const lessonId = catalog.lessons[0].id;
const lines = catalog.lessons[0].lines;
const dispatchSrc = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
const listenFlowSrc = readFileSync(new URL("../js/listen-flow.js", import.meta.url), "utf8");

test("transcript AI 讲解 opens the new sentence sheet, not the old one", () => {
  // 转录工具条和精听点句子走同一条路:都开 openSentenceDetail(新底页)。
  assert.match(dispatchSrc, /act === "sentence-detail"\) \{[\s\S]{0,200}return openSentenceDetail\(el\);/);
  assert.match(dispatchSrc, /function explainCurrent\(el\) \{[\s\S]{0,500}return openSentenceDetail\(el\);/);
  // 旧底页在 dispatch 里没有调用方了。
  assert.doesNotMatch(dispatchSrc, /openExplain\(/);
});

test("shadowing always shows 听录音, lists the whole segment, highlights a word", () => {
  const before = exportData();
  const prevShadowLine = ui.shadowLine;
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/practice?seg=0&step=3`));
    // 没录过音,听录音按钮也在(点它会提示先录音)。
    assert.match(html, /data-act="record-play"/);
    assert.match(html, /听录音/);
    // 这段 8 句,当前是第 0 句,下面列出其余 7 句(不只是关键句)。
    assert.equal((html.match(/data-act="shadow-pick"/g) || []).length, 7);
    // 没看过讲解也没有画线短语,最长的词 morning 也亮着。
    assert.match(html, /class="word key"[^>]*>morning</);
    // 点一句非关键句(第 5 句),卡片就切过去。
    ui.shadowLine = 5;
    const picked = render(route(`#/listen/${lessonId}/practice?seg=0&step=3`));
    assert.match(picked, /It will be ready in two minutes\./);
    assert.equal((picked.match(/data-act="shadow-pick"/g) || []).length, 7);
    // 有画线短语时,高亮用的是那句的重点短语。
    state.listenPhrases[lessonId] = { 0: [{ text: "a cup of tea", meaning: "一杯茶" }] };
    ui.shadowLine = 0;
    const phrased = render(route(`#/listen/${lessonId}/practice?seg=0&step=3`));
    assert.match(phrased, /class="word key"[^>]*>cup</);
  } finally {
    ui.shadowLine = prevShadowLine;
    importData(before);
  }
});

test("longestWord picks the longest word of a sentence", () => {
  assert.equal(longestWord("Good morning. A cup of tea, please.", "en"), "morning");
  assert.equal(longestWord("Hot tea? The blue cup is clean.", "en"), "clean");
  assert.equal(longestWord("", "en"), "");
});

test("parsePhrases tolerates prose around the JSON and a wrapped object", () => {
  const wrapped = parsePhrases('好的,这是挑好的短语:\n```json\n[{"line":0,"text":"make room for","meaning":"腾出地方"}]\n```\n希望对你有帮助。', 2);
  assert.deepEqual(wrapped, { 0: [{ text: "make room for", meaning: "腾出地方" }] });
  const objectWrapped = parsePhrases('{"phrases":[{"line":1,"text":"kind of","meaning":"有点"}]}', 2);
  assert.deepEqual(objectWrapped, { 1: [{ text: "kind of", meaning: "有点" }] });
  assert.equal(parsePhrases("not json", 2), null);
  assert.deepEqual(parsePhrases("[]", 2), {});
});

test("fallbackPhrases derives per-line phrases from cached preview words", () => {
  const before = exportData();
  try {
    // 蓝杯子这课 8 句本地分一段,预习词 cup of 在第 0 句,window 在第 2 句。
    state.listenWords[segKey(lessonId, 0)] = {
      words: [
        { word: "cup of", meaning: "一杯" },
        { word: "window", meaning: "窗户" },
        { word: "banana", meaning: "香蕉" },
      ],
    };
    const out = fallbackPhrases(lessonId, lines, "en");
    assert.deepEqual(out[0], [{ text: "cup of", meaning: "一杯" }]);
    assert.deepEqual(out[2], [{ text: "window", meaning: "窗户" }]);
    assert.equal(out[1], undefined);
    // 没有缓存就空着,不编造。
    delete state.listenWords[segKey(lessonId, 0)];
    assert.deepEqual(fallbackPhrases(lessonId, lines, "en"), {});
  } finally {
    importData(before);
  }
});

test("ensurePhrases falls back locally when AI fails, and retries on the next open", async () => {
  const before = exportData();
  const hadDocument = "document" in globalThis;
  const prevDocument = globalThis.document;
  try {
    // Node 里没有 location,askAI 一定抛错,正好走 AI 失败那条路。
    globalThis.document = {};
    state.listenWords[segKey(lessonId, 0)] = {
      words: [{ word: "cup of", meaning: "一杯" }],
    };
    // 第一次:AI 失败,兜底存下来,标 fallback,算一次变化。
    assert.equal(await ensurePhrases(lessonId, lines, "en"), true);
    assert.equal(state.listenPhrases[lessonId].fallback, true);
    assert.deepEqual(getPhrases(lessonId, 0), [{ text: "cup of", meaning: "一杯" }]);
    // 再打开一次:AI 再试一次(没锁死),还是失败,兜底没变就不重画。
    assert.equal(await ensurePhrases(lessonId, lines, "en"), false);
    // AI 挑好的结果不再重跑。
    state.listenPhrases[lessonId] = { 0: [{ text: "a cup of tea", meaning: "一杯茶" }], at: Date.now() };
    assert.equal(await ensurePhrases(lessonId, lines, "en"), false);
  } finally {
    if (hadDocument) globalThis.document = prevDocument;
    else delete globalThis.document;
    importData(before);
  }
});

test("phrase failure is not latched for the session", () => {
  assert.doesNotMatch(listenFlowSrc, /phrasesFailed/);
  assert.match(listenFlowSrc, /fallback: true/);
});
