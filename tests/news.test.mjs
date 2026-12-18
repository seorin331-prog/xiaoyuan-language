import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  NEWS_MAX_GRAMMAR,
  attachNewsGrammarArticleEx,
  estimateNewsLevel,
  findNewsGrammarLine,
  formatEtymology,
  newsEtymologyPrompt,
  newsGrammarArticleZh,
  newsGrammarDetail,
  newsGrammarHighlight,
  newsGrammarPrompt,
  newsIntroPrompt,
  newsLineZhPrompt,
  parseNewsEtymology,
  parseNewsGrammar,
  parseNewsLineZh,
  pickNewsWords,
  resolveNewsGrammarArticleEx,
  splitNewsSentences,
} from "../js/news.js";
import { fallbackArticles, FALLBACK_DATE } from "../content/news-fallback.js";
import { newsDetail, newsLearn } from "../js/news.js";
import { ui } from "../js/session.js";
import { state } from "../js/store.js";
import { favoriteGroups, render } from "../js/views.js";

// 今日热点 (2026-12-07):每天 4 篇 Naver 热点新闻精读 + TOPIK 背单词。
// 文章页顺序固定:韩文正文→整篇中文翻译在文章下面→本文语法(只列
// 语法形式,点开看详情:文章内用法高光 + 其他例句)→TOPIK 翻卡片
// (8–12 个,带词源)。词源只分三类:外来语标英语,汉字词标汉字,
// 固有词标固有词。

const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};

const NEWS_TEXT = "오늘 날씨가 정말 좋네요. 학교 앞에서 친구를 만났어요. 시간은 오후 세 시예요. 행사에 참여했어요. 참여가 많아졌어요.";

test("newsGrammarPrompt: asks for at most 8 points, only patterns actually in the article, explanation of use in the article, other examples not from the article", () => {
  const prompt = newsGrammarPrompt("오늘 날씨가 좋아요.");
  assert.match(prompt, /最多 8/);
  assert.match(prompt, /实际|真正/);
  assert.match(prompt, /语法点 \| 讲解/);
  assert.match(prompt, /这篇文章里是怎么用的/);
  assert.match(prompt, /其他例句/);
  assert.match(prompt, /不要用文中的原句/);
  assert.doesNotMatch(prompt, /6/);
});

test("parseNewsGrammar: parses pattern | note | other-example pairs, tolerates malformed lines, caps at 8, articleEx starts null", () => {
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
  assert.equal(parsed[0].articleEx, null, "article sentence is attached at runtime, not from the AI");
  assert.equal(parsed[1].examples.length, 2);
  assert.equal(parsed[2].pattern, "-을 수 있다");
  const many = Array.from({ length: 12 }, (_, i) => `语法${i} | 讲解${i} | 例句${i} | 中文${i}`).join("\n");
  assert.equal(parseNewsGrammar(many).length, NEWS_MAX_GRAMMAR);
});

// ---- v2 语法:只列清单,点开看详情(文章内用法高光 + 其他例句) ----
test("newsGrammarHighlight: finds the grammar ending in the article sentence (strict, core, contracted forms)", () => {
  // 完整结尾直接命中。
  const m1 = newsGrammarHighlight("조사에 따르면 올해 중학생과 고등학생이 희망하는 직업이 바뀌었다.", "-에 따르면");
  assert.ok(m1 && m1.at >= 0 && m1.length > 0, "에 따르면 found");
  assert.equal("조사에 따르면 올해 중학생과 고등학생이 희망하는 직업이 바뀌었다.".slice(m1.at, m1.at + m1.length), "에 따르면");
  // 词典形动词是活用形:-(으)라고 하다 在文中是 말라고 권고했다,高亮 라고。
  const m2 = newsGrammarHighlight("이 때문에 위치는 난연 처리된 제품에는 섬유유연제를 쓰지 말라고 권고했다.", "-(으)라고 하다");
  assert.ok(m2, "라고 found via core");
  assert.equal("이 때문에 위치는 난연 처리된 제품에는 섬유유연제를 쓰지 말라고 권고했다.".slice(m2.at, m2.at + m2.length), "라고");
  // 缩约形:3위였던 对应 -았/었던。
  const m3 = newsGrammarHighlight("지난해 중학생 희망 직업 3위였던 의사는 올해 5위로 내려갔다.", "-았/었던");
  assert.ok(m3, "였던 found via contracted variant");
  assert.equal("지난해 중학생 희망 직업 3위였던 의사는 올해 5위로 내려갔다.".slice(m3.at, m3.at + m3.length), "였던");
  // 元音缩约(워진다、켜야)定位不到,不硬标假高亮。
  assert.equal(newsGrammarHighlight("섬유 표면이 코팅되면서 세제가 깊숙이 스며들기 어려워져 오염과 얼룩이 덜 지워진다는 점도 지적됐다.", "-아/어지다"), null);
  assert.equal(newsGrammarHighlight("신장내과 전문의와 상의해 권장량을 지켜야 한다.", "-(아/어/여)야 하다"), null);
  // 完全没有这个语法:不标。
  assert.equal(newsGrammarHighlight("오늘 날씨가 좋아요.", "-(으)ㄹ 수 있다"), null);
});

test("findNewsGrammarLine: returns the first line where the grammar appears, with the highlight span; null when absent", () => {
  const lines = [
    { text: "오늘 날씨가 좋아요.", zh: "" },
    { text: "조사에 따르면 올해 희망 직업이 바뀌었다.", zh: "" },
    { text: "내일 비가 올까요?", zh: "" },
  ];
  const found = findNewsGrammarLine("-에 따르면", lines);
  assert.equal(found.index, 1);
  assert.equal(found.text, lines[1].text);
  assert.ok(found.at >= 0 && found.length > 0);
  assert.equal(findNewsGrammarLine("-(으)ㄹ 수 있다", lines), null);
});

test("resolveNewsGrammarArticleEx + attachNewsGrammarArticleEx: baked article sentence is verified against real lines, runtime matching fills the rest", () => {
  const art = fallbackArticles[0];
  // 自带的 articleEx 是真实原句:核对通过,直接用那一行。
  const point = art.grammar[0];
  const resolved = resolveNewsGrammarArticleEx(point, art);
  assert.ok(resolved, "article A point 0 resolves");
  assert.ok(art.lines.some((line) => line.text === resolved.text), "resolved sentence is a real article line");
  assert.ok(resolved.at >= 0 && resolved.length > 0, "highlight span found");
  // 没有自带 articleEx 的点:从正文里现找。
  const bare = { pattern: "-에 따르면", note: "n", articleEx: null, examples: [] };
  const artB = fallbackArticles[1];
  assert.ok(resolveNewsGrammarArticleEx(bare, artB), "runtime matching finds -에 따르면 in article B");
  // 文章里根本没有的语法:返回 null,不编。
  const absent = { pattern: "-(으)ㄹ 수 있다", note: "n", articleEx: null, examples: [] };
  assert.equal(resolveNewsGrammarArticleEx(absent, { lines: [{ text: "오늘 날씨가 좋아요.", zh: "" }] }), null);
  // attach 就地贴上。
  const points = parseNewsGrammar("-에 따르면 | 引用出处 | 뉴스에 따르면 비가 와요. | 据新闻说要下雨。");
  attachNewsGrammarArticleEx(points, artB);
  assert.ok(points[0].articleEx && points[0].articleEx.text, "attached");
  assert.ok(artB.lines.some((line) => line.text === points[0].articleEx.text));
});

test("newsGrammarDetail: note + highlighted article sentence + other examples only (article sentence deduped)", () => {
  const art = fallbackArticles[0];
  const detail = newsDetail(art);
  const d = newsGrammarDetail(art.grammar[0], art, detail);
  assert.ok(d.note.length > 0, "note present");
  assert.ok(d.articleEx, "article sentence present");
  assert.ok(art.lines.some((line) => line.text === d.articleEx.text), "article sentence is a real line");
  assert.ok(d.articleEx.at >= 0 && d.articleEx.length > 0, "highlight span present");
  assert.ok(d.examples.length >= 1, "other examples present");
  const norm = (s) => String(s || "").replace(/\s+/g, "").replace(/[“”"']/g, "");
  assert.ok(!d.examples.some((ex) => norm(ex.text) === norm(d.articleEx.text)), "article sentence is not repeated as an other example");
  assert.ok(!d.examples.some((ex) => art.lines.some((line) => norm(line.text) === norm(ex.text))), "other examples are not article lines");
});

test("newsGrammarArticleZh: per-sentence translation first, then the baked whole-translation line (title + sentences)", () => {
  const art = fallbackArticles[0];
  const detail = newsDetail(art);
  // 整篇翻译的行数 = 标题 + 句数,第 i+1 行是第 i 句的翻译。
  const zhLines = String(art.zh).split(/\n+/).map((line) => line.trim()).filter(Boolean);
  assert.equal(zhLines.length, art.lines.length + 1, "baked zh is title + one line per sentence");
  const zh0 = newsGrammarArticleZh(art, detail, 0);
  assert.ok(zh0.length > 0, "first sentence has a Chinese translation from the baked zh");
  assert.equal(zh0, zhLines[1]);
  // 逐句翻译优先。
  detail.lineZh = art.lines.map((line, i) => `第${i + 1}句中文`);
  detail.lineZhState = "done";
  assert.equal(newsGrammarArticleZh(art, detail, 2), "第3句中文");
  // 哪儿都没有翻译:返回 ""。
  assert.equal(newsGrammarArticleZh({ lines: [{ text: "안녕하세요.", zh: "" }], zh: "" }, { lineZh: [], zh: "" }, 0), "");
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

// ---- Fallback file: 4 real Naver articles, baked translation/grammar/etymology ----
test("fallback file: 4 real Naver articles, non-empty lines, 8-12 words each, etymology in the fixed format", () => {
  assert.equal(fallbackArticles.length, 4);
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
      assert.ok(point.examples.length >= 1, `${art.id} ${point.pattern} has an other example`);
      // v2:每个点都带一个真实的文中原句(高亮用)+文章以外的其他例句。
      assert.ok(point.articleEx && point.articleEx.text, `${art.id} ${point.pattern} has a baked article sentence`);
      assert.ok(art.lines.some((line) => line.text === point.articleEx.text), `${art.id} ${point.pattern} article sentence is a real line`);
      const norm = (s) => String(s || "").replace(/\s+/g, "").replace(/[“”"']/g, "");
      assert.ok(!point.examples.some((ex) => art.lines.some((line) => norm(line.text) === norm(ex.text))), `${art.id} ${point.pattern} examples are not article lines`);
    }
    // 导读:每篇都有一句短介绍,放在正文最前面。
    assert.ok(typeof art.intro === "string" && art.intro.length >= 5 && art.intro.length <= 60, `${art.id} has a short intro`);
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
  // 文章 D(레몬물):시각 在这里是“当地时间”,수도 是“-(으)ㄹ 수도 있다”
  // 的语法,都不是词书那个意思,不能当重点词。
  const artD = fallbackArticles.find((art) => art.id === "news-20261207-d");
  assert.ok(artD, "article D exists");
  assert.ok(!artD.words.some((word) => word.word === "시각"), "시각 here means 当地时间, not 视角/观点");
  assert.ok(!artD.words.some((word) => word.word === "수도"), "수도 here is the -(으)ㄹ 수도 있다 grammar, not 首都");
  assert.ok(artD.words.some((word) => word.word === "대체로"), "대체로 is a real word in article D");
  assert.ok(artD.words.some((word) => word.word === "아울러"), "아울러 is a real word in article D");
  assert.equal(artD.level, "TOPIK 4");
  assert.equal(artD.lines.length, 34);
});

// v2:备用文章的每个语法点都能在正文里定位到高亮(除了两个元音缩约
// 实在定位不到的,详情里只显示原句,不硬标)。
test("fallback grammar: every point resolves to a real article sentence with a highlight, except the two vowel-contraction cases", () => {
  const NO_HIGHLIGHT = new Set(["-아/어지다", "-(아/어/여)야 하다"]);
  for (const art of fallbackArticles) {
    for (const point of art.grammar) {
      const d = newsGrammarDetail(point, art, newsDetail(art));
      assert.ok(d.articleEx, `${art.id} ${point.pattern} has an article sentence`);
      assert.ok(art.lines.some((line) => line.text === d.articleEx.text), `${art.id} ${point.pattern} sentence is real`);
      if (NO_HIGHLIGHT.has(point.pattern)) {
        assert.ok(d.articleEx.at < 0 || d.articleEx.length === 0, `${art.id} ${point.pattern} honestly has no highlight`);
      } else {
        assert.ok(d.articleEx.at >= 0 && d.articleEx.length > 0, `${art.id} ${point.pattern} has a highlight span`);
        const marked = d.articleEx.text.slice(d.articleEx.at, d.articleEx.at + d.articleEx.length);
        assert.ok(marked.length >= 1, `${art.id} ${point.pattern} highlighted surface non-empty`);
      }
      assert.ok(d.examples.length >= 1, `${art.id} ${point.pattern} has other examples`);
    }
  }
});

// ---- v2 渲染:语法只列清单,点开看详情 ----
test("news article grammar: collapsed list shows only the forms, no note or examples; clicking opens the detail", () => {
  const art = fallbackArticles[0];
  ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
  ui.newsDetail = {};
  const detail = newsDetail(art);
  // 没点开:列表里只有语法形式,讲解和例句都不出现。
  let html = render(route(`#/news/${art.id}`));
  const grammarAt = html.indexOf("本文语法");
  const grammarHtml = html.slice(grammarAt);
  for (const point of art.grammar) assert.ok(grammarHtml.includes(point.pattern), point.pattern);
  assert.match(grammarHtml, /data-act="news-grammar-open"/);
  assert.doesNotMatch(grammarHtml, /story-grammar-ex/, "no examples visible in the collapsed list");
  for (const point of art.grammar) assert.ok(!grammarHtml.includes(point.note), `${point.pattern} note hidden until opened`);
  // 点开第 0 个:详情里有讲解、带高光的文中原句、其他例句。
  detail.grammarOpen = 0;
  html = render(route(`#/news/${art.id}`));
  const point = art.grammar[0];
  assert.ok(html.includes(point.note), "detail shows the explanation");
  const d = newsGrammarDetail(point, art, detail);
  assert.ok(html.includes("文章里就是这么用的"), "detail shows the article-usage section");
  assert.match(html, /grammar-ex-hl/, "article sentence has a highlight");
  assert.ok(html.includes("再多看几个例子"), "detail shows other examples");
  assert.ok(d.examples.every((ex) => html.includes(ex.text)), "other examples shown");
  // 再点一次(关掉):详情消失,列表还在。
  detail.grammarOpen = -1;
  html = render(route(`#/news/${art.id}`));
  assert.doesNotMatch(html, /文章里就是这么用的/);
  assert.ok(html.includes(point.pattern), "list still shows the form");
});

test("news article grammar: the two no-highlight points still show the sentence, just without a highlight", () => {
  const art = fallbackArticles[0];
  ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
  ui.newsDetail = {};
  const detail = newsDetail(art);
  const idx = art.grammar.findIndex((point) => point.pattern === "-아/어지다");
  assert.ok(idx >= 0, "-아/어지다 exists in article A");
  detail.grammarOpen = idx;
  const html = render(route(`#/news/${art.id}`));
  const d = newsGrammarDetail(art.grammar[idx], art, detail);
  assert.ok(d.articleEx, "sentence present");
  assert.ok(html.includes(d.articleEx.text.slice(0, 20)), "sentence shown in the detail");
  assert.doesNotMatch(html, /grammar-ex-hl/, "no fake highlight for this point");
});

// ---- Rendering: home adds the section, existing content stays; English side has no news ----
test("home (Korean): adds 今日热点 below 今日日记, keeps existing content, lists the 4 articles", () => {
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

test("news list: lists the 4 articles with level and Naver source", () => {
  ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
  const html = render(route("#/news"));
  assert.match(html, /今日热点/);
  for (const art of fallbackArticles) {
    assert.ok(html.includes(art.title), art.id);
    assert.ok(html.includes(art.level), art.id);
  }
});

test("news article: intro first, Korean text, per-sentence 翻译 toggle, full translation below, grammar after, flip cards with etymology", () => {
  const art = fallbackArticles[0];
  ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
  ui.newsDetail = {};
  const html = render(route(`#/news/${art.id}`));
  assert.ok(html.includes(art.title));
  assert.match(html, /在 Naver 上看原文/);
  assert.ok(html.includes(art.lines[0].text.slice(0, 20)), "article text shown");
  // 导读在正文最前面,标题下面、韩文之前。
  assert.match(html, /news-intro/);
  assert.ok(html.includes(art.intro), "intro text shown");
  assert.ok(html.indexOf(art.intro) < html.indexOf(art.lines[0].text.slice(0, 20)), "intro is before the Korean text");
  // 每句下面都有“翻译”按钮,没点开时不显示那句的中文。
  assert.match(html, /data-act="news-line-zh"/);
  assert.ok(html.includes(">翻译</button>"), "translate button label");
  assert.doesNotMatch(html, /class="line-zh"/, "no per-sentence translation shown before tapping");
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

test("news article: per-sentence 翻译 toggle shows that sentence's own translation, hides on second tap", () => {
  const art = fallbackArticles[0];
  ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
  ui.newsDetail = {};
  const detail = newsDetail(art);
  // 模拟后台已补好每句翻译(行数和原文一致)。
  detail.lineZh = art.lines.map((line, i) => `第${i + 1}句中文`);
  detail.lineZhState = "done";
  // 没点开:不显示。
  let html = render(route(`#/news/${art.id}`));
  assert.doesNotMatch(html, /第1句中文/);
  assert.doesNotMatch(html, /第2句中文/);
  // 点开第 0 句:只显示第 0 句的翻译,不显示别句的。
  detail.lineZhOpen[0] = true;
  html = render(route(`#/news/${art.id}`));
  assert.match(html, /第1句中文/);
  assert.doesNotMatch(html, /第2句中文/);
  assert.match(html, /收起翻译/);
  // 再点一次(关掉):又不显示了。
  detail.lineZhOpen[0] = false;
  html = render(route(`#/news/${art.id}`));
  assert.doesNotMatch(html, /第1句中文/);
  assert.match(html, />翻译<\/button>/);
});

test("news article: buttons are cute pink pills, not browser-grey", () => {
  const art = fallbackArticles[0];
  ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
  ui.newsDetail = {};
  const html = render(route(`#/news/${art.id}`));
  // 翻译/讲解/收藏三个按钮都有 news-btn 这个 class,不是没 class 的灰底按钮。
  assert.match(html, /class="news-btn[^"]*" data-act="news-line-zh"/);
  assert.match(html, /class="news-btn" data-act="explain"/);
  assert.match(html, /class="news-btn[^"]*" data-act="fav-line"/);
  const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\.news-btn \{[^}]*background: #FDE8EE/);
  assert.match(css, /\.news-btn\.on \{[^}]*background: #A8D5BA/);
  assert.match(css, /\.news-intro \{[^}]*#FDE8EE/);
  assert.doesNotMatch(css.slice(css.indexOf(".news-btn")), /#f0efe9|#eeede6|#e8e7df/i);
});

test("news article: detail keeps baked translation and grammar, no runtime fill needed", () => {
  const art = fallbackArticles[0];
  const detail = newsDetail(art);
  assert.equal(detail.zhState, "done");
  assert.equal(detail.grammarState, "done");
  assert.ok(detail.grammar.length >= 1);
  // 导读也是自带的;每句翻译初始是空的(后台补),开关也是空的。
  assert.equal(detail.introState, "done");
  assert.equal(detail.intro, art.intro);
  assert.equal(detail.lineZhState, "idle");
  assert.deepEqual(detail.lineZh, []);
  assert.deepEqual(detail.lineZhOpen, {});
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

// ---- 每句翻译 + 导读:纯函数 ----
test("parseNewsLineZh: row count must match the Korean sentence count exactly, or nothing is shown", () => {
  assert.deepEqual(parseNewsLineZh("第一句\n第二句\n第三句", 3), ["第一句", "第二句", "第三句"]);
  assert.equal(parseNewsLineZh("第一句\n第二句", 3), null, "one line short: do not show a shifted translation");
  assert.equal(parseNewsLineZh("第一句\n第二句\n第三句\n第四句", 3), null, "one line extra: do not show");
  assert.equal(parseNewsLineZh("", 3), null);
  assert.equal(parseNewsLineZh("第一句", 0), null);
});

test("newsLineZhPrompt: asks for one Chinese line per Korean sentence, same order, no numbering", () => {
  const prompt = newsLineZhPrompt(["안녕하세요.", "날씨가 좋아요."]);
  assert.match(prompt, /안녕하세요\./);
  assert.match(prompt, /날씨가 좋아요\./);
  assert.match(prompt, /一句韩语只翻一句中文/);
  assert.match(prompt, /不要编号/);
});

test("newsIntroPrompt: asks for one cute Chinese sentence about the article topic", () => {
  const prompt = newsIntroPrompt({ title: "레몬물 이야기", lines: [{ text: "레몬물은 좋아요." }, { text: "콩팥에 좋아요." }] });
  assert.match(prompt, /레몬물 이야기/);
  assert.match(prompt, /레몬물은 좋아요\./);
  assert.match(prompt, /一句话/);
  assert.match(prompt, /亲切可爱/);
  assert.match(prompt, /只返回这一句话/);
});

// ---- 热榜公开页:不用 key、不用登录,每天自动换新 ----
// (Naver Cloud 注册被新加坡手机号/地址卡住,Open API 走不通,改走
// news.naver.com/main/ranking/popularDay.naver 公开榜。)
import newsHandler, {
  _resetNewsCache,
  decodeRankingHtml,
  normalizeTitle,
  parseRanking,
  pickCandidates,
} from "../api/news.js";

const RANKING_HTML = `
<div class="rankingnews_box"><strong class="rankingnews_name">중앙일보</strong>
<ul class="rankingnews_list"><li><div class="list_content">
<a href="https://n.news.naver.com/article/025/0003570587?ntype=RANKING" class="list_title nclicks('RBP.rnknws')">[단독] “업무마비” LG전자 사이버 공격 정황</a>
</div></li><li><div class="list_content">
<a href="https://n.news.naver.com/article/025/0003570588?ntype=RANKING" class="list_title">의사 제치고 3위 올랐다…중·고생이 꽂힌 직업</a>
</div></li></ul></div>
<div class="rankingnews_box"><strong class="rankingnews_name">연합뉴스</strong>
<ul class="rankingnews_list"><li><div class="list_content">
<a href="https://n.news.naver.com/article/001/0016483850?ntype=RANKING" class="list_title">“업무마비” LG전자 사이버 공격 정황…공장 올스톱</a>
</div></li><li><div class="list_content">
<a href="https://n.news.naver.com/article/001/0016483851?ntype=RANKING" class="list_title">학예회 연습하던 아이 정수리가 ‘휑’…CCTV 충격</a>
</div></li></ul></div>
<div class="rankingnews_box"><strong class="rankingnews_name">매일경제</strong>
<ul class="rankingnews_list"><li><div class="list_content">
<a href="https://n.news.naver.com/article/009/0005550001?ntype=RANKING" class="list_title">정부 발표…경제 회복 조사 결과 나왔다</a>
</div></li></ul></div>
<a href="https://n.news.naver.com/article/025/0003570587?ntype=RANKING" class="other">重复链接</a>
<a href="https://example.com/not-naver">不是新闻链接</a>
`;

test("decodeRankingHtml: EUC-KR content-type decodes Korean, UTF-8 also works, no charset defaults to UTF-8", () => {
  // 뉴스 in EUC-KR bytes (b4 ba bd ba), 가 = b0 a1.
  const euc = new Uint8Array([0xb4, 0xba, 0xbd, 0xba, 0x20, 0xb0, 0xa1]);
  assert.equal(decodeRankingHtml(euc.buffer, "text/html;charset=EUC-KR"), "뉴스 가");
  assert.equal(decodeRankingHtml(euc.buffer, "text/html;CHARSET=euc-kr"), "뉴스 가");
  const utf8 = new TextEncoder().encode("뉴스 가");
  assert.equal(decodeRankingHtml(utf8.buffer, "text/html;charset=UTF-8"), "뉴스 가");
  assert.equal(decodeRankingHtml(utf8.buffer, ""), "뉴스 가");
});

test("parseRanking: extracts press/id/url/title from list_title anchors, strips the query, dedupes by id", () => {
  const items = parseRanking(RANKING_HTML);
  assert.equal(items.length, 5);
  assert.deepEqual(items[0], {
    press: "025",
    id: "025/0003570587",
    url: "https://n.news.naver.com/article/025/0003570587",
    title: "[단독] “업무마비” LG전자 사이버 공격 정황",
  });
  assert.equal(items[1].press, "025");
  assert.equal(items[2].press, "001");
  assert.equal(items[4].press, "009");
  assert.ok(!items.some((item) => item.url.includes("example.com")), "non-Naver link ignored");
  assert.deepEqual(parseRanking(""), []);
  assert.equal(parseRanking("<p>no links</p>").length, 0);
});

test("normalizeTitle: strips [단독] prefix, quotes and punctuation for dedup", () => {
  assert.equal(normalizeTitle("[단독] “업무마비” LG전자 사이버 공격 정황"), normalizeTitle("업무마비 LG전자 사이버 공격 정황"));
  assert.equal(normalizeTitle("a b…c"), "abc");
  assert.equal(normalizeTitle(""), "");
});

test("pickCandidates: one per press first, same story only once, fills to 3, repeats press only when needed", () => {
  const items = parseRanking(RANKING_HTML);
  const picked = pickCandidates(items, 3);
  assert.equal(picked.length, 3);
  // 025 的头条和 001 的头条是同一条 LG 新闻,只留一篇。(normalizeTitle
  // 会把标题转成小写,所以这里用小写 lg 匹配。)
  assert.equal(picked.filter((item) => normalizeTitle(item.title).includes("lg전자사이버공격정황")).length, 1);
  assert.equal(new Set(picked.map((item) => item.press)).size, 3, "spread across 3 presses");
  const two = pickCandidates(items.slice(0, 2), 3);
  assert.equal(two.length, 2, "fewer candidates than max is fine");
  const samePress = [
    { press: "025", id: "025/1", url: "https://n.news.naver.com/article/025/1", title: "첫 번째 뉴스" },
    { press: "025", id: "025/2", url: "https://n.news.naver.com/article/025/2", title: "두 번째 뉴스" },
    { press: "025", id: "025/3", url: "https://n.news.naver.com/article/025/3", title: "세 번째 뉴스" },
  ];
  assert.equal(pickCandidates(samePress, 3).length, 3, "repeats a press when there is nothing else");
  // 默认一天 4 篇:不传 max 就挑 4 篇。
  const four = pickCandidates(items);
  assert.equal(four.length, 4, "default picks 4 articles a day");
  assert.equal(new Set(four.map((item) => item.id)).size, 4, "four distinct articles");
});

// 正文要过关:800–4000 字、≥8 行、≥8 个 TOPIK 词。用词书里真实
// 有的词(학교/친구/시간/참여하다/날씨/행사/문제/해결/방법/사회/
// 경제/생활/사람/정부/발표/조사/결과/시작/중요하다/필요하다)。
function testArticleHtml(title) {
  const paras = [
    "학교 앞에서 친구를 만났어요. 시간은 오후 세 시예요. 날씨가 정말 좋네요. 오늘 행사가 시작되어서 많은 사람이 참여했고, 모두 함께 즐거운 시간을 보냈어요.",
    "사회 문제를 해결하는 방법을 함께 생각했어요. 정부 발표에 따르면 조사 결과가 중요하다고 해요. 경제와 생활이 모두 관련이 있어서 사람들이 관심을 가지고 있어요.",
    "친구와 함께 시간을 보내며 문제를 이야기했어요. 해결 방법이 필요하다고 생각해요. 학교 행사에 참여한 사람들이 많았고, 모두 열심히 준비했어요.",
    "날씨가 좋아서 생활이 편해졌어요. 사회와 경제의 변화를 조사했어요. 발표를 들은 사람들은 결과를 기다리고 있고, 내일 다시 모이기로 했어요.",
    "정부 발표에 따르면 결과가 중요하다고 해요. 친구들도 같은 생각을 해요. 시간이 지나면서 문제가 해결되기 시작했고, 모두가 안심했어요.",
    "방법이 필요했던 사람들을 도왔어요. 행사에 참여한 친구가 학교 이야기를 했어요. 생활 속 작은 변화가 모여 사회를 바꿀 수 있다고 해요.",
    "조사 결과, 경제가 좋아지면 생활도 좋아진다고 해요. 시작이 중요해요. 끝날 때까지 함께 문제를 해결하기로 했고, 서로를 응원했어요.",
    "학교에서 열린 행사에 친구가 참여했어요. 시간은 오후였고 날씨도 좋았어요. 사회의 변화를 이야기하는 발표가 있었고, 많은 사람이 들었어요.",
    "문제를 해결하려면 방법이 필요해요. 정부 조사에 따르면 생활과 경제는 서로 연결되어 있어요. 발표 후 친구들이 모여서 이야기를 나누었어요.",
    "친구는 학교 앞에서 시간을 보냈어요. 행사가 끝난 뒤에도 사람들이 남아서 이야기를 나누었어요. 사회가 조금씩 바뀌고 있다는 것을 느꼈어요.",
  ];
  const body = paras.join("<br>");
  return `<html><head><title>${title} - 네이버 뉴스</title></head><body>`
    + `<div>2026.12.07. 오후 3시</div><article id="dic_area">${body}</article></body></html>`;
}

function stubFetch(handlerFn) {
  const real = globalThis.fetch;
  globalThis.fetch = handlerFn;
  return () => { globalThis.fetch = real; };
}

function mockRes({ ok = true, status = 200, body = "", contentType = "text/html;charset=UTF-8" }) {
  const bytes = new TextEncoder().encode(body);
  return {
    ok, status,
    headers: { get: (name) => (String(name).toLowerCase() === "content-type" ? contentType : null) },
    arrayBuffer: async () => bytes.buffer,
    text: async () => body,
    json: async () => JSON.parse(body),
  };
}

async function callNews() {
  const chunks = [];
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(chunk) { chunks.push(chunk); },
  };
  await newsHandler({ method: "GET" }, res);
  return JSON.parse(chunks.join(""));
}

test("news handler: ranking source returns 4 live articles (source naver-ranking), fallback not used", async () => {
  _resetNewsCache();
  const restore = stubFetch(async (url) => {
    if (String(url).includes("ranking/popularDay")) return mockRes({ body: RANKING_HTML });
    if (String(url).includes("/article/025/0003570587")) return mockRes({ body: testArticleHtml("LG전자 사이버 공격 정황") });
    if (String(url).includes("/article/001/0016483851")) return mockRes({ body: testArticleHtml("어린이집 CCTV 충격") });
    if (String(url).includes("/article/009/0005550001")) return mockRes({ body: testArticleHtml("정부 발표 경제 회복 조사 결과") });
    if (String(url).includes("/article/025/0003570588")) return mockRes({ body: testArticleHtml("의사 제치고 3위 올랐다 중고생 직업") });
    return mockRes({ ok: false, status: 404, body: "" });
  });
  try {
    const payload = await callNews();
    assert.equal(payload.source, "naver-ranking");
    assert.equal(payload.articles.length, 4);
    for (const art of payload.articles) {
      assert.match(art.id, /^news-\d{4}-\d{2}-\d{2}-\d$/);
      assert.ok(art.title.length > 5, art.id);
      assert.ok(art.lines.length >= 8, art.id);
      assert.ok(art.words.length >= 8, `${art.id} words: ${art.words.length}`);
      assert.match(art.url, /^https:\/\/n\.news\.naver\.com\/article\/\d+\/\d+$/);
      assert.equal(art.zh, "");
      assert.deepEqual(art.grammar, []);
    }
    const urls = payload.articles.map((art) => art.url);
    assert.equal(new Set(urls).size, 4, "four distinct articles");
  } finally {
    restore();
  }
});

test("news handler: tries more candidates when some fail the gates, still returns 4", async () => {
  // 6 家媒体各 1 篇,第 1 篇正文太短(过不了 800 字),后面 5 篇都够格。
  // 只给 4 个候选的话,第 1 篇一挂就只剩 3 篇;多给候选才能补满 4 篇。
  const ranking = [1, 2, 3, 4, 5, 6].map((n) => `
<div class="rankingnews_box"><strong class="rankingnews_name">매체${n}</strong>
<ul class="rankingnews_list"><li><div class="list_content">
<a href="https://n.news.naver.com/article/0${n}0/000000000${n}?ntype=RANKING" class="list_title">제목${n} 뉴스 기사입니다</a>
</div></li></ul></div>`).join("");
  const shortHtml = `<html><head><title>짧은 기사 - 네이버 뉴스</title></head><body><div>2026.12.07. 오후 3시</div><article id="dic_area">짧은 기사입니다.</article></body></html>`;
  _resetNewsCache();
  const restore = stubFetch(async (url) => {
    if (String(url).includes("ranking/popularDay")) return mockRes({ body: ranking });
    if (String(url).includes("/article/010/0000000001")) return mockRes({ body: shortHtml });
    return mockRes({ body: testArticleHtml("좋은 기사") });
  });
  try {
    const payload = await callNews();
    assert.equal(payload.source, "naver-ranking");
    assert.equal(payload.articles.length, 4, "skips the too-short first candidate and fills to 4");
    assert.ok(!payload.articles.some((art) => art.url.includes("/article/010/0000000001")), "the too-short article is not included");
  } finally {
    restore();
  }
});

test("news handler: ranking fetch fails -> fallback articles (source fallback), page never blank", async () => {
  _resetNewsCache();
  const restore = stubFetch(async () => { throw new Error("network down"); });
  try {
    const payload = await callNews();
    assert.equal(payload.source, "fallback");
    assert.equal(payload.articles.length, 4);
    assert.equal(payload.articles[0].id, fallbackArticles[0].id);
  } finally {
    restore();
  }
});

test("news handler: ranking page has no usable articles -> fallback", async () => {
  _resetNewsCache();
  const restore = stubFetch(async () => mockRes({ body: "<html><body>no articles here</body></html>" }));
  try {
    const payload = await callNews();
    assert.equal(payload.source, "fallback");
    assert.equal(payload.articles.length, 4);
  } finally {
    restore();
  }
});

test("news handler: non-GET returns 405", async () => {
  _resetNewsCache();
  const chunks = [];
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(chunk) { chunks.push(chunk); },
  };
  await newsHandler({ method: "POST" }, res);
  assert.equal(res.statusCode, 405);
  assert.equal(JSON.parse(chunks.join("")).error, "Method not allowed.");
});

// ---- 2026-12-18 修复:抓取重试 + fallback 不缓存 ----
// 线上曾静默退回 12-07 备用文章:单次抓取失败就整天 fallback,
// 还被 CDN 缓存住。现在热榜重试、fallback 带 reason 且 no-store,
// 下一次请求会重新抓。
async function callNewsWithHeaders() {
  const chunks = [];
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(chunk) { chunks.push(chunk); },
  };
  await newsHandler({ method: "GET" }, res);
  return { payload: JSON.parse(chunks.join("")), headers: res.headers };
}

test("news handler: transient ranking failures are retried and live articles still return", async () => {
  _resetNewsCache();
  let rankingCalls = 0;
  const restore = stubFetch(async (url) => {
    if (String(url).includes("ranking/popularDay")) {
      rankingCalls += 1;
      if (rankingCalls < 3) throw new Error("transient network error");
      return mockRes({ body: RANKING_HTML });
    }
    return mockRes({ body: testArticleHtml("좋은 기사") });
  });
  try {
    const { payload } = await callNewsWithHeaders();
    assert.equal(payload.source, "naver-ranking");
    assert.equal(payload.articles.length, 4);
    assert.ok(rankingCalls >= 3, "ranking was retried");
  } finally {
    restore();
  }
});

test("news handler: fallback carries a reason, is no-store, and the next request retries live", async () => {
  _resetNewsCache();
  let down = true;
  const restore = stubFetch(async (url) => {
    if (down) throw new Error("network down");
    if (String(url).includes("ranking/popularDay")) return mockRes({ body: RANKING_HTML });
    return mockRes({ body: testArticleHtml("좋은 기사") });
  });
  try {
    const first = await callNewsWithHeaders();
    assert.equal(first.payload.source, "fallback");
    assert.equal(first.payload.reason, "ranking-fetch-failed");
    assert.equal(first.headers["Cache-Control"], "no-store", "fallback must never be CDN-cached");
    down = false;
    const second = await callNewsWithHeaders();
    assert.equal(second.payload.source, "naver-ranking", "fallback was not memory-cached; retry succeeds");
    assert.equal(second.payload.articles.length, 4);
  } finally {
    restore();
  }
});
