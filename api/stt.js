// 复述语音对话的服务端转文字:浏览器录音 → 火山豆包语音“录音文件识别2.0”
// (标准版,提交任务 + 轮询查询),返回原文。
//
// 上游(火山引擎官方文档,docs 6561/1354868 大模型录音文件识别标准版API):
//   提交: POST https://openspeech.bytedance.com/api/v3/auc/bigmodel/submit
//   查询: POST https://openspeech.bytedance.com/api/v3/auc/bigmodel/query
//   Headers(两步相同): X-Api-App-Key(应用 APP ID), X-Api-Access-Key(Access Token),
//     X-Api-Resource-Id: volc.seedasr.auc(2.0 模型),
//     X-Api-Request-Id: 随机 UUID(即任务 ID,提交和查询用同一个),
//     X-Api-Sequence: -1
//   提交 Body: { user: { uid }, audio: { data: base64, format, codec? },
//     request: { model_name: "bigmodel" } }
//     注意:标准版文档只写了 audio.url(音频链接),但这里先按 base64 data
//     提交测试——极速版文档明确允许 url/data 二选一,标准版未写明;若上游
//     报格式错误再改走音频链接上传。
//   提交成功:响应头 X-Api-Status-Code 为 20000000,响应体为空。
//   查询 Body: {};轮询到 X-Api-Status-Code 为 20000000 即完成,
//     响应体 result.text 即原文;20000001/20000002 为处理中/排队中;
//     20000003 表示静音音频(返回空文本)。
//   认证:标准版只认应用凭证(ARK_STT_APP_KEY + ARK_STT_ACCESS_KEY),
//     语音 API Key(X-Api-Key)不适用——旧 Flash 接口用的固定资源
//     volc.bigasr.auc_turbo 在新账号上根本开不出来(控制台只提供 2.0),
//     所以 Flash 已彻底废弃,不要再切回去。
// 音频格式:前端录音是 MediaRecorder 的 webm/opus;按 base64 魔数识别后
//   映射:webm(1A45DFA3)→ format "ogg" + codec "opus",
//   RIFF → "wav", ID3/0xFFFB → "mp3", OggS → "ogg" + codec "opus"。
//   魔数认不出时不填 format,让上游按内容识别。若上游报 45000151,
//   说明映射不对,再按错误码处理,不要凭空换映射。
// 轮询上限约 8 秒(vercel.json 给本接口 maxDuration 60,留足余量);
//   超时按语音识别失败处理,前端提示用户再试一次。

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 8;
const MAX_AUDIO_BASE64 = 1_500_000;
const POLL_INTERVAL_MS = 1000;
const POLL_DEADLINE_MS = 8000;
const SUBMIT_URL = process.env.ARK_STT_SUBMIT_URL || "https://openspeech.bytedance.com/api/v3/auc/bigmodel/submit";
const QUERY_URL = process.env.ARK_STT_QUERY_URL || "https://openspeech.bytedance.com/api/v3/auc/bigmodel/query";
const RESOURCE_ID = process.env.ARK_STT_RESOURCE || "volc.seedasr.auc";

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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 按 base64 前几个字节的魔数识别音频容器;认不出返回空对象(不填 format)。
function sniffAudioFormat(base64) {
  let head;
  try {
    head = Buffer.from(String(base64).slice(0, 24), "base64");
  } catch {
    return {};
  }
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
    return { format: "ogg", codec: "opus" };
  }
  if (head.length >= 4 && head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46) {
    return { format: "wav" };
  }
  if (head.length >= 3 && head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
    return { format: "mp3" };
  }
  if (head.length >= 2 && head[0] === 0xff && (head[1] & 0xe0) === 0xe0) {
    return { format: "mp3" };
  }
  if (head.length >= 4 && head[0] === 0x4f && head[1] === 0x67 && head[2] === 0x67 && head[3] === 0x53) {
    return { format: "ogg", codec: "opus" };
  }
  return {};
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

  const appKey = process.env.ARK_STT_APP_KEY;
  const accessKey = process.env.ARK_STT_ACCESS_KEY;
  if (!appKey || !accessKey) {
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
  const lang = body.lang === "ko" ? "ko-KR" : body.lang === "en" ? "en-US" : undefined;

  const taskId = crypto.randomUUID();
  const headers = {
    "Content-Type": "application/json",
    "X-Api-App-Key": appKey,
    "X-Api-Access-Key": accessKey,
    "X-Api-Resource-Id": RESOURCE_ID,
    "X-Api-Request-Id": taskId,
    "X-Api-Sequence": "-1",
  };
  const audioField = { data: audio, ...sniffAudioFormat(audio) };
  const submitBody = {
    user: { uid: "xiaoyuan-language" },
    audio: audioField,
    request: { model_name: "bigmodel" },
  };
  if (lang) submitBody.audio.language = lang;

  let upstream;
  try {
    upstream = await fetch(SUBMIT_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(submitBody),
    });
  } catch {
    return json(res, 502, { error: "语音服务暂时不可用。" }, origin);
  }
  const submitCode = upstream.headers.get("x-api-status-code") || "";
  try { await upstream.json(); } catch { /* 提交成功时响应体为空 */ }
  if (!upstream.ok || submitCode !== "20000000") {
    const status = upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502;
    // 鉴权/资源未开通、格式不支持等都只给一句通用话,不把上游细节吐给前端。
    return json(res, status, { error: "语音识别失败，请再试一次。" }, origin);
  }

  const deadline = Date.now() + POLL_DEADLINE_MS;
  for (;;) {
    let queried;
    try {
      queried = await fetch(QUERY_URL, {
        method: "POST",
        headers,
        body: "{}",
      });
    } catch {
      return json(res, 502, { error: "语音服务暂时不可用。" }, origin);
    }
    const statusCode = queried.headers.get("x-api-status-code") || "";
    let payload = {};
    try {
      payload = await queried.json();
    } catch {
      payload = {};
    }
    if (statusCode === "20000000") {
      const text = String(payload?.result?.text || "").trim();
      return json(res, 200, { text }, origin);
    }
    if (statusCode === "20000003") return json(res, 200, { text: "" }, origin);
    if (statusCode !== "20000001" && statusCode !== "20000002") {
      const status = queried.status >= 400 && queried.status < 600 ? queried.status : 502;
      return json(res, status, { error: "语音识别失败，请再试一次。" }, origin);
    }
    if (Date.now() >= deadline) {
      return json(res, 502, { error: "语音识别失败，请再试一次。" }, origin);
    }
    await sleep(POLL_INTERVAL_MS);
  }
}
