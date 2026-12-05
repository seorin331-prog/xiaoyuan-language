import assert from "node:assert/strict";
import test from "node:test";
import {
GRAMMAR_CATEGORIES,
GRAMMAR_LEVEL_TOTALS,
GRAMMAR_TOTAL,
diaryGrammarEntries,
filterGrammar,
getGrammar,
loadAllGrammar,
matchGrammar,
} from "../content/grammar/index.js";
import { grammarExplanationPrompt, parseGrammarExplanation} from "../js/api.js";

// Complete TOPIK 1-6 set: 377 new entries + 16 diary/extra entries.
// Per-level totals include the diary entries (L1: 48 new + 4 diary + 1
// extra; L2: 45 new + 10 diary + 1 extra).
const LEVEL_TOTALS = { 1: 53, 2: 56, 3: 69, 4: 67, 5: 77, 6: 71};
const DIARY_IDS = [
"ieyo", "eseo", "juseyo", "man", "eodi", "myeon", "isseoyo", "ado",
"igeo", "eolma", "ji-anhge", "geyo", "mot", "myeon2", "want", "an",
];

test("grammar: ten meaning categories, in the approved order", () => {
assert.deepEqual(GRAMMAR_CATEGORIES, [
"判断和身份", "时间和顺序", "原因和理由", "条件和假设", "转折和对比",
"目的和意图", "程度和比较", "推测和可能", "请求建议命令", "连接和列举",
]);
});

test("grammar: diary entries keep their ids and day links", () => {
const entries = diaryGrammarEntries();
assert.equal(entries.length, 16);
for (const id of DIARY_IDS) {
const entry = entries.find((item) => item.id === id);
assert.ok(entry, `missing diary entry ${id}`);
assert.ok(entry.level >= 1 && entry.level <= 6, `${id} level`);
assert.ok(GRAMMAR_CATEGORIES.includes(entry.category), `${id} category`);
assert.ok(entry.meaning, `${id} meaning`);
}
const days = entries.filter((item) => item.day).map((item) => item.day).sort((a, b) => a - b);
assert.deepEqual(days, [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 15, 27]);
});

test("grammar: full library loads, 393 entries, exact per-level counts", async () => {
const all = await loadAllGrammar();
assert.ok(all);
assert.equal(all.length, GRAMMAR_TOTAL);
assert.equal(GRAMMAR_TOTAL, 393);
assert.deepEqual(GRAMMAR_LEVEL_TOTALS, LEVEL_TOTALS);
for (const level of [1, 2, 3, 4, 5, 6]) {
assert.equal(all.filter((entry) => entry.level === level).length, LEVEL_TOTALS[level], `level ${level}`);
}
assert.equal(getGrammar().length, 393);
});

test("grammar: every entry has the full shape, every category is used", async () => {
const all = await loadAllGrammar();
const ids = new Set();
const byCategory = new Map();
for (const entry of all) {
assert.ok(entry.id &&!ids.has(entry.id), `duplicate or missing id: ${entry.id}`);
ids.add(entry.id);
assert.ok(entry.title, `${entry.id} title`);
assert.ok(Number.isInteger(entry.level) && entry.level >= 1 && entry.level <= 6, `${entry.id} level`);
assert.ok(GRAMMAR_CATEGORIES.includes(entry.category), `${entry.id} category`);
assert.ok(Number.isInteger(entry.freq) && entry.freq >= 1 && entry.freq <= 5, `${entry.id} freq`);
assert.ok(entry.meaning, `${entry.id} meaning`);
assert.ok(entry.structure, `${entry.id} structure`);
assert.ok(entry.attach, `${entry.id} attach`);
assert.ok(Array.isArray(entry.examples) && entry.examples.length >= 2, `${entry.id} examples`);
for (const example of entry.examples) {
assert.ok(example.ko && example.zh, `${entry.id} example ko/zh`);
}
assert.ok(entry.drill?.prompt, `${entry.id} drill prompt`);
assert.equal(entry.drill.choices.length, 3, `${entry.id} drill choices`);
for (const choice of entry.drill.choices) {
assert.ok(choice.x && choice.out, `${entry.id} drill choice x/out`);
}
byCategory.set(entry.category, (byCategory.get(entry.category) || 0) + 1);
}
for (const category of GRAMMAR_CATEGORIES) {
assert.ok((byCategory.get(category) || 0) > 0, `empty category ${category}`);
}
});

test("grammar: search matches Korean patterns and Chinese keywords", async () => {
const all = await loadAllGrammar();
const byTitle = (title) => all.find((entry) => entry.title === title);
assert.ok(matchGrammar(byTitle("-아서/어서"), "-아서"));
assert.ok(matchGrammar(byTitle("(으)면"), "-(으)면"));
assert.ok(matchGrammar(byTitle("-는 바람에"), "因为"));
  assert.ok(matchGrammar(byTitle("-길래"), "原因"));
assert.ok(matchGrammar(byTitle("(으)면"), "如果"));
assert.ok(matchGrammar(byTitle("보다"), "比"));
assert.ok(matchGrammar(byTitle("-아/어도"), "即使"));
assert.ok(!matchGrammar(byTitle("보다"), "如果"));
assert.ok(matchGrammar(byTitle("-아/어도"), ""));
// filter combines search with category + level + sort
const found = filterGrammar(all, { cat: "原因和理由", level: "all", sort: "cat", q: "因为"});
assert.ok(found.length > 0);
assert.ok(found.every((entry) => entry.category === "原因和理由"));
const l1 = filterGrammar(all, { cat: "全部", level: "1-2", sort: "cat", q: ""});
assert.ok(l1.length > 0);
assert.ok(l1.every((entry) => entry.level <= 2));
});

test("grammar: sort orders are correct", async () => {
const all = await loadAllGrammar();
const byLevel = filterGrammar(all, { sort: "level"});
for (let i = 1; i < byLevel.length; i++) assert.ok(byLevel[i].level >= byLevel[i - 1].level, "level sort");
const byFreq = filterGrammar(all, { sort: "freq"});
for (let i = 1; i < byFreq.length; i++) assert.ok(byFreq[i].freq <= byFreq[i - 1].freq, "freq sort");
const byCat = filterGrammar(all, { sort: "cat"});
const seenOrder = [];
for (const entry of byCat) {
if (seenOrder[seenOrder.length - 1]!== entry.category) seenOrder.push(entry.category);
}
assert.deepEqual(seenOrder, GRAMMAR_CATEGORIES);
});

test("grammar: AI explanation prompt asks for the fixed format, parser reads it", () => {
const entry = {
title: "-(으)면",
meaning: "如果",
structure: "动词词干 + (으)면",
attach: "词干有收音用 으면，没有收音用 면。",
examples: [
{ ko: "비가 오면 우산을 가져가세요.", zh: "如果下雨，请带伞。"},
{ ko: "시간이 있으면 전화해 주세요.", zh: "如果有时间，请打电话。"},
],
};
const prompt = grammarExplanationPrompt(entry);
assert.ok(prompt.includes("-(으)면"));
for (const section of ["\u3010什么时候用\u3011", "\u3010接续变化\u3011", "\u3010容易混的语法\u3011", "\u3010新例句\u3011", "\u3010小测一题\u3011"]) {
assert.ok(prompt.includes(section), `prompt missing ${section}`);
}
const sample = [
"\u3010什么时候用\u3011假设条件。",
"\u3010接续变化\u3011有收音用 으면，没有收音用 면。",
"\u3010容易混的语法\u3011-(으)ㄹ 때 — 差别是时间。这个语法例句：비가 올 때 | 下雨的时候；本语法例句：비가 오면 | 如果下雨",
"\u3010新例句\u3011例句1：내일 비가 오면 우산을 가져가세요. | 明天如果下雨请带伞。",
"例句2：시간이 있으면 전화해 주세요. | 如果有时间请打电话。",
"\u3010小测一题\u3011题目：下雨时要带什么？ 选项：A. 우산 B. 책 C. 신발 答案：A",
].join("\n");
const parsed = parseGrammarExplanation(sample);
assert.equal(parsed.when, "假设条件。");
assert.ok(parsed.attach.includes("으면"));
assert.ok(parsed.similar.includes("-(으)ㄹ 때"));
assert.equal(parsed.examples.length, 2);
assert.equal(parsed.examples[0].text, "내일 비가 오면 우산을 가져가세요.");
assert.equal(parsed.examples[0].zh, "明天如果下雨请带伞。");
assert.equal(parsed.quiz.question, "下雨时要带什么？");
assert.deepEqual(parsed.quiz.options, ["A. 우산", "B. 책", "C. 신발"]);
assert.equal(parsed.quiz.answer, "A");
});
