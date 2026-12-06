// 复述语音对话的服务端转文字:浏览器录音 → 火山豆包语音“录音文件极速版”
// (Flash ASR,一次请求即返回,无需轮询),返回原文。
//
// 上游(火山引擎官方文档,docs 6561/1631584):
//   POST https://openspeech.bytedance.com/api/v3/auc/bigmodel/recognize/flash
//   Headers: X-Api-Resource-Id: volc.bigasr.auc_turbo(需开通该资源权限),
//     X-Api-Request-Id: 随机 UUID, X-Api-Sequence: -1
//   Body: { user: { uid }, audio: { data: base64 }, request: { model_name: "bigmodel" } }
//   成功:响应头 X-Api-Status-Code 为 20000000,响应体 result.text 即原文;
//     20000003 表示静音音频(返回空文本)。
//   官方文档示例用 X-Api-App-Key / X-Api-Access-Key(旧控制台应用凭证);
//   本站的 TTS 走新控制台同一把 ARK 密钥(X-Api-Key),这里默认也用
//   X-Api-Key + ARK_TTS_API_KEY/ARK_API_KEY(和 api/tts.js 同一把密钥)。
//   如果该密钥没有开通极速 ASR 资源,上游会返回鉴权错误;届时可在火山
//   控制台给密钥开通“录音文件识别极速版”权限,或改配旧凭证:
//   设 ARK_STT_APP_KEY + ARK_STT_ACCESS_KEY 后,本接口改用那套头。
// 音频格式:官方列出 WAV / MP3 / OGG OPUS;手机录音一般是 webm/opus,
//   这里原样转发,由上游按内容识别——真机上如果报格式错误(45000151),
//   再考虑让客户端优先录 OGG OPUS。

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 8;
const MAX_AUDIO_BASE64 = 1_500_000;
const FLASH_URL = process.env.ARK_STT_URL || "https://openspeech.bytedance.com/api/v3/auc/bigmodel/recognize/flash";
const RESOURCE_ID = process.env.ARK_STT_RESOURCE || "volc.bigasr.auc_turbo";

export const config = { api: { bodyParser: { sizeLimit: "1mb" } } };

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

const buckets = new Map();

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

  const key = process.env.ARK_TTS_API_KEY || process.env.ARK_API_KEY;
  const legacyAppKey = process.env.ARK_STT_APP_KEY;
  const legacyAccessKey = process.env.ARK_STT_ACCESS_KEY;
  if (!key && !(legacyAppKey && legacyAccessKey)) {
    return json(res, 503, { error: "共享语音服务尚未配置。" }, origin);
  }

  const ip = (req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  const now = Date.now();
  const bucket = buckets.get(ip) || { start: now, count: 0 };
  if (now - bucket.start >= WINDOW_MS) {
    bucket.start = now;
    bucket.count = 0;
  }
  bucket.count += 1;
  buckets.set(ip, bucket);
  if (bucket.count > MAX_REQUESTS) return json(res, 429, { error: "语音请求太频繁，请稍后再试。" }, origin);
  if (buckets.size > 5000) {
    for (const [k, value] of buckets) if (now - value.start >= WINDOW_MS) buckets.delete(k);
  }

  const body = req.body || {};
  const audio = typeof body.audio === "string" ? body.audio.trim() : "";
  if (!audio || audio.length > MAX_AUDIO_BASE64) {
    return json(res, 400, { error: "录音为空或过长。" }, origin);
  }

  const headers = {
    "Content-Type": "application/json",
    "X-Api-Resource-Id": RESOURCE_ID,
    "X-Api-Request-Id": crypto.randomUUID(),
    "X-Api-Sequence": "-1",
  };
  if (legacyAppKey && legacyAccessKey) {
    headers["X-Api-App-Key"] = legacyAppKey;
    headers["X-Api-Access-Key"] = legacyAccessKey;
  } else {
    headers["X-Api-Key"] = key;
  }

  let upstream;
  try {
    upstream = await fetch(FLASH_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({
        user: { uid: "xiaoyuan-language" },
        audio: { data: audio },
        request: { model_name: "bigmodel" },
      }),
    });
  } catch {
    return json(res, 502, { error: "语音服务暂时不可用。" }, origin);
  }
  const statusCode = upstream.headers.get("x-api-status-code") || "";
  let payload = {};
  try {
    payload = await upstream.json();
  } catch {
    payload = {};
  }
  if (!upstream.ok || (statusCode && statusCode !== "20000000" && statusCode !== "20000003")) {
    const status = upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502;
    // 鉴权/资源未开通、格式不支持等都只给一句通用话,不把上游细节吐给前端。
    return json(res, status, { error: "语音识别失败，请再试一次。" }, origin);
  }
  if (statusCode === "20000003") return json(res, 200, { text: "" }, origin);
  const text = String(payload?.result?.text || "").trim();
  return json(res, 200, { text }, origin);
}
