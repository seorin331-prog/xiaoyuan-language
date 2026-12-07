import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  NEWS_MAX_GRAMMAR,
  estimateNewsLevel,
  formatEtymology,
  newsEtymologyPrompt,
  newsGrammarPrompt,
  parseNewsEtymology,
  parseNewsGrammar,
  pickNewsWords,
  splitNewsSentences,
} from "../js/news.js";
import { fallbackArticles, FALLBACK_DATE } from "../content/news-fallback.js";
import { newsDetail, newsLearn } from "../js/news.js";
import { ui } from "../js/session.js";
import { state } from "../js/store.js";
import { favoriteGroups, render } from "../js/views.js";

// 今日热点 (2026-12-07):每天 3 篇 Naver 热点新闻精读 + TOPIK 背单词。
// 文章页顺序固定:韩文正文→整篇中文翻译在文章下面→本文语法(最多 8
// 点,每点 1–2 句讲解 + 1–2 个例句)→TOPIK 翻卡片(8–12 个,带词源)。
// 词源只分三类:外来语标英语,汉字词标汉字,固有词标固有词。

const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};

const NEWS_TEXT = "오늘 날씨가 정말 좋네요. 학교 앞에서 친구를 만났어요. 시간은 오후 세 시예요. 행사에 참여했어요. 참여가 많아졌어요.";

test("newsGrammarPrompt: asks for at most 8 points, only patterns actually in the article, strict format", () => {
  const prompt = newsGrammarPrompt("오늘 날씨가 좋아요.");
  assert.match(prompt, /最多 8/);
  assert.match(prompt, /实际|真正/);
  assert.match(prompt, /语法点 \| 讲解/);
  assert.doesNotMatch(prompt, /6/);
});

test("parseNewsGrammar: parses pattern | note | example pairs, tolerates malformed lines, caps at 8", () => {
  const raw = [
    "-아/어 보다 | 表示尝试做某事 | 먹어 봤어요. | 我试着吃了一下。",
    "garbage line without a pipe",
    "-는 것 | 把动词变成名词 | 읽는 것이 좋아요. | 我喜欢读书。 | 책을 읽는 것이 재미있어요. | 读书很有意思。",
    " | 空语法点 | 例句 | 中文",
    "-을 수 있다 | 表示可能 | 갈 수 있어요. | 可以去。",
  ].join("\n");
  const parsed = parseNewsGrammar(raw);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].pattern, "-아/어 보다");
  assert.equal(parsed[0].examples.length, 1);
  assert.equal(parsed[0].examples[0].text, "먹어 봤어요.");
  assert.equal(parsed[1].examples.length, 2);
  assert.equal(parsed[2].pattern, "-을 수 있다");
  const many = Array.from({ length: 12 }, (_, i) => `语法${i} | 讲解${i} | 例句${i} | 中文${i}`).join("\n");
  assert.equal(parseNewsGrammar(many).length, NEWS_MAX_GRAMMAR);
});

test("newsEtymologyPrompt: asks for exactly the three types, one line per word, no invented source", () => {
  const prompt = newsEtymologyPrompt([
    { word: "드라마", sentence: "드라마를 봤어요." },
    { word: "학교", sentence: "학교에 가요." },
  ]);
  assert.match(prompt, /외래어/);
  assert.match(prompt, /한자어/);
  assert.match(prompt, /고유어/);
  assert.match(prompt, /드라마/);
  assert.match(prompt, /不要编/);
});

test("parseNewsEtymology: parses the three types, drops lines with a bad type", () => {
  const raw = [
    "드라마 | 外来语 | drama",
    "학교 | 汉字词 | 學校",
    "밥 | 固有词 | 空",
    "이상한 | 不知道 | ???",
    "컴퓨터 | 外来语 | computer",
  ].join("\n");
  const parsed = parseNewsEtymology(raw);
  assert.deepEqual(parsed["드라마"], { type: "loan", source: "drama" });
  assert.deepEqual(parsed["학교"], { type: "sino", source: "學校" });
  assert.deepEqual(parsed["밥"], { type: "native", source: "" });
  assert.equal(parsed["이상한"], undefined);
  assert.deepEqual(parsed["컴퓨터"], { type: "loan", source: "computer" });
});

test("formatEtymology: the three fixed display formats, empty when unknown", () => {
  assert.equal(formatEtymology({ type: "loan", source: "drama" }), "词源：英语 drama");
  assert.equal(formatEtymology({ type: "sino", source: "學校" }), "词源：汉字 學校");
  assert.equal(formatEtymology({ type: "native", source: "" }), "词源：固有词");
  assert.equal(formatEtymology({ type: "loan", source: "" }), "词源：外来语");
  assert.equal(formatEtymology(null), "");
  assert.equal(formatEtymology({}), "");
});

test("splitNewsSentences: splits paragraphs into sentence lines", () => {
  const lines = splitNewsSentences("오늘 날씨가 좋아요. 내일 비가 올까요?\n두 번째 단락입니다! 정말요?");
  assert.deepEqual(lines, ["오늘 날씨가 좋아요.", "내일 비가 올까요?", "두 번째 단락입니다!", "정말요?"]);
  assert.deepEqual(splitNewsSentences(""), []);
});

test("estimateNewsLevel: mostly advanced words -> TOPIK 4, mostly basic -> TOPIK 2, mixed -> TOPIK 3", () => {
  const hi = Array.from({ length: 8 }, () => ({ bookId: "topik-3" })).concat([{ bookId: "topik-1" }]);
  const lo = Array.from({ length: 8 }, () => ({ bookId: "topik-1" })).concat([{ bookId: "topik-3" }]);
  const mid = [{ bookId: "topik-1" }, { bookId: "topik-2" }, { bookId: "topik-3" }];
  assert.equal(estimateNewsLevel(hi), "TOPIK 4");
  assert.equal(estimateNewsLevel(lo), "TOPIK 2");
  assert.equal(estimateNewsLevel(mid), "TOPIK 3");
  assert.equal(estimateNewsLevel([]), "TOPIK 3");
});

test("pickNewsWords: matches real words, drops stoplist, dedupes by stem (keeps the verb), advanced first, caps", () => {
  const candidates = [
    { word: "학교", zh: "学校", example: "", exampleZh: "", bookId: "topik-1" },
    { word: "친구", zh: "朋友", example: "", exampleZh: "", bookId: "topik-1" },
    { word: "시간", zh: "时间", example: "", exampleZh: "", bookId: "topik-1" },
    { word: "참여", zh: "参与", example: "", exampleZh: "", bookId: "topik-3" },
    { word: "참여하다", zh: "参与", example: "", exampleZh: "", bookId: "topik-3" },
    { word: "하다", zh: "做", example: "", exampleZh: "", bookId: "topik-1" },
    { word: "것", zh: "东西", example: "", exampleZh: "", bookId: "topik-1" },
  ];
  const picked = pickNewsWords(NEWS_TEXT, candidates, 12).map((entry) => entry.word);
  assert.ok(picked.includes("학교"));
  assert.ok(picked.includes("친구"));
  assert.ok(picked.includes("시간"));
  assert.ok(picked.includes("참여하다"));
  assert.ok(!picked.includes("참여"), "same stem as 참여하다, keep the verb form only");
  assert.ok(!picked.includes("하다"), "stoplist");
  assert.ok(!picked.includes("것"), "stoplist");
  assert.ok(picked.indexOf("참여하다") < picked.indexOf("학교"), "advanced words first");
  assert.equal(pickNewsWords(NEWS_TEXT, candidates, 2).length, 2);
});

test("pickNewsWords: rejects a stem hiding inside a compound verb (해당하다 is not 당하다)", () => {
  const candidates = [
    { word: "당하다", zh: "遭受", example: "", exampleZh: "", bookId: "topik-3" },
    { word: "해당하다", zh: "对应", example: "", exampleZh: "", bookId: "topik-3" },
    { word: "치다", zh: "核算", example: "", exampleZh: "", bookId: "topik-3" },
  ];
  const text = "이 경우에 해당한다고 밝혔다. 약속을 놓치지 않았다.";
  const picked = pickNewsWords(text, candidates, 12).map((entry) => entry.word);
  assert.ok(picked.includes("해당하다"));
  assert.ok(!picked.includes("당하다"), "당하 only appears inside 해당하다");
  assert.ok(!picked.includes("치다"), "치 only appears inside 놓치다");
});

test("pickNewsWords: -아/어야 forms match (피해야 한다 is 피하다)", () => {
  const candidates = [
    { word: "피하다", zh: "避免", example: "", exampleZh: "", bookId: "topik-3" },
  ];
  const picked = pickNewsWords("과도한 사용은 피해야 한다.", candidates, 12).map((entry) => entry.word);
  assert.ok(picked.includes("피하다"));
});

// ---- Fallback file: 3 real Naver articles, baked translation/grammar/etymology ----
test("fallback file: 3 real Naver articles, non-empty lines, 8-12 words each, etymology in the fixed format", () => {
  assert.equal(fallbackArticles.length, 3);
  assert.equal(FALLBACK_DATE, "2026-12-07");
  for (const art of fallbackArticles) {
    assert.match(art.url, /^https:\/\/n\.news\.naver\.com\/article\/\d+\/\d+$/);
    assert.ok(art.title.length > 5, art.id);
    assert.ok(art.lines.length >= 8, art.id);
    assert.ok(art.lines.every((line) => line.text.length >= 4), art.id);
    assert.ok(art.words.length >= 8 && art.words.length <= 12, `${art.id}: ${art.words.length} words`);
    for (const word of art.words) {
      assert.ok(word.bookId, `${art.id} ${word.word} has a bookId`);
      assert.ok(word.zh, `${art.id} ${word.word} has a meaning`);
      assert.ok(word.ety, `${art.id} ${word.word} has baked etymology`);
      assert.ok(["loan", "sino", "native"].includes(word.ety.type), `${art.id} ${word.word} ety type`);
      if (word.ety.type === "native") assert.equal(word.ety.source, "");
      else assert.ok(word.ety.source, `${art.id} ${word.word} ety source`);
    }
    assert.ok(art.zh && art.zh.length > 100, `${art.id} has a baked full translation`);
    assert.ok(art.grammar.length >= 1 && art.grammar.length <= 8, `${art.id} grammar count`);
    for (const point of art.grammar) {
      assert.ok(point.pattern && point.note, `${art.id} grammar point complete`);
      assert.ok(point.examples.length >= 1, `${art.id} ${point.pattern} has an example`);
    }
  }
});

test("fallback file: no invented or duplicate words, no wrong-meaning homonym", () => {
  const allWords = fallbackArticles.flatMap((art) => art.words.map((word) => word.word));
  assert.ok(!allWords.includes("당하다"), "해당하다 is not 당하다");
  assert.ok(!allWords.includes("비다"), "소비자 is not 비다");
  assert.ok(!allWords.includes("치다"), "놓치다 is not 치다");
  assert.ok(!allWords.includes("택하다"), "선택하다 is not 택하다");
  const artC = fallbackArticles.find((art) => art.id === "news-20261207-c");
  assert.ok(!artC.words.some((word) => word.word === "의사"), "의사 here means 医生, not the wordbook 意思");
  assert.ok(artC.words.some((word) => word.word === "선택하다"), "the real verb in article C");
});

// ---- Rendering: home adds the section, existing content stays; English side has no news ----
test("home (Korean): adds 今日热点 below 今日日记, keeps existing content, lists the 3 articles", () => {
  state.activeLang = "ko";
  ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
  const html = render(route("#/"));
  assert.match(html, /今日日记/);
  assert.match(html, /开始今天的旅程/);
  assert.match(html, /今日热点/);
  assert.ok(html.indexOf("今日日记") < html.indexOf("今日热点"), "news section is below the today-diary card");
  for (const art of fallbackArticles) assert.ok(html.includes(art.title), art.id);
  assert.match(html, /#\/news\/news-20261207-a/);
});

test("home (English): no 今日热点 section", () => {
  state.activeLang = "en";
  ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
  const html = render(route("#/"));
  assert.doesNotMatch(html, /今日热点/);
  state.activeLang = "ko";
});

test("news list: lists the 3 articles with level and Naver source", () => {
  ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
  const html = render(route("#/news"));
  assert.match(html, /今日热点/);
  for (const art of fallbackArticles) {
    assert.ok(html.includes(art.title), art.id);
    assert.ok(html.includes(art.level), art.id);
  }
});

test("news article: Korean text first, full translation below it, grammar after translation, flip cards with etymology", () => {
  const art = fallbackArticles[0];
  ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
  ui.newsDetail = {};
  const html = render(route(`#/news/${art.id}`));
  assert.ok(html.includes(art.title));
  assert.match(html, /在 Naver 上看原文/);
  assert.ok(html.includes(art.lines[0].text.slice(0, 20)), "article text shown");
  const zhAt = html.indexOf("中文翻译");
  const bodyAt = html.indexOf(art.lines[0].text.slice(0, 20));
  assert.ok(bodyAt >= 0 && zhAt > bodyAt, "translation block is below the article");
  assert.ok(html.indexOf("本文语法") > zhAt, "grammar section is after the translation");
  assert.match(html, /今天的词 · TOPIK 翻卡片/);
  const ety = art.words.find((word) => word.ety.type === "sino");
  assert.ok(ety, "a Sino-Korean word exists in article A");
  // Flip the card to see the back: meaning + etymology line.
  const session = newsLearn(art);
  session.flipped = true;
  const flipped = render(route(`#/news/${art.id}`));
  assert.match(flipped, /认识/);
  assert.match(flipped, /不认识/);
  assert.match(flipped, /词源：/);
});

test("news article: detail keeps baked translation and grammar, no runtime fill needed", () => {
  const art = fallbackArticles[0];
  const detail = newsDetail(art);
  assert.equal(detail.zhState, "done");
  assert.equal(detail.grammarState, "done");
  assert.ok(detail.grammar.length >= 1);
});

test("favorites: a news line resolves to the news piece and shows up in 我的收藏", () => {
  ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
  const art = fallbackArticles[0];
  const pieceId = `news-${art.id}`;
  state.listenFavs = { [`${pieceId}:0`]: { at: 1 } };
  const groups = favoriteGroups();
  const group = groups.find((item) => item.piece.id === pieceId);
  assert.ok(group, "news favorite group exists");
  assert.equal(group.piece.lang, "ko");
  assert.equal(group.items[0].line.text, art.lines[0].text);
  state.listenFavs = {};
});
