import assert from "node:assert/strict";
import test from "node:test";
import { diary} from "../content/diary.js";
import { loadAllGrammar} from "../content/grammar/index.js";
import { grammarGuidePrompt, parseGrammarGuide, renderGrammarGuide} from "../js/api.js";
import { findMatch, grammarEndings, highlightEnding, matchDialogueLines} from "../js/grammar-match.js";
import { ui} from "../js/session.js";
import { ensureGrammarGuides} from "../js/sheets.js";
import { exportData, importData, state} from "../js/store.js";
import { render} from "../js/views.js";

// Grammar card rework: no drill module; dialogue lines quoted from the day's
// conversation; other examples deduped; dialogue + usage guide side by side;
// usage guide AI-generated once per item and cached in state.
const route = (hash) => ({ parts: hash.replace(/^#\/?/, "").split("/").filter(Boolean), query: new URLSearchParams()});

const GUIDE_TEXT = "【用法】问对方要不要一起做\n向对方提议一件事\n【变法】有收音加 을까요，没收音加 ㄹ까요\n【注意】是商量不是命令";

test("matcher: Day 2 -(으)ㄹ까(요) matches dialogue lines 0/2/8", () => {
const day = diary[1];
const item = day.grammar.find((g) => g.id === "d02-3");
assert.deepEqual(grammarEndings(item.title), ["을까요", "ㄹ까요", "을까", "ㄹ까"]);
const hits = matchDialogueLines(item.title, day.lines);
assert.deepEqual(hits.map((h) => h.index), [0, 2, 8]);
assert.equal(hits[0].text, "무엇을 드릴까요?");
assert.equal(hits[0].text.slice(hits[0].at, hits[0].at + hits[0].length), "릴까요");
assert.match(highlightEnding(hits[0].text, hits[0]), /<b class="grammar-ex-hl">릴까요<\/b>/);
});

test("matcher: endings expand (으)/(아/어) alternations", () => {
assert.ok(grammarEndings("-(으)ㄹ게요").includes("을게요"));
assert.ok(grammarEndings("-(으)ㄹ게요").includes("ㄹ게요"));
assert.ok(grammarEndings("-아/어 주세요").includes("아 주세요"));
assert.ok(grammarEndings("-아/어 주세요").includes("어 주세요"));
assert.ok(grammarEndings("이에요 / 예요").includes("이에요"));
assert.ok(grammarEndings("이에요 / 예요").includes("예요"));
assert.ok(grammarEndings("주세요").includes("주세요"));
});

test("matcher: precision — 만 never matches inside 만나요, 았 matches past forms", () => {
assert.equal(findMatch("만나요?", "만"), null);
assert.ok(findMatch("한 잔만 주세요.", "만"));
assert.ok(findMatch("정말 좋았어요.", "았"));
assert.ok(findMatch("가방에 넣었어요.", "었"));
assert.equal(findMatch("물 주세요.", "ㄹ까"), null);
});

test("card: drill is gone from diary step 3", () => {
const html = render(route("#/diary/1/3"));
assert.doesNotMatch(html, /data-act="drill"/);
assert.doesNotMatch(html, /练一句/);
assert.doesNotMatch(html, /drill-/);
assert.match(html, /下一步</);
});

test("card: Day 2 step 3 quotes dialogue, dedups other examples, two columns", () => {
const before = exportData();
try {
state.diaryDays[1] = { steps: [0, 1, 2, 3, 4, 5], missed: [], revealed: true, completedAt: new Date().toISOString()};
const html = render(route("#/diary/2/3"));
// d02-3 quotes lines 0/2/8 with speaker + line number.
assert.match(html, /乘务员 · 第 1 句/);
assert.match(html, /乘务员 · 第 3 句/);
assert.match(html, /乘务员 · 第 9 句/);
// "담요를 드릴까요?" is a dialogue line, so it must not repeat in the
// other-examples section: it appears exactly once on the page.
assert.equal(html.split("담요를 드릴까요?").length - 1, 1);
// Two columns: dialogue section (left) then usage guide (right).
assert.match(html, /class="grammar-two-col"><section><h3>✦ 对话里就是这么用的/);
assert.match(html, /<section><h3>✦ 用法小抄/);
assert.match(html, /✦ 再多看几个例子/);
// No cached guide yet: loading placeholders with the entry attached.
assert.match(html, /小源正在准备用法小抄…/);
assert.match(html, /data-guide-for="d02-3"/);
assert.match(html, /data-guide-entry="/);
// AI explain button, no separate heading above it.
assert.match(html, /✦ 让小源讲讲这个语法</);
assert.doesNotMatch(html, /<h3>✦ 让小源讲讲<\/h3>/);
} finally {
importData(before);
}
});

test("card: library context has no dialogue section, guide spans full width", async () => {
const before = exportData();
const grammarBefore = {...ui.grammar};
try {
const all = await loadAllGrammar();
assert.ok(all);
// The library uses its own ids (diary ids like d02-3 do not exist here),
// so find the same pattern by title.
const entry = all.find((item) => item.title === "-(으)ㄹ까(요)");
assert.ok(entry);
ui.grammar = { cat: "全部", level: "all", sort: "level", q: "", open: entry.id};
const html = render(route("#/grammar"));
assert.doesNotMatch(html, /对话里就是这么用的/);
// The open card's two-column row holds only the guide section.
assert.match(html, /class="grammar-two-col"><section><h3>✦ 用法小抄/);
assert.match(html, new RegExp(`data-guide-for="${entry.id}"`));
} finally {
ui.grammar = grammarBefore;
importData(before);
}
});

test("guide: prompt asks for the fixed format, parser reads it", () => {
const prompt = grammarGuidePrompt({ title: "-(으)ㄹ까(요)", meaning: "", structure: "动词词干 + (으)ㄹ까(요)", attach: "词干有收音用 을까，没有收音用 ㄹ까。", examples: [{ ko: "같이 갈까요?", zh: "一起去吗？"}]});
assert.match(prompt, /【用法】/);
assert.match(prompt, /【变法】/);
assert.match(prompt, /【注意】/);
const parsed = parseGrammarGuide(GUIDE_TEXT);
assert.deepEqual(parsed.uses, ["问对方要不要一起做", "向对方提议一件事"]);
assert.match(parsed.conjugation, /을까요/);
assert.match(parsed.note, /商量/);
assert.equal(parseGrammarGuide("随便说点什么"), null);
assert.match(renderGrammarGuide(parsed), /问对方要不要一起做/);
assert.equal(renderGrammarGuide(null), "");
});

test("guide: cached guide renders, second render reuses it (no placeholder)", () => {
const before = exportData();
try {
if (!state.grammarGuides) state.grammarGuides = {};
state.grammarGuides["d02-3"] = { uses: ["问对方要不要一起做"], conjugation: "有收音加 을까요", note: "是商量不是命令"};
for (let i = 0; i < 2; i++) {
state.diaryDays[1] = { steps: [0, 1, 2, 3, 4, 5], missed: [], revealed: true, completedAt: new Date().toISOString()};
const html = render(route("#/diary/2/3"));
assert.match(html, /问对方要不要一起做/);
assert.match(html, /有收音加 을까요/);
// Only the d02-3 card is seeded: its slot shows the cached guide, while
// the other three Day 2 cards still show the loading placeholder.
assert.equal(html.split("小源正在准备用法小抄…").length - 1, 3);
}
} finally {
importData(before);
}
});

test("guide: ensureGrammarGuides generates once, fills slots, failure falls back", async () => {
const before = exportData();
const locBefore = globalThis.location;
const fetchBefore = globalThis.fetch;
const docBefore = globalThis.document;
let fetchCalls = 0;
const slots = [
{ dataset: { guideFor: "d02-3", guideEntry: JSON.stringify({ id: "d02-3", title: "-(으)ㄹ까(요)", meaning: "", structure: "动词词干 + (으)ㄹ까(요)", attach: "词干有收音用 을까，没有收音用 ㄹ까。", examples: []})}, innerHTML: ""},
{ dataset: { guideFor: "nope-1", guideEntry: JSON.stringify({ id: "nope-1", title: "만", meaning: "", structure: "名词 + 만", attach: "表示只、仅。", examples: []})}, innerHTML: ""},
];
globalThis.location = { hostname: "localhost"};
globalThis.document = { querySelectorAll: () => slots};
globalThis.fetch = async () => {
fetchCalls++;
if (fetchCalls > 1) throw new Error("network down");
return { ok: true, json: async () => ({ choices: [{ message: { content: GUIDE_TEXT}}]})};
};
try {
await ensureGrammarGuides();
assert.equal(fetchCalls, 2);
assert.match(slots[0].innerHTML, /问对方要不要一起做/);
assert.ok(state.grammarGuides["d02-3"]);
// Second call reuses the cache: d02-3 is not fetched again (only the
// failing id retries) and the failure falls back to its attach text.
await ensureGrammarGuides();
assert.equal(fetchCalls, 3);
assert.match(slots[1].innerHTML, /表示只、仅。/);
assert.equal(state.grammarGuides["nope-1"], undefined);
} finally {
if (locBefore === undefined) delete globalThis.location;
else globalThis.location = locBefore;
if (fetchBefore === undefined) delete globalThis.fetch;
else globalThis.fetch = fetchBefore;
if (docBefore === undefined) delete globalThis.document;
else globalThis.document = docBefore;
importData(before);
}
});
