// 今日热点:每天 3 篇 Naver 热点新闻。Vercel Cron 每天早上 7 点
// (Asia/Shanghai)调一次——Vercel 的 Cron 按 UTC 走,7 点 CST 是前一
// 天 23 点 UTC,所以 vercel.json 里写的是 "0 23 * * *"。
// 或拉取失败时返回 content/news-fallback.js 里的备用文章,页面绝不
// 空白。返回的文章只有正文、重点词和等级,翻译/语法/词源在浏览器里
// 现场生成(备用文章自带,已经写进文件里)。
//
// 热点怎么拿:Naver Open API 没有“今日热点”接口,只有关键词搜索。
// 按社会/经济/生活三个版块各搜一次(按时间排),每版取第一篇能抓到
// 正文、长度合适的文章。正文抓不到的文章不丢:用 API 返回的摘要
// 顶着,页面写明“正文没取到,先看摘要”,绝不编造正文。
import { fallbackArticles, FALLBACK_DATE } from "../content/news-fallback.js";
import { extractNaverArticle } from "./article-text.js";
import { words as topik1 } from "../content/wordbooks/topik-1.js";
import { words as topik2 } from "../content/wordbooks/topik-2.js";
import { words as topik3 } from "../content/wordbooks/topik-3.js";
import { estimateNewsLevel, pickNewsWords, splitNewsSentences } from "../js/news.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const NAVER_SEARCH = "https://openapi.naver.com/v1/search/news.json";

// 三个版块各一篇,每天的热点不全挤在一个话题上。
const SECTIONS = ["사회", "경제", "생활"];

let cache = null; // { at, date, payload } 当天只拉一次,内存里缓存。
const CACHE_MS = 60 * 60 * 1000;

function todayKey() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
}

function fallbackPayload() {
  return { date: FALLBACK_DATE, source: "fallback", articles: fallbackArticles };
}

function stripSearchHtml(value) {
  return String(value || "")
    .replace(/<\/?b>/gi, "")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();
}

async function searchNaverNews(query, clientId, clientSecret) {
  const url = `${NAVER_SEARCH}?query=${encodeURIComponent(query)}&display=5&start=1&sort=date`;
  const res = await fetch(url, {
    headers: { "X-Naver-Client-Id": clientId, "X-Naver-Client-Secret": clientSecret },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.items || []).map((item) => ({
    title: stripSearchHtml(item.title),
    link: item.link || item.originallink || "",
    summary: stripSearchHtml(item.description),
  }));
}

async function fetchArticleBody(url) {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15000) });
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
  const clientId = process.env.NAVER_CLIENT_ID || "";
  const clientSecret = process.env.NAVER_CLIENT_SECRET || "";
  if (!clientId || !clientSecret) return null;
  const today = todayKey();
  const articles = [];
  for (const section of SECTIONS) {
    if (articles.length >= 3) break;
    const items = await searchNaverNews(section, clientId, clientSecret);
    for (const item of items) {
      if (articles.length >= 3) break;
      if (!/naver\.com/.test(item.link || "")) continue;
      const body = await fetchArticleBody(item.link);
      const summaryLines = splitNewsSentences(item.summary || "");
      if (body) {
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
          url: item.link,
          level: estimateNewsLevel(words),
          lines: lines.map((line) => ({ text: line, zh: "" })),
          words,
          zh: "",
          grammar: [],
        });
      } else if (summaryLines.length) {
        // 正文抓不到:用 API 的摘要顶着,页面写明,绝不编造正文。
        articles.push({
          id: `news-${today}-${articles.length + 1}`,
          date: today,
          title: item.title,
          url: item.link,
          level: "TOPIK 3",
          lines: summaryLines.map((line) => ({ text: line, zh: "" })),
          words: [],
          zh: "",
          grammar: [],
          bodyMissing: true,
          summary: item.summary,
        });
      }
    }
  }
  if (!articles.length) return null;
  return { date: today, source: "naver", articles };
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
