const WINDOW_MS = 60_000;
const MAX_REQUESTS = 12;
const MAX_AUDIO_BASE64 = 3_600_000;
const buckets = new Map();

export const config = { api: { bodyParser: { sizeLimit: "4mb" } } };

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

export function safeMessages(messages) {
  if (!Array.isArray(messages) || !messages.length || messages.length > 24) return false;
  let audioChars = 0;
  for (const message of messages) {
    if (!message || !["user", "assistant"].includes(message.role)) return false;
    if (typeof message.content === "string") {
      if (message.content.length > 12_000) return false;
      continue;
    }
    if (!Array.isArray(message.content) || message.content.length > 8) return false;
    for (const part of message.content) {
      if (part?.type === "text" && typeof part.text === "string" && part.text.length <= 12_000) continue;
      if (part?.type === "input_audio" && typeof part.input_audio?.data === "string") {
        audioChars += part.input_audio.data.length;
        if (!["mp3", "wav", "aac", "m4a"].includes(part.input_audio.format)) return false;
        continue;
      }
      if (part?.type === "image_url" && typeof part.image_url?.url === "string" && part.image_url.url.startsWith("data:image/") && part.image_url.url.length <= 1_500_000) continue;
      return false;
    }
  }
  return audioChars <= MAX_AUDIO_BASE64;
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
  if (!process.env.ARK_API_KEY) return json(res, 503, { error: "共享 AI 服务尚未配置 ARK_API_KEY。" }, origin);

  const ip = (req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  const now = Date.now();
  const bucket = buckets.get(ip) || { start: now, count: 0 };
  if (now - bucket.start >= WINDOW_MS) { bucket.start = now; bucket.count = 0; }
  bucket.count += 1;
  buckets.set(ip, bucket);
  if (bucket.count > MAX_REQUESTS) return json(res, 429, { error: "请求太频繁，请一分钟后再试。" }, origin);
  if (buckets.size > 5000) for (const [key, value] of buckets) if (now - value.start >= WINDOW_MS) buckets.delete(key);

  const { messages, max_tokens: requestedTokens } = req.body || {};
  if (!safeMessages(messages)) return json(res, 400, { error: "请求格式不正确，或音频超过共享服务限制。" }, origin);
  const maxTokens = Math.max(32, Math.min(Number(requestedTokens) || 500, 1200));

  try {
    const upstream = await fetch("https://ark.cn-beijing.volces.com/api/v3/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.ARK_API_KEY}` },
      body: JSON.stringify({
        model: process.env.ARK_MODEL || "doubao-seed-2-1-lite-260915",
        messages,
        max_tokens: maxTokens,
        temperature: 0.6,
        stream: false,
        thinking: { type: "disabled" },
      }),
    });
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const message = result.error?.message || "火山方舟请求失败。";
      return json(res, upstream.status >= 500 ? 502 : upstream.status, { error: message }, origin);
    }
    return json(res, 200, { choices: result.choices || [] }, origin);
  } catch {
    return json(res, 502, { error: "无法连接火山方舟，请稍后再试。" }, origin);
  }
}

