import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { render } from "../js/views.js";
import { state } from "../js/store.js";
import { ui } from "../js/session.js";
import { storyTranslatePrompt, storyGrammarPrompt, parseStoryGrammar } from "../js/story.js";

// 生成文章的翻译+语法(2026-12-07):翻译是整篇中文,放在整篇文章下面,
// 不是一句一句夹在中间;韩语再加"本文语法",每点讲 1–2 句;英语只有翻译。

const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};

const dispatchSrc = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
const sessionSrc = readFileSync(new URL("../js/session.js", import.meta.url), "utf8");

const koStory = (overrides = {}) => {
  ui.story = {
    text: "오늘의 간단한 저녁 이야기\n오늘 날씨가 아주 좋아요.\n저는 학교 앞 식당에 가요.",
    words: ["학교", "식당"],
    lang: "ko",
    type: "日常故事",
    level: "TOPIK 1",
    status: "生成完成 · 已按 TOPIK 1 控制难度，2 个目标词已高亮。",
    zh: "今天的简单晚餐故事\n今天天气非常好。\n我去学校前面的饭店。",
    zhState: "done",
    grammar: [{ pattern: "-아/어 보다", note: "表示尝试做某事，相当于中文的“试一试”。" }],
    grammarState: "done",
    ...overrides,
  };
  state.activeLang = ui.story.lang === "en" ? "en" : "ko";
  return render(route("#/story"));
};

test("storyTranslatePrompt: asks for a full Simplified Chinese translation, whole article, same order", () => {
  const prompt = storyTranslatePrompt("ko", "제목\n첫째 문장.\n둘째 문장.");
  assert.match(prompt, /简体中文/);
  assert.match(prompt, /完整翻译/);
  assert.match(prompt, /第一行是标题/);
  assert.match(prompt, /顺序和原文一致/);
  assert.match(prompt, /不要漏/);
  assert.doesNotMatch(prompt, /逐句|一句一个|夹在/);
  const en = storyTranslatePrompt("en", "Title\nFirst sentence.");
  assert.match(en, /英语/);
  assert.match(en, /简体中文/);
});

test("storyGrammarPrompt: only patterns actually used, strict pattern | explanation format, max 6", () => {
  const prompt = storyGrammarPrompt("오늘 날씨가 좋아요.");
  assert.match(prompt, /实际用到/);
  assert.match(prompt, /最多 6 个/);
  assert.match(prompt, /语法点 \| /);
  assert.match(prompt, /1–2 句/);
  assert.match(prompt, /不要列文中没有的/);
});

test("parseStoryGrammar: parses pattern | note lines, drops malformed ones, caps at 6", () => {
  assert.deepEqual(parseStoryGrammar("-(으)ㄹ까요 | 提议对方一起做某事，语气委婉。\n-아/어 보다 | 表示尝试。"), [
    { pattern: "-(으)ㄹ까요", note: "提议对方一起做某事，语气委婉。" },
    { pattern: "-아/어 보다", note: "表示尝试。" },
  ]);
  // Numbered lines and ： separators are tolerated; junk lines are dropped.
  assert.deepEqual(parseStoryGrammar("1. -(으)ㄹ까요 | 提议。\n这行没有分隔符\n2、-고 싶다：想做某事。\n| 只有解释没有语法点"), [
    { pattern: "-(으)ㄹ까요", note: "提议。" },
    { pattern: "-고 싶다", note: "想做某事。" },
  ]);
  assert.deepEqual(parseStoryGrammar(""), []);
  assert.deepEqual(parseStoryGrammar("没有语法点\n也没有分隔符"), []);
  const many = Array.from({ length: 8 }, (_, i) => `-语法${i} | 说明${i}。`).join("\n");
  assert.equal(parseStoryGrammar(many).length, 6);
});

test("story page (Korean): translation block sits below the whole article, grammar below that", () => {
  const html = koStory();
  const articleAt = html.indexOf('id="storyResult"');
  const zhAt = html.indexOf("中文翻译");
  const grammarAt = html.indexOf("本文语法");
  assert.ok(articleAt >= 0 && zhAt > articleAt, "translation after article");
  assert.ok(grammarAt > zhAt, "grammar after translation");
  assert.match(html, /今天天气非常好/);
  assert.match(html, /-아\/어 보다/);
  assert.match(html, /试一试/);
});

test("story page (English): translation only, no grammar section", () => {
  const html = koStory({
    text: "A Simple Dinner\nToday is a nice day.\nI go to school.",
    lang: "en",
    level: "A1 入门",
    zh: "一顿简单的晚餐\n今天天气很好。\n我去学校。",
    grammar: [],
    grammarState: "idle",
  });
  assert.match(html, /中文翻译/);
  assert.doesNotMatch(html, /本文语法/);
});

test("story page: placeholders while translating/grammar are working, retry buttons on failure", () => {
  const working = koStory({ zh: "", zhState: "working", grammar: [], grammarState: "working" });
  assert.match(working, /正在翻译…/);
  assert.match(working, /正在整理语法…/);
  assert.doesNotMatch(working, /story-retry-zh/);
  const failed = koStory({ zh: "", zhState: "failed", grammar: [], grammarState: "failed" });
  assert.match(failed, /data-act="story-retry-zh"/);
  assert.match(failed, /翻译没取到，点一下重试/);
  assert.match(failed, /data-act="story-retry-grammar"/);
  assert.match(failed, /语法没取到，点一下重试/);
});

test("regenerating clears the old translation and grammar", () => {
  // The fresh ui.story shape (session.js) and the object generateStory()
  // builds (dispatch.js) both carry empty zh/grammar fields, so a new
  // article never shows the previous one's translation or grammar.
  assert.match(sessionSrc, /story: \{[^}]*zh: ""[^}]*grammar: \[\]/);
  assert.match(dispatchSrc, /ui\.story = \{[^}]*zh: ""[^}]*grammar: \[\]/);
  assert.match(dispatchSrc, /fillStoryZh\(ui\.story\)/);
  assert.match(dispatchSrc, /fillStoryGrammar\(ui\.story\)/);
  assert.match(dispatchSrc, /if \(act === "story-retry-zh"\) return fillStoryZh\(ui\.story\)/);
  assert.match(dispatchSrc, /if \(act === "story-retry-grammar"\) return fillStoryGrammar\(ui\.story\)/);
  // No article at all: no translation or grammar blocks render.
  ui.story = { text: "", words: [], lang: "ko", type: "日常故事", level: "TOPIK 1", status: "", zh: "", zhState: "idle", grammar: [], grammarState: "idle" };
  const html = render(route("#/story"));
  assert.doesNotMatch(html, /中文翻译/);
  assert.doesNotMatch(html, /本文语法/);
});
