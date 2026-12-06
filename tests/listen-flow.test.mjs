import assert from "node:assert/strict";
import test from "node:test";
import {
  RETELL_OPENER,
  getSegments,
  lineKey,
  markPracticeStep,
  nextPracticeStep,
  parsePreviewWords,
  parseSegments,
  parseSentenceDetail,
  practiceCount,
  retellPrompt,
  segKey,
  segStepsOf,
  segmentDone,
  segmentLinesLocal,
} from "../js/listen-flow.js";
import { exportData, importData, lessonProgress, state } from "../js/store.js";

const lines = (count, withTime = false) =>
  Array.from({ length: count }, (_, i) => ({
    text: `Sentence ${i + 1}.`,
    zh: `第 ${i + 1} 句。`,
    ...(withTime ? { start: i * 5, end: i * 5 + 2 } : {}),
  }));

test("segmentLinesLocal groups 4-8 lines and merges a short tail", () => {
  assert.deepEqual(segmentLinesLocal(lines(6)), [[0, 1, 2, 3, 4, 5]]);
  assert.deepEqual(segmentLinesLocal(lines(12)), [
    [0, 1, 2, 3, 4, 5, 6, 7],
    [8, 9, 10, 11],
  ]);
  // 9 lines: the 1-line tail merges back into the first group.
  assert.deepEqual(segmentLinesLocal(lines(9)), [[0, 1, 2, 3, 4, 5, 6, 7, 8]]);
  assert.deepEqual(segmentLinesLocal([]), []);
});

test("segmentLinesLocal splits on long pauses", () => {
  const timed = lines(9, true);
  // Line 4 starts 13 seconds after line 3 ends (30 vs 17): a real pause.
  timed[4].start = 30;
  timed[4].end = 32;
  for (let i = 5; i < 9; i++) {
    timed[i].start = 32 + (i - 4) * 5;
    timed[i].end = timed[i].start + 2;
  }
  assert.deepEqual(segmentLinesLocal(timed), [
    [0, 1, 2, 3],
    [4, 5, 6, 7, 8],
  ]);
});

test("parseSegments accepts a fenced JSON split and rejects bad ones", () => {
  assert.deepEqual(parseSegments("```json\n[[0,1,2,3],[4,5,6,7]]\n```", 8), [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
  ]);
  assert.equal(parseSegments("[[0,1],[3]]", 4), null); // line 2 missing
  assert.equal(parseSegments("[[0,1],[1,2]]", 3), null); // duplicate line
  assert.equal(parseSegments("[[0,5]]", 3), null); // out of range
  assert.equal(parseSegments("[[0]]", 3), null); // group too small
  assert.equal(parseSegments("not json", 3), null);
  assert.equal(parseSegments("[[0,1,2]]", 0), null);
});

test("parsePreviewWords keeps real words and rejects thin results", () => {
  const raw = JSON.stringify([
    { word: "breeze", pos: "n.", ipa: "briːz", ipaUk: "briːz", meaning: "微风", def: "A light wind.", example: "A breeze came in.", exampleZh: "一阵微风吹了进来。" },
    { word: "gather", pos: "v.", ipa: "ˈɡæðər", ipaUk: "ˈɡæðə", meaning: "聚集", def: "To come together.", example: "They gather at noon.", exampleZh: "他们中午聚集。" },
    { word: "calm", pos: "adj.", ipa: "kɑːm", ipaUk: "kɑːm", meaning: "平静的", def: "Peaceful.", example: "Stay calm.", exampleZh: "保持冷静。" },
  ]);
  const words = parsePreviewWords(raw, "en");
  assert.equal(words.length, 3);
  assert.equal(words[0].word, "breeze");
  assert.equal(words[0].ipaUk, "briːz");
  // Korean cards have no IPA fields; meaning + example is enough.
  const ko = parsePreviewWords(
    JSON.stringify([
      { word: "바람", pos: "名词", meaning: "风", def: "공기가 움직이는 것.", example: "바람이 분다.", exampleZh: "风在吹。" },
      { word: "모이다", pos: "动词", meaning: "聚集", def: "한곳에 모이다.", example: "친구들이 모인다.", exampleZh: "朋友们聚在一起。" },
      { word: "조용하다", pos: "形容词", meaning: "安静的", def: "소리가 없다.", example: "방이 조용하다.", exampleZh: "房间很安静。" },
    ]),
    "ko"
  );
  assert.equal(ko.length, 3);
  assert.equal(ko[0].word, "바람");
  assert.equal(parsePreviewWords(JSON.stringify([{ word: "one", meaning: "一", example: "One." }]), "en"), null);
  assert.equal(parsePreviewWords("nope", "en"), null);
});

test("parseSentenceDetail parses chunks, expressions, parallel and questions", () => {
  const parsed = parseSentenceDetail(
    JSON.stringify({
      chunks: [
        { text: "The blue cup", meaning: "蓝色的杯子", role: "主语" },
        { text: "is on the table", meaning: "在桌子上", role: "谓语" },
      ],
      expressions: [{ text: "on the table", meaning: "在桌子上", note: "方位短语很常用" }],
      parallel: { text: "The red book is on the desk.", zh: "红色的书在桌子上。" },
      questions: ["这句话适合在什么场景用？"],
    })
  );
  assert.equal(parsed.chunks.length, 2);
  assert.equal(parsed.chunks[0].role, "主语");
  assert.equal(parsed.expressions[0].text, "on the table");
  assert.equal(parsed.parallel.zh, "红色的书在桌子上。");
  assert.equal(parsed.questions.length, 1);
  assert.deepEqual(parsed.qa, {});
  assert.equal(parseSentenceDetail("garbage"), null);
  assert.equal(parseSentenceDetail(JSON.stringify({ chunks: [] })), null);
});

test("per-segment progress tracks the four practice steps", () => {
  const before = exportData();
  try {
    const prog = lessonProgress("flow-piece");
    assert.equal(segmentDone(prog, 0), false);
    assert.equal(practiceCount(prog, 0), 0);
    markPracticeStep(prog, 0, 0);
    markPracticeStep(prog, 0, 1);
    markPracticeStep(prog, 0, 0); // duplicate marks do not count twice
    assert.equal(practiceCount(prog, 0), 2);
    assert.deepEqual([...segStepsOf(prog, 0)].sort(), [0, 1]);
    assert.deepEqual(prog.steps, [0, 1]);
    markPracticeStep(prog, 0, 2);
    markPracticeStep(prog, 0, 3);
    assert.equal(segmentDone(prog, 0), true);
    assert.equal(segmentDone(prog, 1), false);
  } finally {
    importData(before);
  }
});

test("nextPracticeStep walks steps, then segments, then finishes", () => {
  const before = exportData();
  try {
    const prog = lessonProgress("flow-piece");
    let next = nextPracticeStep(prog, 0, 0, 2);
    assert.deepEqual({ seg: next.seg, step: next.step, done: next.done }, { seg: 0, step: 1, done: false });
    next = nextPracticeStep(prog, 0, 3, 2);
    assert.deepEqual({ seg: next.seg, step: next.step, done: next.done }, { seg: 1, step: 0, done: false });
    // Finish segment 0 (steps 1 and 2 were still open) and segment 1.
    nextPracticeStep(prog, 0, 1, 2);
    nextPracticeStep(prog, 0, 2, 2);
    nextPracticeStep(prog, 1, 0, 2);
    nextPracticeStep(prog, 1, 1, 2);
    nextPracticeStep(prog, 1, 2, 2);
    next = nextPracticeStep(prog, 1, 3, 2);
    assert.equal(next.done, true);
    assert.equal(segmentDone(prog, 0), true);
    assert.equal(segmentDone(prog, 1), true);
  } finally {
    importData(before);
  }
});

test("cached segments and keys are stable per piece", () => {
  const before = exportData();
  try {
    state.listenSegs["flow-piece"] = { segments: [[0, 1], [2, 3]], ai: true, at: 1 };
    assert.deepEqual(getSegments("flow-piece", lines(4)), [[0, 1], [2, 3]]);
    // A cache for a different line count is ignored, not trusted blindly.
    state.listenSegs["flow-piece"] = { segments: [[0, 1]], ai: true, at: 1 };
    assert.deepEqual(getSegments("flow-piece", lines(4)), [[0, 1, 2, 3]]);
    assert.equal(segKey("flow-piece", 2), "flow-piece:2");
    assert.equal(lineKey("flow-piece", 5), "flow-piece:5");
  } finally {
    importData(before);
  }
});

test("retell prompt is grounded in the current segment", () => {
  const prompt = retellPrompt("en", "The blue cup is on the table.", [
    { role: "ai", text: RETELL_OPENER },
    { role: "user", text: "I remember a cup." },
  ]);
  assert.match(prompt, /The blue cup is on the table/);
  assert.match(prompt, /I remember a cup/);
  assert.match(prompt, /小源/);
  const koPrompt = retellPrompt("ko", "파란 컵이 탁자 위에 있다.", []);
  assert.match(koPrompt, /韩语/);
  assert.match(koPrompt, /파란 컵이 탁자 위에 있다/);
});

test("new listen fields survive importData and sync snapshots", () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.listenSegs = { p1: { segments: [[0, 1]], ai: true, at: 1 } };
    incoming.listenWords = { "p1:0": { words: [{ word: "cup", meaning: "杯子", example: "A cup." }], at: 1 } };
    incoming.listenNotes = { "p1:2": "我自己的理解" };
    incoming.listenFavs = { "p1:2": { at: 1 } };
    incoming.listenMissed = { "p1:3": { at: 1 } };
    incoming.listenRetell = { p1: { mode: "chat", messages: [{ role: "ai", text: RETELL_OPENER }], at: 1 } };
    importData(JSON.stringify(incoming));
    assert.deepEqual(state.listenSegs.p1.segments, [[0, 1]]);
    assert.equal(state.listenWords["p1:0"].words[0].word, "cup");
    assert.equal(state.listenNotes["p1:2"], "我自己的理解");
    assert.equal(state.listenFavs["p1:2"].at, 1);
    assert.equal(state.listenMissed["p1:3"].at, 1);
    assert.equal(state.listenRetell.p1.messages[0].text, RETELL_OPENER);
    // Exporting again keeps them (cloud sync sends the same snapshot).
    assert.equal(JSON.parse(exportData()).listenNotes["p1:2"], "我自己的理解");
  } finally {
    importData(before);
  }
});
