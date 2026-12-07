// Article text fetch: paste an article link from VOA Learning English,
// BBC Learning English, TED, or Wikipedia, and get its plain text back so
// it can become listening material. No API key, no new dependency.
// Wikipedia uses its official extracts API (clean text, no scraping).
// VOA / BBC / TED fetch the page HTML and extract the article/transcript
// paragraphs. TED blocks datacenter IPs (verified 2026-12-06: the talk page
// 301s then answers 403 from this VM), so TED links usually fail here and
// the endpoint says so honestly instead of returning an empty article.
// BBC and VOA pages fetched fine the same day. Every response is capped so
// one huge article cannot blow up the import flow.

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 6;
const MAX_CHARS = 30000;
const MIN_CHARS = 200;
const buckets = new Map();

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

// host suffix (or exact host) -> source. Wikipedia carries its language in
// the subdomain (en.wikipedia.org / ko.wikipedia.org); only en/ko are kept,
// because the site is English and Korean only.
const ALLOWED_HOSTS = [
  { suffix: ".wikipedia.org", source: "wikipedia" },
  { suffix: "learningenglish.voanews.com", source: "voa" },
  { suffix: ".voanews.com", source: "voa" },
  { suffix: ".bbc.com", source: "bbc" },
  { suffix: ".bbc.co.uk", source: "bbc" },
  { suffix: ".ted.com", source: "ted" },
  { suffix: ".naver.com", source: "naver" },
];

export const config = { api: { bodyParser: { sizeLimit: "32kb" } } };

function allowedOrigins() {
  const origins = new Set([
    "https://seorin331-prog.github.io",
    "https://xiaoyuan-language.vercel.app",
  ]);
  if (process.env.PUBLIC_SITE_ORIGIN) origins.add(process.env.PUBLIC_SITE_ORIGIN.replace(/\/$/, ""));
  if (process.env.VERCEL_URL) origins.add(`https://${process.env.VERCEL_URL}`);
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) origins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  return origins;
}

function json(res, status, payload, origin) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.end(JSON.stringify(payload));
}

// "https://en.wikipedia.org/wiki/Albert_Einstein" ->
// { source: "wikipedia", lang: "en", title: "Albert_Einstein" }
// Anything off the allowlist (or a Wikipedia language other than en/ko)
// returns null.
export function parseArticleUrl(value) {
  let parsed;
  try {
    parsed = new URL(String(value || "").trim());
  } catch { return null; }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  const entry = ALLOWED_HOSTS.find(({ suffix }) => host === suffix || host.endsWith(suffix) || host === suffix.replace(/^\./, ""));
  if (!entry) return null;
  if (entry.source === "wikipedia") {
    const lang = host.split(".")[0];
    if (lang !== "en" && lang !== "ko") return null;
    const match = parsed.pathname.match(/^\/wiki\/([^/#?]+)$/);
    if (!match) return null;
    const title = decodeURIComponent(match[1]).replace(/_/g, " ");
    if (!title || title.startsWith("Special:") || title.startsWith("Category:")) return null;
    return { source: "wikipedia", lang, title, url: parsed.toString() };
  }
  return { source: entry.source, lang: "", title: "", url: parsed.toString() };
}

export function decodeEntities(text) {
  return String(text || "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function stripTags(fragment) {
  return decodeEntities(String(fragment || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

// Wikipedia extracts API response -> the article text, or "" when the page
// does not exist (pages: { "-1": { missing: "" } }).
export function parseWikipediaExtract(data) {
  const pages = data?.query?.pages || {};
  for (const page of Object.values(pages)) {
    if (page?.extract) return page.extract;
  }
  return "";
}

function pageTitle(html) {
  const og = String(html || "").match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i)
    || String(html || "").match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["']/i);
  if (og) return decodeEntities(og[1]).trim();
  const title = String(html || "").match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return title ? decodeEntities(title[1]).replace(/\s+-\s+[^-]*$/, "").trim() : "";
}

// Boilerplate that shows up as short <p> blocks on article pages —
// cookie notices, share prompts, "read more" links. Long article
// paragraphs are never this short, so the length test does most of the work.
const BOILERPLATE = /cookie|subscribe|newsletter|share this|read more|related (stories|articles)|advertisement|©|copyright/i;

function isArticleParagraph(text) {
  if (!text || text.length < 40) return false;
  if (BOILERPLATE.test(text)) return false;
  return true;
}

// Generic article extraction: prefer <main>, then <article>, then the whole
// document; drop scripts/styles, keep <p> text. Works for VOA plain
// articles (verified live: 13 long paragraphs) and as a fallback for BBC/TED.
export function extractParagraphs(html) {
  const clean = String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const main = clean.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)
    || clean.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const scope = main ? main[1] : clean;
  const paragraphs = [];
  for (const match of scope.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const text = stripTags(match[1]);
    if (isArticleParagraph(text)) paragraphs.push(text);
  }
  return paragraphs;
}

// BBC Learning English episode pages (6 Minute English, News Review) put
// the transcript after a "Transcript" heading, as plain <p> blocks.
// Verified live 2026-12-06 on two episodes.
export function extractBbcTranscript(html) {
  const clean = String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const at = clean.search(/>Transcript<\//i);
  if (at < 0) return [];
  const tail = clean.slice(at);
  const paragraphs = [];
  for (const match of tail.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    // A new section heading ends the transcript block.
    if (/<h[23]\b/i.test(tail.slice(0, match.index))) break;
    const text = stripTags(match[1]);
    if (text.length >= 20) paragraphs.push(text);
    if (paragraphs.length >= 200) break;
  }
  return paragraphs;
}

// TED talk pages carry the transcript in their embedded page data
// (__NEXT_DATA__), as paragraph/cue objects with a "text" field. Best
// effort only: TED blocks datacenter IPs, so the HTML usually never arrives
// (the handler reports that as fetch_failed instead).
export function extractTedTranscript(html) {
  const script = String(html || "").match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (!script) return [];
  let data = null;
  try { data = JSON.parse(script[1]); } catch { return []; }
  const texts = [];
  const walk = (value) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) { for (const item of value) walk(item); return; }
    if (typeof value.text === "string" && value.text.trim().length >= 20) texts.push(value.text.trim());
    for (const item of Object.values(value)) walk(item);
  };
  walk(data);
  // Only keep text that looks like transcript lines (sentences), not UI copy.
  return texts.filter((text) => /[.!?。]$/.test(text));
}

// Naver 新闻正文:在 <article id="dic_area"> 里,原文按 <br> 分段(不是
// <p>),开头有摘要 div 和标题 div,中间夹着图片 div 和加粗导语,先把
// 它们去掉。标题取 <title>(og:title 会被截断),日期取 “YYYY.MM.DD.
// 오전/오후” 的 입력 时间。2026-12-07 在 3 篇真文章上验证过。
export function extractNaverArticle(html) {
  const match = String(html || "").match(/<article[^>]*id=["']dic_area["'][^>]*>([\s\S]*?)<\/article>/i);
  if (!match) return null;
  let scope = match[1];
  scope = scope.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
  scope = scope.replace(/<div[^>]*class=["'][^"']*(navernews_end_summary|end_photo_org|nbd_im_w)[^"']*["'][\s\S]*?<\/div>/gi, "");
  scope = scope.replace(/<div[^>]*class=["']navernews_end_title["'][^>]*>[\s\S]*?<\/div>/gi, "");
  scope = scope.replace(/<strong[^>]*>[\s\S]*?<\/strong>/gi, "");
  scope = scope.replace(/<br\s*\/?>/gi, "\n");
  scope = scope.replace(/<[^>]+>/g, " ");
  scope = decodeEntities(scope);
  const paras = scope.split(/\n+/).map((s) => s.replace(/\s+/g, " ").trim())
    .map((t) => t.replace(/^(클립아트코리아|연합뉴스|뉴시스|뉴스1|사진\s*=\s*[^\s]*)\s*/, ""))
    .filter((t) => t.length >= 30 && !/^(사진|▲|\/사진)/.test(t) && !/무단전재|ⓒ|기자 =|@|광고|구독|좋아요|댓글/i.test(t));
  const titleMatch = String(html || "").match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+-\s+[^-]*$/, "").trim() : "";
  const dateMatch = String(html || "").match(/(\d{4})\.(\d{2})\.(\d{2})\.\s*(오전|오후)/);
  const date = dateMatch ? `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}` : "";
  return { title, date, paras };
}

export function cleanArticleText(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  return clean.length > MAX_CHARS ? clean.slice(0, MAX_CHARS) : clean;
}

async function fetchText(url, timeoutMs = 12000) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", Accept: "text/html,application/json,*/*" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return null;
  return res.text();
}

// Wikimedia asks for a descriptive User-Agent; a bare browser UA gets
// throttled (429) after a few rapid requests. Retry once after a short
// pause when the API rate-limits us.
const WIKI_UA = "XiaoyuanLanguage/1.0 (https://xiaoyuan-language.vercel.app; language-learning app)";

async function fetchWikipedia(parsed) {
  const api = `https://${parsed.lang}.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&format=json&exsectionformat=plain&titles=${encodeURIComponent(parsed.title)}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(api, {
        headers: { "User-Agent": WIKI_UA, Accept: "application/json" },
        signal: AbortSignal.timeout(12000),
      });
      if (res.status === 429 && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }
      if (!res.ok) return null;
      const data = await res.json();
      const text = parseWikipediaExtract(data);
      if (!text) return null;
      return { title: parsed.title, text };
    } catch { return null; }
  }
  return null;
}

async function fetchHtmlArticle(parsed) {
  const html = await fetchText(parsed.url);
  if (!html) return null;
  let paragraphs = [];
  if (parsed.source === "naver") {
    const naver = extractNaverArticle(html);
    if (naver) {
      paragraphs = naver.paras;
      if (paragraphs.length) return { title: naver.title || pageTitle(html), text: paragraphs.join("\n\n"), date: naver.date };
    }
    return null;
  } else if (parsed.source === "bbc") {
    paragraphs = extractBbcTranscript(html);
    if (!paragraphs.length) paragraphs = extractParagraphs(html);
  } else if (parsed.source === "ted") {
    paragraphs = extractTedTranscript(html);
    if (!paragraphs.length) paragraphs = extractParagraphs(html);
    // The /transcript page sometimes serves what the talk page withholds.
    if (paragraphs.length < 3 && !parsed.url.endsWith("/transcript")) {
      const extra = await fetchText(`${parsed.url.replace(/\/$/, "")}/transcript`);
      if (extra) {
        const more = extractTedTranscript(extra);
        if (more.length > paragraphs.length) paragraphs = more;
        if (!paragraphs.length) paragraphs = extractParagraphs(extra);
      }
    }
  } else {
    paragraphs = extractParagraphs(html);
  }
  if (!paragraphs.length) return null;
  return { title: pageTitle(html), text: paragraphs.join("\n\n") };
}

export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  const allowed = allowedOrigins();
  if (origin && !allowed.has(origin)) return json(res, 403, { code: "forbidden", error: "This website origin is not allowed." });
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "86400");
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== "GET") return json(res, 405, { code: "method", error: "Method not allowed." }, origin);

  const ip = (req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  const now = Date.now();
  const bucket = buckets.get(ip) || { start: now, count: 0 };
  if (now - bucket.start >= WINDOW_MS) { bucket.start = now; bucket.count = 0; }
  bucket.count += 1;
  buckets.set(ip, bucket);
  if (bucket.count > MAX_REQUESTS) return json(res, 429, { code: "rate_limited", error: "请求太频繁，请一分钟后再试。" }, origin);
  if (buckets.size > 5000) for (const [key, value] of buckets) if (now - value.start >= WINDOW_MS) buckets.delete(key);

  const parsed = parseArticleUrl(req.query?.url || "");
  if (!parsed) {
    return json(res, 400, {
      code: "invalid_url",
      error: "这个链接抓不到正文。现在支持 VOA Learning English、BBC Learning English、TED、维基百科（英文、韩文）和 Naver 新闻的文章链接。",
    }, origin);
  }
  const names = { voa: "VOA Learning English", bbc: "BBC Learning English", ted: "TED", wikipedia: "维基百科", naver: "Naver" };
  const noText = {
    code: "no_text",
    error: parsed.source === "ted"
      ? "TED 拒绝了这次抓取，没有拿到正文。可以直接打开原文看，或者找同名 YouTube 视频抓字幕。"
      : "这篇文章没有抓到正文。可以直接打开原文看，或者把文字粘贴到导入页。",
  };

  try {
    const fetched = parsed.source === "wikipedia"
      ? await fetchWikipedia(parsed)
      : await fetchHtmlArticle(parsed);
    if (!fetched) return json(res, 404, noText, origin);
    const text = cleanArticleText(fetched.text);
    if (text.length < MIN_CHARS) return json(res, 404, noText, origin);
    return json(res, 200, {
      provider: names[parsed.source],
      source: parsed.source,
      title: fetched.title || parsed.title || names[parsed.source],
      lang: parsed.source === "wikipedia" ? parsed.lang : (parsed.source === "naver" ? "ko" : (parsed.source === "voa" || parsed.source === "bbc" || parsed.source === "ted" ? "en" : "")),
      url: parsed.url,
      text,
      ...(fetched.date ? { date: fetched.date } : {}),
    }, origin);
  } catch {
    return json(res, 502, { code: "fetch_failed", error: "抓正文时出了问题，请稍后再试。" }, origin);
  }
}
