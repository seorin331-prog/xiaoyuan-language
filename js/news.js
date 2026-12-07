// 今日热点:每天 4 篇 Naver 热点新闻精读 + TOPIK 背单词(韩语 only)。
//
// 数据流:浏览器先取 /api/news(服务端每天从 Naver 热榜公开页拉
// 当天的真新闻,不用 key;拉不到就直接返回备用文章)。取不到就用
// 本地的 content/news-fallback.js,页面绝不空白。翻译、本文语法、
// 词源走现有的 /api/ai,和生成文章那套做法一样:先占位,后台补,
// 补好重画。
import { apiUrl } from "./api.js";
import { ui } from "./session.js";
import { highlightStory, koreanStemVariants, toJamo } from "./util.js";
import { findMatch, grammarEndings, highlightEnding } from "./grammar-match.js";
import { fallbackArticles, FALLBACK_DATE } from "../content/news-fallback.js";

// 本文语法:最多 8 个点(用户从 6 改成 8),每点 1–2 句讲解 + 1–2 个例句。
export const NEWS_MAX_GRAMMAR = 8;
// 每篇文章的 TOPIK 重点词:8–12 个,翻卡片背。
export const NEWS_WORD_MIN = 8;
export const NEWS_WORD_TARGET = 12;

// 翻卡片也不背的词:纯功能词、超基础词。词书按频率排,光按词书顺序
// 挑会全是 이것/하다 这类词,先把它们滤掉,卡片才值得背。
export const NEWS_WORD_STOPLIST = new Set(
  ("것 수 나 너 그 이 저 뭐 때 곳 일 년 월 날 밤 집 물 밥 사람 우리 자기 모두 같이 지금 오늘 내일 어제 여기 거기 저기 누구 어디 언제 왜 어떻게 이것 그것 저것 정말 아주 너무 잘 못 안 또 다시 먼저 나중 사이 위 아래 앞 뒤 옆 속 밖 중 후 전 하다 있다 없다 되다 않다 가다 오다 주다 받다 보다 듣다 말하다 생각하다 알다 모르다 크다 작다 좋다 나쁘다 많다 적다 먹다 마시다 자다 일어나다 앉다 서다 걷다 뛰다 오르다 내리다 열다 닫다 시작하다 끝나다 살다 죽다 태어나다 자라다 배우다 가르치다 일하다 쉬다 놀다 웃다 울다 사랑하다 좋아하다 싫어하다 만나다 헤어지다 사다 팔다").split(" "),
);

// 词书优先级:高级词先挑(更值得背),再中级、初级。
const BOOK_PRIO = { "topik-3": 0, "topik-2": 1, "topik-1": 2 };

// 韩文正文按句切行:段落先按换行切,再按句末标点切。行是精读页的单位:
// 点词查词、朗读、收藏句子都按行来。
export function splitNewsSentences(text) {
  const out = [];
  for (const para of String(text || "").split(/\n+/)) {
    for (const piece of para.split(/(?<=[.!?…」”’])\s+/)) {
      const line = piece.trim();
      if (line.length >= 4) out.push(line);
    }
  }
  return out;
}

// 新闻正文的语法点(只韩语):只列文中真正出现的语法。讲解 1–2 句中文,
// 说清这语法在这篇文章里是怎么用的(结合文中的意思);例句是文章以外
// 的其他例句,不要用文中的原句。文中例句不由 AI 给,运行时从正文里
// 找(见 findNewsGrammarLine),保证高亮的那句一定是原文。一行一个
// 点,严格格式,多余的不要。
export function newsGrammarPrompt(text) {
  return `列出下面这篇韩语新闻里实际用到的主要语法点,最多 ${NEWS_MAX_GRAMMAR} 个。只列文中真正出现的语法,不要列文中没有的。每个点给 1–2 句中文讲解(说清这个语法在这篇文章里是怎么用的,结合文中的意思)和 1–2 个其他例句(文章以外的例句,不要用文中的原句)。严格按下面的格式返回,一行一个语法点,不要多余文字,不要 markdown,不要编号:\n语法点 | 讲解(1–2 句) | 其他例句1韩语 | 其他例句1中文 | 其他例句2韩语 | 其他例句2中文\n第二个例句可以没有,没有就只写 4 个字段。\n${text}`;
}

// 解析上面的格式:pattern | note | 其他例句韩语 | 其他例句中文(成对
// 出现)。格式不对的行直接丢掉,宁可少一个点也不在页面上放垃圾;
// 最多 8 个。articleEx(文中原句)不在这里,由 fillNewsGrammar 在
// 运行时从正文里找出来贴上(见 attachNewsGrammarArticleEx)。
export function parseNewsGrammar(text) {
  const out = [];
  for (const raw of String(text || "").split(/\n+/)) {
    const line = raw.trim().replace(/^\d+\s*[.、:：)）\]]\s*/, "");
    if (!line) continue;
    const fields = line.split("|").map((field) => field.trim());
    if (fields.length < 2) continue;
    const [pattern, note, ...rest] = fields;
    if (!pattern || !note) continue;
    const examples = [];
    for (let i = 0; i + 1 < rest.length; i += 2) {
      if (rest[i]) examples.push({ text: rest[i], zh: rest[i + 1] || "" });
    }
    // 字段是奇数个:最后一个没配上中文,也是一个能用的例句。
    if (rest.length % 2 === 1 && rest[rest.length - 1]) {
      examples.push({ text: rest[rest.length - 1], zh: "" });
    }
    out.push({ pattern, note, articleEx: null, examples: examples.slice(0, 2) });
    if (out.length >= NEWS_MAX_GRAMMAR) break;
  }
  return out;
}

// 语法高亮:在文中的原句里找到这个语法形式的位置,返回 { at, length,
// ending }。正文里的动词都是活用形,词典形结尾永远对不上,所以分
// 三档找:1) 完整结尾(grammarEndings,最长的先试)+现在时/缩约变体;
// 2) 去掉末尾词典形动词的核心(는 셈이다→는 셈, 다고 답하다→다고);
// 3) 核心放宽边界(后面是动词活用开头 이/하/되 也算);多词核心实在
// 找不到时,只高亮最后一个最具辨识度的词(도움이)。返回 null 表示
// 这句里定位不到语法形式,不要硬标一个假高亮。
function presentVariants(ending) {
  if (!ending.endsWith("다") || ending.length < 2) return [];
  const stem = ending.slice(0, -1);
  return [stem + "ㄴ다", stem + "는다"];
}

// 이 + 았/었 的缩约:이었던→였던, 이었다→였다。았/었 开头的结尾也试
// 缩约形,不然 3위였던 这种对不上。
function contractedVariants(ending) {
  if (ending.startsWith("았")) return [`였${ending.slice(1)}`];
  if (ending.startsWith("었")) return [`였${ending.slice(1)}`];
  return [];
}

const NEWS_VERB_SUFFIX = /(?:하다|되다|이다|있다|없다|가다|오다|주다|받다)$/;

// 语法核心:去掉末尾的词典形动词。两种去法:只去动词后缀(는 셈이다
// →는 셈),整词去掉(다고 답하다→다고, 답하다 是跟在后面的动词,
// 不是语法本身)。返回去重后的核心结尾,最长的先试。
function newsGrammarCores(pattern) {
  const out = new Set();
  for (const end of grammarEndings(pattern)) {
    const coreA = end.replace(/\s*(?:하다|되다|이다|있다|없다|가다|오다)$/, "").trim();
    if (coreA && coreA !== end && coreA.length >= 2) out.add(coreA);
    const parts = end.split(/\s+/);
    const last = parts[parts.length - 1] || "";
    if (parts.length > 1 && NEWS_VERB_SUFFIX.test(last)) {
      const coreB = parts.slice(0, -1).join(" ").trim();
      if (coreB && coreB.length >= 2) out.add(coreB);
    }
  }
  return [...out].sort((a, b) => b.length - a.length);
}

const NEWS_VERB_START = [toJamo("이"), toJamo("하"), toJamo("되")];

// 核心结尾的边界放宽:后面可以是空格、句末、标点,也可以是动词活用
// 开头(이/하/되 的活用形:이다、했다、됐다)。核心至少 2 个音节。
function findNewsCore(text, core) {
  if (!core || core.length < 2) return null;
  let at = text.indexOf(core);
  while (at !== -1) {
    const next = text[at + core.length];
    if (next === undefined || /\s/.test(next) || /[?.!…。,;]/.test(next)) return { at, length: core.length };
    const nextJamo = toJamo(next);
    if (NEWS_VERB_START.some((start) => nextJamo.startsWith(start))) return { at, length: core.length };
    at = text.indexOf(core, at + 1);
  }
  return null;
}

export function newsGrammarHighlight(text, pattern) {
  const clean = String(pattern || "").replace(/（[^）]*）/g, "").trim();
  if (!clean || !text) return null;
  for (const ending of grammarEndings(clean)) {
    const m = findMatch(text, ending);
    if (m) return { at: m.at, length: m.length, ending };
    for (const variant of [...presentVariants(ending), ...contractedVariants(ending)]) {
      const vm = findMatch(text, variant);
      if (vm) return { at: vm.at, length: vm.length, ending: variant };
    }
  }
  for (const core of newsGrammarCores(clean)) {
    const m = findMatch(text, core);
    if (m) return { at: m.at, length: m.length, ending: core };
  }
  for (const core of newsGrammarCores(clean)) {
    const m = findNewsCore(text, core);
    if (m) return { at: m.at, length: m.length, ending: core };
  }
  // 多词核心的最后一个词(도움이、조사):核心本身在句里被隔开时,
  // 只高亮这个最具辨识度的词。
  for (const core of newsGrammarCores(clean)) {
    const words = core.split(/\s+/).filter((word) => word.length >= 2);
    const last = words[words.length - 1];
    if (!last || last === core) continue;
    const m = findMatch(text, last) || findNewsCore(text, last);
    if (m) return { at: m.at, length: m.length, ending: last };
  }
  return null;
}

// 在正文里找这个语法实际出现的第一句(高亮能定位到的那句),返回
// { index, text, zh, at, length, ending }。找不到返回 null——不要
// 编一句顶上。
export function findNewsGrammarLine(pattern, lines) {
  for (let i = 0; i < (lines || []).length; i++) {
    const line = lines[i] || {};
    const text = line.text || "";
    if (!text) continue;
    const hl = newsGrammarHighlight(text, pattern);
    if (hl) return { index: i, text, zh: line.zh || "", ...hl };
  }
  return null;
}

const normNewsLine = (s) => String(s || "").replace(/\s+/g, "").replace(/[“”"']/g, "");

// 给一个语法点贴上文中原句(高亮用):先认自带的 articleEx(备用文章
// 人工核对过),核对不上再从正文里现找;都找不到就返回 null,详情
// 里只显示讲解和其他例句,不硬标高亮。返回 { index, text, zh, at, length, ending }。
export function resolveNewsGrammarArticleEx(point, article) {
  const lines = article?.lines || [];
  if (!lines.length) return null;
  const baked = point?.articleEx?.text;
  if (baked) {
    const idx = lines.findIndex((line) => normNewsLine(line.text) === normNewsLine(baked) || normNewsLine(line.text).includes(normNewsLine(baked)));
    if (idx !== -1) {
      const hl = newsGrammarHighlight(lines[idx].text, point.pattern);
      return { index: idx, text: lines[idx].text, zh: lines[idx].zh || point.articleEx.zh || "", ...(hl || { at: -1, length: 0 }) };
    }
  }
  const found = findNewsGrammarLine(point.pattern, lines);
  return found;
}

// 把 articleEx 贴到每个语法点上(运行时现场生成的语法走这一步,
// 备用文章自带,也会在这里核对一遍)。就地改 detail.grammar。
export function attachNewsGrammarArticleEx(points, article) {
  for (const point of points || []) {
    if (!point) continue;
    const resolved = resolveNewsGrammarArticleEx(point, article);
    point.articleEx = resolved ? { text: resolved.text, zh: resolved.zh || "", index: resolved.index, at: resolved.at, length: resolved.length } : null;
  }
  return points;
}

// 详情要用的全部数据:讲解、文中原句(带高亮位置和中文翻译)、其他
// 例句(去掉和原句重复的那条)。原句找不到就 articleEx 为 null,详情
// 里只显示讲解和例句,不硬标高亮。
export function newsGrammarDetail(point, article, detail) {
  const resolved = resolveNewsGrammarArticleEx(point, article);
  const articleEx = resolved
    ? { text: resolved.text, zh: newsGrammarArticleZh(article, detail, resolved.index), at: resolved.at, length: resolved.length }
    : null;
  const examples = (point.examples || []).filter((ex) => {
    if (!ex?.text) return false;
    if (articleEx && (normNewsLine(ex.text) === normNewsLine(articleEx.text) || normNewsLine(articleEx.text).includes(normNewsLine(ex.text)))) return false;
    return true;
  });
  return { note: point?.note || "", articleEx, examples };
}

// 文中原句的中文翻译:优先用逐句翻译(lineZh),没有就用整篇翻译里
// 对应的那行(整篇翻译第 0 行是标题,第 i+1 行是第 i 句)。都没有
// 就返回 "",详情里只显示韩文原句。
export function newsGrammarArticleZh(article, detail, index) {
  const lineZh = detail?.lineZh?.[index];
  if (lineZh) return lineZh;
  const zhLines = String(detail?.zh || article?.zh || "").split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const lines = article?.lines || [];
  if (zhLines.length === lines.length + 1 && zhLines[index + 1]) return zhLines[index + 1];
  return "";
}

// 词源:一个词只分三类。外来语标来源的英语,汉字词标汉字,固有词标
// 固有词。一次问一篇文章的全部重点词,带上每个词在文章里那句做语境,
// 同形异义词(의사=医生/意思)才不会标错。
export function newsEtymologyPrompt(items) {
  const lines = (items || []).map(({ word, sentence }) => `“${word}”${sentence ? `（出自：${sentence}）` : ""}`).join("\n");
  return `下面这些韩语词都出自一篇新闻。请逐个判断每个词的词源,只分三类:외래어(外来语,来自英语等外语)、한자어(汉字词,来自汉字)、고유어(固有词,韩语本土词)。严格按下面的格式返回,一行一个词,不要多余文字,不要 markdown,不要编号:\n单词 | 类型 | 来源\n类型只能写 外来语、汉字词、固有词 其中一个。来源:外来语写来源的英语原文(比如 drama),汉字词写它的汉字(比如 學校),固有词写 空。拿不准就写固有词,不要编一个英语或汉字出来。\n${lines}`;
}

// 解析上面的格式:word | 外来语/汉字词/固有词 | 来源。类型不对的行丢掉。
export function parseNewsEtymology(text) {
  const out = {};
  const typeOf = { "外来语": "loan", "한자어": "sino", "汉字词": "sino", "固有词": "native", "고유어": "native" };
  for (const raw of String(text || "").split(/\n+/)) {
    const line = raw.trim().replace(/^\d+\s*[.、:：)）\]]\s*/, "");
    if (!line) continue;
    const fields = line.split("|").map((field) => field.trim());
    if (fields.length < 2) continue;
    const [word, typeName, source = ""] = fields;
    const type = typeOf[typeName];
    if (!word || !type) continue;
    out[word] = { type, source: type === "native" ? "" : source };
  }
  return out;
}

// 每句翻译:逐句翻,不是整篇翻。一句韩语只翻一句中文,顺序和句数
// 都和原文一致,页面上的“翻译”按钮按行取,不怕串句。输入带编号
// 是帮 AI 数数,输出不许带编号、不许多余文字。
export function newsLineZhPrompt(lines) {
  const numbered = (lines || []).map((line, i) => `${i + 1}. ${line}`).join("\n");
  return `把下面这篇韩语新闻的每一句都翻成中文,一句韩语只翻一句中文,顺序不变,句数不变。严格按下面的格式返回,一行一句中文翻译,不要编号,不要多余文字,不要 markdown:\n${numbered}`;
}

// 解析上面的格式:一行一句。行数必须和原文句数完全一致,少一行
// 或多一行都直接丢掉(宁可不显示,也别把别句的翻译贴到这句下面)。
export function parseNewsLineZh(text, count) {
  const lines = String(text || "").split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (!count || lines.length !== count) return null;
  return lines;
}

// 文章导读:放在正文最前面的一句话,说清这篇讲什么,语气亲切可爱,
// 像小源在跟朋友介绍一篇有意思的新闻。只返回这一句话。
export function newsIntroPrompt(article) {
  const head = [article?.title, ...(article?.lines || []).slice(0, 3).map((line) => line.text)].filter(Boolean).join("\n");
  return `下面是一篇韩语新闻的标题和开头。请用一句话、亲切可爱的语气,用中文说说这篇文章主要讲什么,让读者一看就想点进去读。只返回这一句话,不要多余文字,不要 markdown:\n${head}`;
}

// 词源的显示格式,三类固定,拿不准(没数据)就不显示这一行。
// 外来语:词源:英语 drama / 汉字词:词源:汉字 學校 / 固有词:词源:固有词
export function formatEtymology(ety) {
  if (!ety || typeof ety !== "object") return "";
  if (ety.type === "loan") return ety.source ? `词源：英语 ${ety.source}` : "词源：外来语";
  if (ety.type === "sino") return ety.source ? `词源：汉字 ${ety.source}` : "词源：汉字词";
  if (ety.type === "native") return "词源：固有词";
  return "";
}

// 词干必须出现在词的开头(不是中间):highlightStory 的词尾匹配会把
// 合成词里的半截当成词(해당하다 里的 당하、소비자 里的 비、놓치다
// 里的 치),先在这里拦掉。피해/피하다 这种词头相同的拦不住,靠人工
// 核对备用文章。活用变体(돕다→도와요)用词干变体算,不会误杀。
function appearsAtTokenStart(text, word) {
  const isVerb = word.endsWith("다");
  const stem = isVerb ? word.slice(0, -1) : word;
  const variants = isVerb ? koreanStemVariants(stem) : [stem];
  const variantJamos = variants.map((variant) => toJamo(variant));
  const tokens = String(text || "").split(/[\s,.!?…。；：、()\[\]「」『』“”"'\/]+/).filter(Boolean);
  return tokens.some((token) => {
    const tokenJamo = toJamo(token);
    return variantJamos.some((variantJamo) => tokenJamo.startsWith(variantJamo));
  });
}

// 从词书条目里挑这篇文章的 TOPIK 重点词:词必须真实出现在文章里
// (活用形也算,用生成文章那套词干匹配),去掉停用词,同词干的只留
// 一个(참여/참여하다 留动词形),高级词先挑。返回 8–12 个。
// candidates: [{ word, zh, example, exampleZh, bookId }]。
export function pickNewsWords(text, candidates, target = NEWS_WORD_TARGET) {
  const pool = [];
  for (const entry of candidates || []) {
    const word = String(entry?.word || "").trim();
    if (!word || word.includes(" ") || word.length < 2) continue;
    if (NEWS_WORD_STOPLIST.has(word)) continue;
    pool.push({ ...entry, word });
  }
  if (!pool.length || !String(text || "").trim()) return [];
  const { matched } = highlightStory(text, pool.map((entry) => entry.word));
  const matchedSet = new Set(matched);
  const found = pool.filter((entry) => matchedSet.has(entry.word) && appearsAtTokenStart(text, entry.word));
  // 同词干去重:참여/참여하다 只留长的那一个(动词形)。词干是去掉
  // -하다/-다 的根(참여하다→참여, 먹다→먹),只去 -다 会留住 하,
  // 참여하다 和 참여就对不上。
  const byStem = new Map();
  for (const entry of found) {
    const stem = entry.word.replace(/하다$/, "").replace(/다$/, "");
    const prev = byStem.get(stem);
    if (!prev || entry.word.length > prev.word.length) byStem.set(stem, entry);
  }
  const uniq = [...byStem.values()];
  uniq.sort((a, b) => (BOOK_PRIO[a.bookId] ?? 9) - (BOOK_PRIO[b.bookId] ?? 9));
  return uniq.slice(0, Math.max(0, target));
}

// 服务端给 API 文章估 TOPIK 等级:按挑出来的词的词书构成算。高级词
// 占多数就高一级,初级词占多数就低一级,其余默认 TOPIK 3。
export function estimateNewsLevel(words) {
  const list = (words || []).filter((word) => word?.bookId);
  if (!list.length) return "TOPIK 3";
  const hi = list.filter((word) => word.bookId === "topik-3").length / list.length;
  const lo = list.filter((word) => word.bookId === "topik-1").length / list.length;
  if (hi >= 0.6) return "TOPIK 4";
  if (lo >= 0.6) return "TOPIK 2";
  return "TOPIK 3";
}

// 取今天的新闻:先问 /api/news(服务端从 Naver 热榜公开页拉当天
// 的真新闻,拉不到就直接返回备用文章)。连不上服务端就用本地备
// 用文件。结果存在 ui.news 里,一个会话只取一次。
export async function fetchNews() {
  if (ui.news) return ui.news;
  if (ui.newsLoading) return ui.newsLoading;
  ui.newsLoading = (async () => {
    try {
      // Node 测试里没有 location,apiUrl 会直接抛错,下面的 catch 会接住。
      const response = await fetch(apiUrl("/api/news"));
      if (response.ok) {
        const data = await response.json();
        if (Array.isArray(data?.articles) && data.articles.length) {
          ui.news = { date: data.date || "", source: data.source || "api", articles: data.articles };
          return ui.news;
        }
      }
    } catch {
      // 连不上服务端:用本地备用文章顶上。
    }
    ui.news = { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
    return ui.news;
  })();
  try {
    return await ui.newsLoading;
  } finally {
    ui.newsLoading = null;
  }
}

// 按 id 取一篇文章:先看取到的列表,再看本地备用文件(收藏页、
// 句子底页在没打开过新闻列表时也要能解出文章)。
export function getNewsArticle(id) {
  const list = ui.news?.articles || [];
  return list.find((item) => item.id === id) || fallbackArticles.find((item) => item.id === id) || null;
}

// 文章页的运行时状态:翻译、语法、背词进度都按文章 id 存,重画不丢,
// 换文章也不串。备用文章自带翻译和语法,直接是 done;运行时拉到的
// 新文章没有,现场生成(见 dispatch.js 的 fillNewsZh/fillNewsGrammar)。
// 每句翻译(lineZh)按行存,和韩语句子一一对应,行数对不上就不用;
// 导读(intro)是正文最前面那句可爱的小介绍,备用文章自带,新文章
// 现场生成。lineZhOpen 记着用户点开了哪几句的翻译,重画不丢。
export function newsDetail(article) {
  const id = article.id;
  if (!ui.newsDetail[id]) {
    ui.newsDetail[id] = {
      zh: article.zh || "",
      zhState: article.zh ? "done" : "idle",
      grammar: article.grammar || [],
      grammarState: article.grammar?.length ? "done" : "idle",
      lineZh: [],
      lineZhState: "idle",
      lineZhOpen: {},
      grammarOpen: -1,
      intro: article.intro || "",
      introState: article.intro ? "done" : "idle",
      learn: null,
    };
  }
  return ui.newsDetail[id];
}

// 翻卡片背词的会话:items 是这篇文章的重点词,按顺序翻,每张
// 认识/模糊/不认识 三档打分,打完分进生词本(用词书的 bookId)。
// 不走背词计划,不打卡:热点是每天读一篇、背几个词,不是打卡任务。
export function newsLearn(article) {
  const detail = newsDetail(article);
  if (!detail.learn) {
    const items = (article.words || []).map((word) => ({ ...word }));
    detail.learn = { articleId: article.id, items, i: 0, flipped: false, grades: {}, done: false, total: items.length, round: 1 };
  }
  return detail.learn;
}

// 文章当“材料”用时的样子,和精听、日记的 piece 一个形状,收藏、
// 句子底页、朗读都直接复用:收藏 key 是 news-<文章id>:<行号>。
export function newsPiece(article) {
  if (!article) return null;
  return { id: `news-${article.id}`, title: article.title, lang: "ko", lines: article.lines || [] };
}
