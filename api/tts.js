import { assessTtsQuota, charLimit as readLimit, isQuotaError, pickAllowedSpeaker, publicError } from "./tts-quota.js";

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 8;
const MAX_TEXT = 2_500;
const buckets = new Map();
const globalState = globalThis.__xyTtsQuota || (globalThis.__xyTtsQuota = {
  used: Math.max(0, Number(process.env.ARK_TTS_CHARS_USED || 0) || 0),
  exhausted: process.env.ARK_TTS_DISABLED === "1",
});

const SPEAKERS = {
  ko: process.env.ARK_TTS_SPEAKER_KO || "ko_female_bv546_uranus_bigtts",
  en: process.env.ARK_TTS_SPEAKER_EN || "en_female_dacey_uranus_bigtts",
  zh: process.env.ARK_TTS_SPEAKER_ZH || "zh_female_vv_uranus_bigtts",
};

export const config = { api: { bodyParser: { sizeLimit: "32kb" } } };

function charCount(text) {
  return [...text].length;
}

function quotaPayload() {
  return { error: "quota_exhausted", message: "免费朗读额度已用完，已停止使用。" };
}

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

function pickSpeaker(lang, requested) {
  return pickAllowedSpeaker(lang, requested, SPEAKERS);
}

function extractError(row) {
  const code = row?.code || row?.header?.code;
  const message = row?.message || row?.header?.message || "";
  return { code, message };
}

async function synthesize(text, speaker, key) {
  const url = process.env.ARK_TTS_URL || (/^ark-/i.test(key)
    ? "https://openspeech.bytedance.com/api/v3/plan/tts/unidirectional"
    : "https://openspeech.bytedance.com/api/v3/tts/unidirectional");
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": key,
      "X-Api-Resource-Id": process.env.ARK_TTS_RESOURCE || "seed-tts-2.0",
      "X-Api-Request-Id": crypto.randomUUID(),
      "X-Api-Connect-Id": crypto.randomUUID(),
      "X-Control-Require-Usage-Tokens-Return": "*",
    },
    body: JSON.stringify({
      user: { uid: "xiaoyuan-language" },
      req_params: {
        text,
        speaker,
        audio_params: { format: "mp3", sample_rate: 24000 },
      },
    }),
  });
  const contentType = res.headers.get("content-type") || "";
  if (!res.ok) {
    const errText = await res.text();
    const error = new Error((errText || `TTS HTTP ${res.status}`).slice(0, 400));
    error.status = res.status;
    if (isQuotaError(errText, res.status)) error.quota = true;
    throw error;
  }
  if (contentType.includes("audio")) {
    return Buffer.from(await res.arrayBuffer());
  }
  const body = await res.text();
  const chunks = [];
  let lastMessage = "";
  for (const line of body.split(/\r?\n/)) {
    const raw = line.trim();
    if (!raw) continue;
    let row;
    try {
      row = JSON.parse(raw);
    } catch {
      continue;
    }
    const { code, message } = extractError(row);
    if (message) lastMessage = String(message);
    if (typeof row.data === "string" && row.data) {
      chunks.push(Buffer.from(row.data, "base64"));
    }
    if (code && code !== 0 && code !== 20000000) {
      const error = new Error(message || `TTS code ${code}`);
      if (isQuotaError(message, code)) error.quota = true;
      throw error;
    }
  }
  if (!chunks.length) {
    const error = new Error(lastMessage || "TTS 未返回音频");
    if (isQuotaError(lastMessage)) error.quota = true;
    throw error;
  }
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  const origin = req.headers.origin || "";
  const allowed = allowedOrigins();
  if (origin && !allowed.has(origin)) return json(res, 403, { error: "This website origin is not allowed." });
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "86400");
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed." }, origin);
  if (!process.env.ARK_TTS_API_KEY && !process.env.ARK_API_KEY) return json(res, 503, { error: "共享语音服务尚未配置。" }, origin);

  const ip = (req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  const now = Date.now();
  const bucket = buckets.get(ip) || { start: now, count: 0 };
  if (now - bucket.start >= WINDOW_MS) {
    bucket.start = now;
    bucket.count = 0;
  }
  bucket.count += 1;
  buckets.set(ip, bucket);
  if (bucket.count > MAX_REQUESTS) return json(res, 429, { error: "朗读请求太频繁，请稍后再试。" }, origin);
  if (buckets.size > 5000) {
    for (const [key, value] of buckets) if (now - value.start >= WINDOW_MS) buckets.delete(key);
  }

  if (process.env.ARK_TTS_DISABLED === "1") globalState.exhausted = true;
  const body = req.body || {};
  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
  const lang = body.lang === "ko" || body.lang === "zh" ? body.lang : "en";
  if (!text || text.length > MAX_TEXT) return json(res, 400, { error: "朗读文本为空或过长。" }, origin);

  const needed = charCount(text);
  const limit = readLimit(process.env.ARK_TTS_CHAR_LIMIT);
  const decision = assessTtsQuota({
    disabled: process.env.ARK_TTS_DISABLED === "1" || globalState.exhausted,
    exhausted: globalState.exhausted,
    used: globalState.used,
    needed,
    limit,
  });
  if (!decision.ok) {
    globalState.exhausted = true;
    return json(res, 402, quotaPayload(), origin);
  }

  globalState.used = decision.used;
  try {
    const key = process.env.ARK_TTS_API_KEY || process.env.ARK_API_KEY;
    if (!key) {
      globalState.used = Math.max(0, globalState.used - needed);
      return json(res, 503, { error: "共享语音服务尚未配置。" }, origin);
    }
    const audio = await synthesize(text, pickSpeaker(lang, body.speaker), key);
    res.statusCode = 200;
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "no-store");
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
    res.end(audio);
  } catch (error) {
    globalState.used = Math.max(0, globalState.used - needed);
    if (error.quota || isQuotaError(error.message, error.status)) {
      globalState.exhausted = true;
      return json(res, 402, quotaPayload(), origin);
    }
    const status = error.status >= 400 && error.status < 600 ? error.status : 502;
    return json(res, status, { error: publicError(error.message) }, origin);
  }
}
