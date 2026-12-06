import assert from "node:assert/strict";
import test from "node:test";
import { grammarExplanationPrompt} from "../js/api.js";
import { fillGrammarExplain} from "../js/sheets.js";
import { loadAllGrammar} from "../content/grammar/index.js";

// 语法卡片的“让小源讲讲这个语法”按钮(2026-12-07):以前只去语法库按 id
// 找,日记里的语法(d02-3 这种)根本不在库里,日记页上一点就报
// “找不到这条语法。”。现在先用卡片自带的数据(用法小抄那份 JSON),
// 没有才回头查库,两边都没有才报错。
// (Section headers use \u3010..\u3011 escapes so the file stays ASCII-safe.)

const AI_TEXT = [
"【什么时候用】想提议一起做某事,或者自问、推测的时候。",
"【接续变化】词干有收音用 을까,没有收音用 ㄹ까。",
"【容易混的语法】-(으)ㄹ래요 — 差别是更口语、更直接。这个语法例句：같이 갈까요? | 一起去吗?;本语法例句：내일 비가 올까요? | 明天会下雨吗?",
"【新例句】例句1：같이 먹을까요? | 一起吃吗?",
"例句2：우산을 가져갈까요? | 要带伞吗?",
"【小测一题】题目：想问“一起去吗”怎么说? 选项：A. 같이 갈까요? B. 같이 갔어요. C. 같이 가요. 答案：A",
].join("\n");

// Diary Day 2 item -(으)ㄹ까(요), in the shape grammarCard embeds on
// the guide box (data-guide-entry): id/title/meaning/structure/attach
// + up to 2 examples. Diary items carry no meaning, so it is "".
const DIARY_ENTRY = {
id: "d02-3",
title: "-(으)ㄹ까(요)",
meaning: "",
structure: "动词词干 + (으)ㄹ까(요)",
attach: "词干有收音用 을까，没有收音用 ㄹ까。表示提议、自问或推测。",
examples: [
{ ko: "같이 갈까요?", zh: "一起去吗？"},
{ ko: "내일 비가 올까요?", zh: "明天会下雨吗？"},
],
};

function stubEnv(fetchImpl) {
const locBefore = globalThis.location;
const fetchBefore = globalThis.fetch;
const docBefore = globalThis.document;
globalThis.location = { hostname: "localhost"};
globalThis.fetch = fetchImpl;
globalThis.document = { getElementById: () => null};
return {
restore() {
if (locBefore === undefined) delete globalThis.location;
else globalThis.location = locBefore;
if (fetchBefore === undefined) delete globalThis.fetch;
else globalThis.fetch = fetchBefore;
if (docBefore === undefined) delete globalThis.document;
else globalThis.document = docBefore;
},
};
}

const okFetch = (content) => async () => ({ ok: true, json: async () => ({ choices: [{ message: { content}}]})});

// Fake a grammar card: the button's closest article holds the guide box
// (with the embedded entry JSON) and the output slot.
function fakeCard(guideEntry) {
const out = { textContent: "", innerHTML: ""};
const guideBox = { dataset: { guideEntry: guideEntry? JSON.stringify(guideEntry): ""}};
const article = {
querySelector: (sel) => (sel === ".grammar-ai-out"? out: sel === ".grammar-guide-box"? guideBox: null),
};
return { button: { closest: () => article}, out};
}

test("grammar-ai: diary id resolves from the card's own entry, prompt built from it", async () => {
let prompt = "";
let fetchCalls = 0;
const env = stubEnv(async (_url, opts) => {
fetchCalls++;
prompt = JSON.parse(opts.body).messages[0].content;
return okFetch(AI_TEXT)();
});
try {
const { button, out} = fakeCard(DIARY_ENTRY);
await fillGrammarExplain("d02-3", button);
assert.equal(fetchCalls, 1);
assert.match(prompt, /-\(으\)ㄹ까\(요\)/);
assert.match(prompt, /动词词干 \+ \(으\)ㄹ까\(요\)/);
assert.doesNotMatch(out.innerHTML, /找不到这条语法/);
assert.match(out.innerHTML, /什么时候用/);
assert.match(out.innerHTML, /小测一题/);
} finally {
env.restore();
}
});

test("grammar-ai: prompt builder accepts the card entry shape (meaning may be empty)", () => {
const prompt = grammarExplanationPrompt(DIARY_ENTRY);
assert.match(prompt, /-\(으\)ㄹ까\(요\)/);
assert.match(prompt, /什么时候用/);
assert.match(prompt, /小测一题/);
});

test("grammar-ai: falls back to the library lookup when the card has no entry", async () => {
await loadAllGrammar();
let fetchCalls = 0;
const env = stubEnv(async () => { fetchCalls++; return okFetch(AI_TEXT)();});
try {
// No card at all: closest() returns null, the slot comes from the page.
const out = { textContent: "", innerHTML: ""};
globalThis.document = { getElementById: (id) => (id === "grammar-ai-out"? out: null)};
await fillGrammarExplain("g1-033", { closest: () => null});
assert.equal(fetchCalls, 1);
assert.doesNotMatch(out.innerHTML, /找不到这条语法/);
assert.match(out.innerHTML, /什么时候用/);
} finally {
env.restore();
}
});

test("grammar-ai: still reports 找不到这条语法 when neither source has it", async () => {
let fetchCalls = 0;
const env = stubEnv(async () => { fetchCalls++; return okFetch(AI_TEXT)();});
try {
const out = { textContent: "", innerHTML: ""};
globalThis.document = { getElementById: (id) => (id === "grammar-ai-out"? out: null)};
await fillGrammarExplain("no-such-grammar", { closest: () => null});
assert.equal(fetchCalls, 0);
assert.match(out.innerHTML, /找不到这条语法。/);
} finally {
env.restore();
}
});
