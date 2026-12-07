// 今日热点:每天 4 篇 Naver 热点新闻。Vercel Cron 每天早上 7 点
// (Asia/Shanghai)调一次——Vercel 的 Cron 按 UTC 走,7 点 CST 是前一
// 天 23 点 UTC,所以 vercel.json 里写的是 "0 23 * * *"。
// 热点来源是 Naver 新闻热榜公开页
// (https://news.naver.com/main/ranking/popularDay.naver),不用
// API key、不用登录:它是公开的“最多人阅读”榜,按媒体分组,每家
// 取头条。热榜抓不到或没有合用的文章时,返回
// content/news-fallback.js 里的备用文章,页面绝不空白。返回的
// 文章只有正文、重点词和等级,翻译/语法/词源在浏览器里现场生成
// (备用文章自带,已经写进文件里)。
//
// 注意:热榜页是 EUC-KR 编码(Content-Type: text/html;charset=
// EUC-KR),不能直接 res.text()(会是乱码),要用 TextDecoder("euc-kr")
// 解码。文章正文用 api/article-text.js 的 extractNaverArticle 抓
// (<article id="dic_area">)。热榜本身不给摘要,所以正文抓不到的
// 候选直接跳过、换下一篇,绝不编造正文。
import { fallbackArticles, FALLBACK_DATE } from "../content/news-fallback.js";
import { extractNaverArticle } from "./article-text.js";
import { words as topik1 } from "../content/wordbooks/topik-1.js";
import { words as topik2 } from "../content/wordbooks/topik-2.js";
import { words as topik3 } from "../content/wordbooks/topik-3.js";
import { estimateNewsLevel, pickNewsWords, splitNewsSentences } from "../js/news.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const RANKING_URL = "https://news.naver.com/main/ranking/popularDay.naver";

// 一天 4 篇;每篇最多试这么多个候选(热榜有几百篇,前面几个通常
// 就够),再加一个总时限,别让函数跑满 60 秒。
const MAX_ARTICLES = 4;
const MAX_CANDIDATES = 15;
const FETCH_TIMEOUT_MS = 10000;
const BUILD_DEADLINE_MS = 45000;

let cache = null; // { at, date, payload } 当天只拉一次,内存里缓存。
const CACHE_MS = 60 * 60 * 1000;

// 测试用:清掉当天缓存,让同一天里能再跑一次拉取。
export function _resetNewsCache() {
  cache = null;
}

function todayKey() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
}

function fallbackPayload() {
  return { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
}

// 热榜页按 Content-Type 的 charset 解码:现在是 EUC-KR,以后万一
// Naver 改成 UTF-8 也能跟着走。
export function decodeRankingHtml(buffer, contentType) {
  const charset = /charset=([\w-]+)/i.exec(String(contentType || ""))?.[1]?.toLowerCase() || "";
  const label = charset === "euc-kr" ? "euc-kr" : "utf-8";
  return new TextDecoder(label).decode(buffer);
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
}

// 热榜页里的文章链接长这样:
// <a href="https://n.news.naver.com/article/025/0003570587?ntype=RANKING"
//    class="list_title ...">标题</a>
// 一个媒体一张卡,每卡 5 篇。返回 { press, id, url, title },按页
// 面顺序(每家媒体的头条在前)。
export function parseRanking(html) {
  const items = [];
  const seen = new Set();
  for (const match of String(html || "").matchAll(/<a href="(https:\/\/n\.news\.naver\.com\/article\/(\d+)\/(\d+))[^"]*" class="list_title[^"]*"[^>]*>([^<]+)<\/a>/g)) {
    const url = match[1];
    const id = `${match[2]}/${match[3]}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const title = decodeEntities(match[4]);
    if (!title) continue;
    items.push({ press: match[2], id, url, title });
  }
  return items;
}

// 标题归一化:同一条新闻在不同媒体标题几乎一样,去重用。去掉
// [단독] 这类前缀、引号和空白标点,再比。
export function normalizeTitle(title) {
  return String(title || "")
    .replace(/^\[[^\]]*\]\s*/, "")
    .replace(/["'“”‘’「」『』《》〈〉\[\]()（）]/g, "")
    .replace(/[\s.,!?…~·\-–—:;\/\\|]/g, "")
    .toLowerCase();
}

function isSameStory(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 8 && b.length >= 8 && (a.includes(b) || b.includes(a))) return true;
  return false;
}

// 挑候选:先按媒体轮一圈(每家最多一篇,话题自然散开),不够 4 篇
// 再放开媒体限制补。同一条新闻(标题归一化后相同或互含)只留一篇。
export function pickCandidates(items, max = MAX_ARTICLES) {
  const picked = [];
  const pickedTitles = [];
  const usedPress = new Set();
  const take = (allowRepeatPress) => {
    for (const item of items) {
      if (picked.length >= max) return;
      if (picked.some((entry) => entry.id === item.id)) continue;
      if (!allowRepeatPress && usedPress.has(item.press)) continue;
      const norm = normalizeTitle(item.title);
      if (!norm) continue;
      if (pickedTitles.some((other) => isSameStory(norm, other))) continue;
      picked.push(item);
      pickedTitles.push(norm);
      usedPress.add(item.press);
    }
  };
  take(false);
  if (picked.length < max) take(true);
  return picked;
}

async function fetchRanking() {
  const res = await fetch(RANKING_URL, {
    headers: { "User-Agent": UA, Accept: "text/html,*/*" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const buffer = await res.arrayBuffer();
  return parseRanking(decodeRankingHtml(buffer, res.headers.get("content-type")));
}

async function fetchArticleBody(url) {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    const naver = extractNaverArticle(await res.text());
    if (!naver || !naver.paras.length) return null;
    return naver;
  } catch {
    return null;
  }
}

const WORD_BOOKS = [
  { id: "topik-3", words: topik3 },
  { id: "topik-2", words: topik2 },
  { id: "topik-1", words: topik1 },
];

function pickWordsFor(text) {
  const candidates = [];
  for (const book of WORD_BOOKS) for (const entry of book.words) candidates.push({ ...entry, bookId: book.id });
  return pickNewsWords(text, candidates, 12).map((entry) => ({
    word: entry.word,
    zh: entry.zh,
    example: entry.example || "",
    exampleZh: entry.exampleZh || "",
    bookId: entry.bookId,
    ety: null,
  }));
}

async function buildArticles() {
  const today = todayKey();
  const deadline = Date.now() + BUILD_DEADLINE_MS;
  let items;
  try {
    items = await fetchRanking();
  } catch {
    return null;
  }
  if (!items.length) return null;
  const candidates = pickCandidates(items, MAX_CANDIDATES);
  const articles = [];
  for (const item of candidates.slice(0, MAX_CANDIDATES)) {
    if (articles.length >= MAX_ARTICLES) break;
    if (Date.now() > deadline) break;
    const body = await fetchArticleBody(item.url);
    if (!body) continue;
    const text = body.paras.join("\n");
    if (text.length < 800 || text.length > 4000) continue;
    const lines = splitNewsSentences(text);
    if (lines.length < 8) continue;
    const words = pickWordsFor(text);
    if (words.length < 8) continue;
    articles.push({
      id: `news-${today}-${articles.length + 1}`,
      date: body.date || today,
      title: body.title || item.title,
      url: item.url,
      level: estimateNewsLevel(words),
      lines: lines.map((line) => ({ text: line, zh: "" })),
      words,
      zh: "",
      grammar: [],
    });
  }
  if (!articles.length) return null;
  return { date: today, source: "naver-ranking", articles };
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
  if (req.method !== "GET") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: "Method not allowed." }));
  }
  const today = todayKey();
  if (cache && cache.date === today && Date.now() - cache.at < CACHE_MS) {
    return res.end(JSON.stringify(cache.payload));
  }
  try {
    const payload = (await buildArticles()) || fallbackPayload();
    cache = { at: Date.now(), date: today, payload };
    return res.end(JSON.stringify(payload));
  } catch {
    cache = { at: Date.now(), date: today, payload: fallbackPayload() };
    return res.end(JSON.stringify(cache.payload));
  }
}
