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

function fallbackPayload(reason) {
  return { date: FALLBACK_DATE, source: "fallback", reason: reason || "unknown", articles: fallbackArticles };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 抓取带重试:2026-12-17 线上曾静默退回备用文章,单次抓取失败
// (热榜或正文)就会整天 fallback。热榜试 3 次、正文试 2 次,每次
// 失败都记日志,别再悄悄退回。
async function fetchWithRetry(url, { attempts, label }) {
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "text/html,*/*" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) return res;
      lastError = new Error(`HTTP ${res.status}`);
      console.error(`[news] ${label} attempt ${attempt}/${attempts} failed: HTTP ${res.status} ${url}`);
    } catch (error) {
      lastError = error;
      console.error(`[news] ${label} attempt ${attempt}/${attempts} failed: ${error?.name || error} ${url}`);
    }
    if (attempt < attempts) await sleep(300 * attempt * attempt);
  }
  throw lastError || new Error(`${label} fetch failed`);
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
  const res = await fetchWithRetry(RANKING_URL, { attempts: 3, label: "ranking" });
  const buffer = await res.arrayBuffer();
  return parseRanking(decodeRankingHtml(buffer, res.headers.get("content-type")));
}

async function fetchArticleBody(url) {
  try {
    const res = await fetchWithRetry(url, { attempts: 2, label: "article" });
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
  const stats = { rankingItems: 0, candidates: 0, tried: 0, rejected: {} };
  const reject = (why) => { stats.rejected[why] = (stats.rejected[why] || 0) + 1; };
  let items;
  try {
    items = await fetchRanking();
  } catch (error) {
    console.error(`[news] ranking fetch failed after retries: ${error?.message || error}`);
    return { payload: null, reason: "ranking-fetch-failed", stats };
  }
  stats.rankingItems = items.length;
  if (!items.length) {
    console.error("[news] ranking page parsed to 0 items");
    return { payload: null, reason: "ranking-empty", stats };
  }
  const candidates = pickCandidates(items, MAX_CANDIDATES);
  stats.candidates = candidates.length;

  const tryCandidate = async (item) => {
    stats.tried += 1;
    const body = await fetchArticleBody(item.url);
    if (!body) { reject("body-fetch-or-extract-failed"); return null; }
    const text = body.paras.join("\n");
    if (text.length < 800 || text.length > 4000) { reject("length-gate"); return null; }
    const lines = splitNewsSentences(text);
    if (lines.length < 8) { reject("lines-gate"); return null; }
    const words = pickWordsFor(text);
    if (words.length < 8) { reject("words-gate"); return null; }
    return {
      date: body.date || today,
      title: body.title || item.title,
      url: item.url,
      level: estimateNewsLevel(words),
      lines: lines.map((line) => ({ text: line, zh: "" })),
      words,
      zh: "",
      grammar: [],
    };
  };

  // 并行抓正文(每批 5 篇):以前逐篇串行,慢的时候会撞总时限,
  // 一篇都凑不齐就整天 fallback。按候选顺序取前 4 篇合格的。
  const articles = [];
  const BATCH = 5;
  for (let i = 0; i < candidates.length && articles.length < MAX_ARTICLES; i += BATCH) {
    if (Date.now() > deadline) { reject("deadline"); break; }
    const batch = candidates.slice(i, i + BATCH);
    const results = await Promise.all(batch.map(tryCandidate));
    for (const article of results) {
      if (article && articles.length < MAX_ARTICLES) {
        articles.push({ id: `news-${today}-${articles.length + 1}`, ...article });
      }
    }
  }
  if (!articles.length) {
    console.error(`[news] no usable articles: ${JSON.stringify(stats)}`);
    return { payload: null, reason: "no-usable-articles", stats };
  }
  if (articles.length < MAX_ARTICLES) {
    console.error(`[news] only ${articles.length}/${MAX_ARTICLES} articles: ${JSON.stringify(stats)}`);
  } else {
    console.log(`[news] built ${articles.length} articles: ${JSON.stringify(stats)}`);
  }
  return { payload: { date: today, source: "naver-ranking", articles }, reason: null, stats };
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (req.method !== "GET") {
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: "Method not allowed." }));
  }
  const today = todayKey();
  if (cache && cache.date === today && Date.now() - cache.at < CACHE_MS) {
    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=3600");
    return res.end(JSON.stringify(cache.payload));
  }
  try {
    let { payload, reason } = await buildArticles();
    if (!payload) {
      // 整轮失败再试一轮,别让一次抖动毁掉一整天。
      await sleep(1000);
      ({ payload, reason } = await buildArticles());
    }
    if (payload) {
      cache = { at: Date.now(), date: today, payload };
      res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=3600");
      return res.end(JSON.stringify(payload));
    }
    // 备用文章绝不缓存(内存和 CDN 都不):以前 fallback 被
    // s-maxage=3600 + stale-while-revalidate=86400 缓存住,一次
    // 抓取失败能让旧文章挂一整天。no-store 后下一次请求会重试。
    console.error(`[news] serving fallback, reason=${reason}`);
    res.setHeader("Cache-Control", "no-store");
    return res.end(JSON.stringify(fallbackPayload(reason)));
  } catch (error) {
    console.error(`[news] handler error: ${error?.stack || error}`);
    res.setHeader("Cache-Control", "no-store");
    return res.end(JSON.stringify(fallbackPayload("handler-error")));
  }
}
