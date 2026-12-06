import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { longestWord } from "../js/util.js";
import { ensureListenFlow, ensurePhrases, fallbackPhrases, fillMissingPhrases, getPhrases, localPhrasesForLine, parsePhrases, segKey } from "../js/listen-flow.js";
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
const mainSrc = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");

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
  // 意思空着也收:没写意思也值得画线,点开会提示去看 AI 讲解。
  assert.deepEqual(parsePhrases('[{"line":0,"text":"make room for"}]', 1), { 0: [{ text: "make room for", meaning: "" }] });
});

test("localPhrasesForLine picks phrasal patterns and falls back to the longest word", () => {
  // 3 词固定搭配优先:cup of tea、lot of time。
  assert.deepEqual(localPhrasesForLine("Good morning. A cup of tea, please.", "en"), [{ text: "cup of tea", meaning: "" }]);
  assert.deepEqual(localPhrasesForLine("Thank you. I have a lot of time.", "en"), [{ text: "lot of time", meaning: "" }]);
  // 2 词动词短语:wake up。
  assert.deepEqual(localPhrasesForLine("Please wake up early.", "en"), [{ text: "wake up", meaning: "" }]);
  // 没搭配就标最长的内容词。
  assert.deepEqual(localPhrasesForLine("Hot tea? The blue cup is clean.", "en"), [{ text: "clean", meaning: "" }]);
  assert.deepEqual(localPhrasesForLine("Enjoy the quiet table.", "en"), [{ text: "Enjoy", meaning: "" }]);
  // 韩文:助动词搭配(할 수 있다、가고 싶다),没搭配就标最长的词块。
  assert.deepEqual(localPhrasesForLine("할 수 있어요.", "ko"), [{ text: "할 수 있어요", meaning: "" }]);
  assert.deepEqual(localPhrasesForLine("가고 싶어요.", "ko"), [{ text: "가고 싶어요", meaning: "" }]);
  assert.deepEqual(localPhrasesForLine("이것은 정말 심각한 문제예요.", "ko"), [{ text: "문제예요", meaning: "" }]);
  assert.deepEqual(localPhrasesForLine("", "en"), []);
  assert.deepEqual(localPhrasesForLine("   ", "ko"), []);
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
    // 第 1 句没有预习词命中,本地模式补一条(最长的词 clean)。
    assert.deepEqual(out[1], [{ text: "clean", meaning: "" }]);
    // 没有缓存也不空着了:本地模式给每句都补一条,8 句都有线画。
    delete state.listenWords[segKey(lessonId, 0)];
    const bare = fallbackPhrases(lessonId, lines, "en");
    assert.equal(Object.keys(bare).length, 8);
    assert.deepEqual(bare[0], [{ text: "cup of tea", meaning: "" }]);
    assert.deepEqual(bare[3], [{ text: "sugar", meaning: "" }]);
    assert.deepEqual(bare[5], [{ text: "minutes", meaning: "" }]);
    assert.deepEqual(bare[6], [{ text: "lot of time", meaning: "" }]);
  } finally {
    importData(before);
  }
});

test("getPhrases returns local fallback phrases with no detail, no AI pass, no preview words", () => {
  const before = exportData();
  try {
    state.listenPhrases[lessonId] = fallbackPhrases(lessonId, lines, "en");
    for (let i = 0; i < lines.length; i++) {
      const phrases = getPhrases(lessonId, i);
      assert.ok(phrases.length >= 1, `line ${i} has a phrase`);
    }
    assert.deepEqual(getPhrases(lessonId, 0), [{ text: "cup of tea", meaning: "" }]);
  } finally {
    importData(before);
  }
});

test("transcript renders coloured underlines for all lines using only the fallback", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    state.listenPhrases[lessonId] = fallbackPhrases(lessonId, lines, "en");
    const html = render(route(`#/listen/${lessonId}/transcript`));
    const marks = html.match(/class="key-phrase c[0-3]"/g) || [];
    assert.ok(marks.length >= 8, `expected at least 8 phrase underlines, got ${marks.length}`);
  } finally {
    importData(before);
  }
});

test("fillMissingPhrases tops up lines the AI left empty", () => {
  const filled = fillMissingPhrases(lessonId, { 0: [{ text: "a cup of tea", meaning: "一杯茶" }] }, lines, "en");
  assert.deepEqual(filled[0], [{ text: "a cup of tea", meaning: "一杯茶" }]);
  assert.deepEqual(filled[1], [{ text: "clean", meaning: "" }]);
  assert.deepEqual(filled[6], [{ text: "lot of time", meaning: "" }]);
  assert.equal(Object.keys(filled).length, 8);
});

test("phrase AI pass retries on a timer and logs the failure", () => {
  // 20 秒自动重试:main.js 里有定时器,失败(没有或只有本地兜底)才约。
  assert.match(mainSrc, /function schedulePhraseRetry\(\)/);
  assert.match(mainSrc, /schedulePhraseRetry\(\);/);
  assert.match(mainSrc, /phrasesNeedRetry\(piece\.id\)/);
  assert.match(listenFlowSrc, /export function phrasesNeedRetry\(pieceId\)/);
  // 失败不吞掉:控制台留一句原因。
  assert.match(listenFlowSrc, /console\.warn\("\[phrases\] AI pass failed for"/);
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
    // AI 挑好的完整结果不再重跑(8 句都有短语)。
    state.listenPhrases[lessonId] = { ...fallbackPhrases(lessonId, lines, "en"), at: Date.now() };
    assert.equal(await ensurePhrases(lessonId, lines, "en"), false);
  } finally {
    if (hadDocument) globalThis.document = prevDocument;
    else delete globalThis.document;
    importData(before);
  }
});

test("ensurePhrases tops up a stale sparse stored entry instead of skipping it", async () => {
  const before = exportData();
  const hadDocument = "document" in globalThis;
  const prevDocument = globalThis.document;
  try {
    globalThis.document = {};
    // 旧版存下来的 AI 结果:只有第 0 句,没有 fallback 标记。
    state.listenPhrases[lessonId] = {
      0: [{ text: "a cup of tea", meaning: "一杯茶" }],
      at: Date.now() - 86400000,
    };
    // 打开一次:缺的句子用本地兜底补齐,算一次变化,第 0 句原来的 AI 短语不动。
    assert.equal(await ensurePhrases(lessonId, lines, "en"), true);
    assert.deepEqual(getPhrases(lessonId, 0), [{ text: "a cup of tea", meaning: "一杯茶" }]);
    for (let i = 0; i < lines.length; i++) {
      assert.ok(getPhrases(lessonId, i).length >= 1, `line ${i} has a phrase`);
    }
    // 补完的不是兜底标记,下次打开不再重跑 AI。
    assert.equal(state.listenPhrases[lessonId].fallback, undefined);
    assert.equal(await ensurePhrases(lessonId, lines, "en"), false);
  } finally {
    if (hadDocument) globalThis.document = prevDocument;
    else delete globalThis.document;
    importData(before);
  }
});

test("ensurePhrases leaves a complete stored AI entry untouched", async () => {
  const before = exportData();
  const hadDocument = "document" in globalThis;
  const prevDocument = globalThis.document;
  try {
    globalThis.document = {};
    // 8 句都有 AI 短语(带意思),没有 fallback 标记:完整的 AI 结果。
    const complete = {};
    for (let i = 0; i < lines.length; i++) {
      complete[i] = [{ text: `phrase ${i}`, meaning: `意思 ${i}` }];
    }
    complete.at = Date.now();
    state.listenPhrases[lessonId] = complete;
    const snapshot = JSON.stringify(state.listenPhrases[lessonId]);
    assert.equal(await ensurePhrases(lessonId, lines, "en"), false);
    assert.equal(JSON.stringify(state.listenPhrases[lessonId]), snapshot);
  } finally {
    if (hadDocument) globalThis.document = prevDocument;
    else delete globalThis.document;
    importData(before);
  }
});

test("transcript renders coloured underlines for all lines from a topped-up stale entry", async () => {
  const before = exportData();
  const hadDocument = "document" in globalThis;
  const prevDocument = globalThis.document;
  try {
    globalThis.document = {};
    state.lessons[lessonId] = { steps: [], replays: 0 };
    // 旧版稀疏结果:只有第 0 句。
    state.listenPhrases[lessonId] = {
      0: [{ text: "a cup of tea", meaning: "一杯茶" }],
      at: Date.now() - 86400000,
    };
    // 打开一次(走 hydrate 里 ensurePhrases 那条路):补齐并重画。
    assert.equal(await ensurePhrases(lessonId, lines, "en"), true);
    const html = render(route(`#/listen/${lessonId}/transcript`));
    const marks = html.match(/class="key-phrase c[0-3]"/g) || [];
    assert.ok(marks.length >= 8, `expected at least 8 phrase underlines, got ${marks.length}`);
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

// ensureListenFlow 的 tab 变量(2026-12-06):它直接读了一个从来没声明过的
// tab,浏览器里一打开听力页就 ReferenceError,后台补翻译/画线/分段
// 全停掉;Node 测试里 document 不存在,根本走不到那行,所以一直没发现。
// 线上 8 句只 1 句有线、她那篇韩语长文一直没中文,都是这一个原因。
test("ensureListenFlow derives tab from the URL instead of a free variable", () => {
  assert.match(listenFlowSrc, /const tab = parts\[2\] \|\| "transcript";/);
});

test("ensureListenFlow runs on the transcript page and tops up stale phrases", async () => {
  const before = exportData();
  const prevDoc = globalThis.document;
  const prevLoc = globalThis.location;
  try {
    // 旧版存下来的稀疏结果:只有第 0 句有词组。
    state.listenPhrases[lessonId] = { 0: [{ text: "a cup of tea", meaning: "一杯茶" }] };
    globalThis.document = {};
    globalThis.location = { hash: `#/listen/${lessonId}/transcript` };
    const changed = await ensureListenFlow();
    assert.equal(changed, true, "stale entry is topped up, page re-renders");
    for (let i = 0; i < lines.length; i++) {
      assert.ok(getPhrases(lessonId, i).length >= 1, `line ${i} has a phrase`);
    }
    // 补完就是完整的了,再打开不再重跑。
    assert.equal(await ensureListenFlow(), false);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    if (prevLoc === undefined) delete globalThis.location;
    else globalThis.location = prevLoc;
    importData(before);
  }
});
