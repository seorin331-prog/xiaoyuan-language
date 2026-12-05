// YouTube caption fetch: paste a YouTube link, get its English or Korean
// subtitles as listenable sentences. No API key, no new dependency.
// YouTube only serves *existing* caption tracks — a video with no EN/KO
// subtitles cannot be transcribed this way, and YouTube sometimes refuses
// datacenter IPs outright. Both cases are reported honestly as no_captions.
// Fallback order: timedtext list/direct first, then the Innertube player API
// (ANDROID client), which exposes the same caption tracks through a
// different endpoint when timedtext is blocked for an IP, then public
// Invidious instances — third-party YouTube front-ends running on
// non-datacenter servers, which fetch the same caption tracks from their
// own IPs. Invidious is free, needs no key and no signup; instances come
// and go, so the live instance list is fetched per request with one
// verified instance as a hardcoded fallback.

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 6;
const MAX_LINES = 200;
const buckets = new Map();

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const TIMEDTEXT_HOSTS = ["https://video.google.com/timedtext", "https://www.youtube.com/api/timedtext"];
const INNERTUBE_URL = "https://www.youtube.com/youtubei/v1/player?key=AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8";
const INNERTUBE_UA = "com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip";
const INVIDIOUS_LIST_URL = "https://api.invidious.io/instances.json";
// Verified live 2026-12-06: serves /api/v1/captions for a real video
// (dQw4w9WgXcQ, English auto-generated) from this VM. Other well-known
// instances checked the same day were unusable server-side (yewtu.be and
// inv.nadeko.net answer with browser-verification pages).
const INVIDIOUS_FALLBACK_INSTANCES = ["https://yt.chocolatemoo53.com"];
const INVIDIOUS_STEP_TIMEOUT_MS = 4000;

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

export function parseYouTubeId(value) {
  const text = String(value || "").trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(text)) return text;
  const match = text.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?[^#\s]*v=|shorts\/|embed\/|live\/|v\/))([A-Za-z0-9_-]{11})/i);
  return match ? match[1] : "";
}

function decodeEntities(text) {
  return String(text || "")
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

// <transcript_list><track id="0" name="" lang_code="en" kind=""/> — kind="asr" means auto-generated.
export function parseTrackList(xml) {
  const tracks = [];
  for (const match of String(xml || "").matchAll(/<track\b([^>]*)\/?>/g)) {
    const attrs = Object.fromEntries([...match[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));
    if (!attrs.lang_code) continue;
    tracks.push({ lang_code: attrs.lang_code, kind: attrs.kind || "", name: attrs.name || "" });
  }
  return tracks;
}

export function pickTrack(tracks, lang) {
  const same = (track) => track.lang_code === lang || track.lang_code.split("-")[0] === lang;
  const candidates = (tracks || []).filter(same);
  if (!candidates.length) return null;
  const manual = candidates.find((track) => track.kind !== "asr");
  return manual || candidates[0];
}

// Innertube player response:
// captions.playerCaptionsTracklistRenderer.captionTracks[] =
// { baseUrl, languageCode: "en", kind: "asr" (auto-generated only), name: { simpleText: "English" } }
export function parseInnertubeCaptionTracks(player) {
  const raw = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
  return raw
    .filter((track) => track && track.languageCode && track.baseUrl)
    .map((track) => ({
      lang_code: track.languageCode,
      kind: track.kind || "",
      name: track.name?.simpleText || "",
      baseUrl: track.baseUrl,
    }));
}

// json3 transcript: { events: [{ tStartMs: 500, segs: [{ utf8: "Hello" }] }] }
export function parseJson3Transcript(data) {
  const cues = [];
  for (const event of data?.events || []) {
    const text = decodeEntities((event.segs || []).map((seg) => seg.utf8 || "").join(""));
    if (!text || /^\[.*\]$/.test(text)) continue; // [Music] / [Applause] noise
    cues.push({ start: (Number(event.tStartMs) || 0) / 1000, text });
  }
  return cues;
}

// Invidious captions list:
// { captions: [{ label: "English (auto-generated)", languageCode: "en",
//                 url: "/api/v1/captions/<id>?label=English+%28auto-generated%29" }] }
export function parseInvidiousCaptions(data) {
  const raw = data?.captions || [];
  return raw
    .filter((caption) => caption && caption.languageCode && caption.url)
    .map((caption) => ({
      lang_code: caption.languageCode,
      kind: /auto-generated/i.test(caption.label || "") ? "asr" : "",
      name: caption.label || "",
      url: caption.url,
    }));
}

function parseVttTimestamp(text) {
  const match = String(text || "").match(/^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{3})$/);
  if (!match) return null;
  const [, hours, minutes, seconds, millis] = match;
  return (Number(hours || 0) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(millis) / 1000);
}

// WebVTT from Invidious: cue blocks separated by blank lines, timestamps
// like "00:00:18.800 --> 00:00:21.790", inline word timings
// "<00:00:19.039>" and "<c>...</c>" markup inside the text. Auto captions
// are written for a rolling on-screen display, so each cue repeats the
// tail of the previous one — a cue that is a strict prefix of the next cue
// is dropped, keeping only the fullest version.
export function parseVttTranscript(vtt) {
  const cues = [];
  for (const block of String(vtt || "").split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const timeIndex = lines.findIndex((line) => /-->\s*/.test(line));
    if (timeIndex < 0) continue;
    const start = parseVttTimestamp(lines[timeIndex].split(/\s*-->\s*/)[0]);
    if (start === null) continue;
    const text = decodeEntities(
      lines.slice(timeIndex + 1).join(" ")
        .replace(/<\d{1,2}:\d{2}:\d{2}[.,]\d{3}>/g, "")
        .replace(/<\/?c[^>]*>/g, "")
    );
    if (!text || /^\[.*\]$/.test(text)) continue; // [Music] / [Applause] noise
    cues.push({ start, text });
  }
  // Drop rolling duplicates: a cue that is a prefix of the next cue.
  return cues.filter((cue, index) => {
    const next = cues[index + 1];
    return !(next && next.text.startsWith(cue.text));
  });
}

// <transcript><text start="0.5" dur="2.1">Hello</text>...</transcript>
export function parseTranscriptXml(xml) {
  const cues = [];
  for (const match of String(xml || "").matchAll(/<text\b[^>]*start="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g)) {
    const text = decodeEntities(match[2]);
    if (!text || /^\[.*\]$/.test(text)) continue; // [Music] / [Applause] noise
    cues.push({ start: Number(match[1]) || 0, text });
  }
  return cues;
}

export function mergeSentences(cues, maxLines = MAX_LINES) {
  const lines = [];
  let current = null;
  for (const cue of cues || []) {
    if (!current) { current = { start: cue.start, text: cue.text }; continue; }
    const gap = cue.start - (current.end ?? current.start);
    const endsSentence = /[.!?…。！？]["”')\]]?\s*$/.test(current.text);
    if (endsSentence || gap > 2.5) {
      lines.push({ text: current.text, start: Number(current.start.toFixed(1)) });
      if (lines.length >= maxLines) return lines;
      current = { start: cue.start, text: cue.text };
    } else {
      current.text = `${current.text} ${cue.text}`.trim();
    }
    current.end = cue.start;
  }
  if (current && lines.length < maxLines) lines.push({ text: current.text, start: Number(current.start.toFixed(1)) });
  return lines;
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) return null;
  return res.text();
}

async function fetchTrackXml(videoId, track) {
  const params = new URLSearchParams({ lang: track.lang_code, v: videoId });
  if (track.kind === "asr") params.set("kind", "asr");
  if (track.name) params.set("name", track.name);
  for (const host of TIMEDTEXT_HOSTS) {
    try {
      const xml = await fetchText(`${host}?${params.toString()}`);
      const cues = parseTranscriptXml(xml || "");
      if (cues.length) return { cues, track };
    } catch { /* try the next host */ }
  }
  return null;
}

async function fetchTrackDirect(videoId, lang, asr) {
  const params = new URLSearchParams({ lang, v: videoId });
  if (asr) params.set("kind", "asr");
  for (const host of TIMEDTEXT_HOSTS) {
    try {
      const xml = await fetchText(`${host}?${params.toString()}`);
      const cues = parseTranscriptXml(xml || "");
      if (cues.length) return { cues, track: { lang_code: lang, kind: asr ? "asr" : "", name: "" } };
    } catch { /* try the next host */ }
  }
  return null;
}

async function fetchInnertubePlayer(videoId) {
  const res = await fetch(INNERTUBE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": INNERTUBE_UA },
    body: JSON.stringify({
      context: { client: { clientName: "ANDROID", clientVersion: "19.09.37" } },
      videoId,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return null;
  const player = await res.json();
  if (player?.playabilityStatus?.status === "UNPLAYABLE") return null;
  return player;
}

// Innertube fallback: same tracks as timedtext, reached through the
// player API. Fetches the track as json3 first, then as plain XML.
async function fetchInnertubeCaptions(videoId, lang) {
  let player;
  try {
    player = await fetchInnertubePlayer(videoId);
  } catch { return null; }
  if (!player) return null;
  const track = pickTrack(parseInnertubeCaptionTracks(player), lang);
  if (!track) return null;
  const separator = track.baseUrl.includes("?") ? "&" : "?";
  try {
    const json3 = await fetchText(`${track.baseUrl}${separator}fmt=json3`);
    let cues = [];
    try { cues = parseJson3Transcript(JSON.parse(json3 || "{}")); } catch { cues = []; }
    if (cues.length) return { cues, track };
  } catch { /* fall through to the XML form */ }
  try {
    const xml = await fetchText(track.baseUrl);
    const cues = parseTranscriptXml(xml || "");
    if (cues.length) return { cues, track };
  } catch { /* no captions from this path */ }
  return null;
}

async function fetchJson(url, timeoutMs) {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return res.json();
  } catch { return null; }
}

// Live list of public Invidious instances (api.invidious.io), API-enabled
// and up, best uptime first, at most 3. Falls back to the verified
// hardcoded instance when the list cannot be fetched.
async function getInvidiousInstances() {
  try {
    const data = await fetchJson(INVIDIOUS_LIST_URL, INVIDIOUS_STEP_TIMEOUT_MS);
    if (Array.isArray(data)) {
      const live = data
        .filter(([, info]) => info?.api && info?.type === "https" && !(info?.monitor?.down))
        .map(([, info]) => ({ uri: info.uri, uptime: info?.monitor?.uptime || 0 }))
        .sort((a, b) => b.uptime - a.uptime)
        .map((entry) => entry.uri)
        .filter(Boolean)
        .slice(0, 3);
      if (live.length) return live;
    }
  } catch { /* use the hardcoded fallback below */ }
  return INVIDIOUS_FALLBACK_INSTANCES;
}

// Invidious fallback: ask a public instance for the caption list, pick the
// EN/KO track (manual first, then auto-generated), fetch its WebVTT.
// The whole fallback gives up after ~10s so the endpoint stays responsive.
async function fetchInvidiousCaptions(videoId, lang) {
  const deadline = Date.now() + 10000;
  const instances = await getInvidiousInstances();
  for (const base of instances) {
    if (Date.now() >= deadline) return null;
    const remaining = deadline - Date.now();
    const list = await fetchJson(
      `${base.replace(/\/$/, "")}/api/v1/captions/${videoId}`,
      Math.min(INVIDIOUS_STEP_TIMEOUT_MS, remaining),
    );
    if (!list) continue;
    const track = pickTrack(parseInvidiousCaptions(list), lang);
    if (!track) return null; // instance answered: this video has no EN/KO track
    const vttUrl = track.url.startsWith("http") ? track.url : `${base.replace(/\/$/, "")}${track.url}`;
    try {
      const res = await fetch(vttUrl, {
        headers: { "User-Agent": UA, Accept: "text/vtt,*/*" },
        signal: AbortSignal.timeout(Math.min(INVIDIOUS_STEP_TIMEOUT_MS, deadline - Date.now())),
      });
      if (!res.ok) continue;
      const cues = parseVttTranscript(await res.text());
      if (cues.length) return { cues, track };
    } catch { /* try the next instance */ }
  }
  return null;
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

  const query = req.query || {};
  const videoId = parseYouTubeId(query.id || query.v || query.url || "");
  if (!videoId) return json(res, 400, { code: "invalid_id", error: "这不是一个能识别的 YouTube 链接。" }, origin);
  const lang = query.lang === "ko" ? "ko" : "en";
  const langName = lang === "ko" ? "韩语" : "英语";
  const noCaptions = { code: "no_captions", error: `这个视频没有${langName}字幕，或者 YouTube 拒绝了这次抓取，抓不到内容。可以上传音频转写，或粘贴字幕文本。` };

  try {
    // 1) Ask YouTube which caption tracks exist for this video.
    let listXml = null;
    let listFailed = false;
    for (const host of TIMEDTEXT_HOSTS) {
      try {
        listXml = await fetchText(`${host}?type=list&v=${videoId}`);
        break;
      } catch { listFailed = true; }
    }
    if (listXml === null && listFailed) return json(res, 502, { code: "blocked", error: "YouTube 暂时拒绝了请求，请稍后再试。" }, origin);
    const track = pickTrack(parseTrackList(listXml || ""), lang);
    let fetched = track ? await fetchTrackXml(videoId, track) : null;

    // 2) The list endpoint sometimes comes back empty even when a track
    // exists — try the track directly, manual first, then auto-generated.
    if (!fetched) fetched = await fetchTrackDirect(videoId, lang, false);
    if (!fetched) fetched = await fetchTrackDirect(videoId, lang, true);

    // 3) timedtext is blocked from some datacenter IPs entirely — try the
    // Innertube player API, which serves the same caption tracks.
    if (!fetched) fetched = await fetchInnertubeCaptions(videoId, lang);

    // 4) Both YouTube endpoints are blocked from this server's IP — try a
    // public Invidious instance, which fetches the same tracks from its own IP.
    if (!fetched) fetched = await fetchInvidiousCaptions(videoId, lang);
    if (!fetched) return json(res, 404, noCaptions, origin);

    const lines = mergeSentences(fetched.cues);
    if (!lines.length) return json(res, 404, noCaptions, origin);
    return json(res, 200, {
      provider: "YouTube",
      videoId,
      lang,
      track: { kind: fetched.track.kind === "asr" ? "auto" : "manual", lang_code: fetched.track.lang_code },
      lines,
    }, origin);
  } catch {
    return json(res, 502, { code: "blocked", error: "抓字幕时出了问题，请稍后再试。" }, origin);
  }
}
