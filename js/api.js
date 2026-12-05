import { clip } from "./util.js";

export function apiUrl(path) {
  if (location.hostname === "seorin331-prog.github.io") return `https://xiaoyuan-language.vercel.app${path}`;
  return path;
}

export async function askAI(prompt, maxTokens = 700) {
  return askMessages([{ role: "user", content: prompt }], maxTokens);
}

export async function askMessages(messages, maxTokens = 700) {
  let response;
  try {
    response = await fetch(apiUrl("/api/ai"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, max_tokens: Math.min(maxTokens, 1200) }),
    });
  } catch {
    throw new Error("连接不上共享 AI。请确认打开的是已部署的网站。");
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) {
    if (response.status === 404) throw new Error("找不到 /api/ai。GitHub Pages 上的页面会把请求发到 Vercel。");
    throw new Error(data.error || `AI 暂时不可用（HTTP ${response.status}）。`);
  }
  const answer = data.choices?.[0]?.message?.content;
  const text = typeof answer === "string" ? answer : Array.isArray(answer) ? answer.map((part) => part.text || "").join("") : "";
  if (!text.trim()) throw new Error("AI 没有返回内容。");
  return text.trim();
}

export async function transcribeFile(file, lang) {
  if (!file) throw new Error("请先选择音频。");
  if (file.size > 2.5 * 1024 * 1024) throw new Error("共享转录目前只接收 2.5 MB 以内的音频。");
  const data = await blobToBase64(file);
  const format = audioFormat(file.type);
  if (!format) throw new Error("请使用 MP3、WAV、AAC 或 M4A。");
  const language = lang === "ko" ? "Korean" : "English";
  return askMessages([{
    role: "user",
    content: [
      { type: "text", text: `Transcribe this ${language} audio. Return each original sentence on one line and its natural Simplified Chinese translation on the next line prefixed with 中：. Do not add commentary.` },
      { type: "input_audio", input_audio: { data, format } },
    ],
  }], 1100);
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("文件读取失败。"));
    reader.readAsDataURL(blob);
  });
}

function audioFormat(mime = "") {
  const clean = mime.toLowerCase().split(";")[0].trim();
  return { "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/aac": "aac", "audio/mp4": "m4a", "audio/x-m4a": "m4a" }[clean] || "";
}

export function parseYouTubeId(value) {
  const text = String(value || "").trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(text)) return text;
  const match = text.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?[^#\s]*v=|shorts\/|embed\/|live\/|v\/))([A-Za-z0-9_-]{11})/i);
  return match ? match[1] : "";
}

export async function fetchYouTubeTranscript(url, lang) {
  const videoId = parseYouTubeId(url);
  if (!videoId) throw new Error("这不是一个能识别的 YouTube 链接。");
  const language = lang === "ko" ? "ko" : "en";
  let response;
  try {
    response = await fetch(apiUrl(`/api/youtube-transcript?id=${videoId}&lang=${language}`));
  } catch {
    throw new Error("连接不上共享服务。请确认打开的是已部署的网站。");
  }
  let data = {};
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) throw new Error(data.error || `抓字幕失败（HTTP ${response.status}）。`);
  if (!Array.isArray(data.lines) || !data.lines.length) throw new Error("这个视频没有字幕，抓不到内容。");
  return data;
}

export function linkStatus(url) {
  const value = String(url || "").trim();
  if (!value) return { provider: "empty", status: "idle", reason: "还没有链接。" };
  if (/youtu\.be|youtube\.com/i.test(value)) {
    return { provider: "YouTube", status: "captions", reason: "YouTube 链接可以试着抓字幕：视频有英语或韩语字幕就能转写，没有字幕的抓不到。" };
  }
  const table = [
    [/podcasts\.apple\.com/i, "Apple Podcasts"],
    [/spotify\.com/i, "Spotify"],
    [/bilibili\.com/i, "Bilibili"],
    [/douyin\.com/i, "抖音"],
    [/xiaohongshu\.com|xhslink\.com/i, "小红书"],
  ];
  for (const [pattern, provider] of table) {
    if (pattern.test(value)) return { provider, status: "not_connected", reason: `${provider} 需要单独的数据接口，当前没有连接。可以改用本地文件、内置内容，或让 AI 按场景生成练习。` };
  }
  if (/\.xml($|\?)|\/feed|rss/i.test(value)) return { provider: "RSS", status: "not_connected", reason: "浏览器不能稳定地跨站抓取 RSS。链接已可保存为订阅，状态是尚未连接。" };
  return { provider: "link", status: "not_connected", reason: "这个链接还不能直接抓取。请上传本地文件，或使用站内内容。" };
}

export function aiPracticePrompt({ lang, topic, level, scene }) {
  const language = lang === "ko" ? "Korean" : "English";
  const levelLine = lang === "ko"
    ? "Do not use CEFR. Keep it at TOPIK 1 or TOPIK 2 as requested."
    : `CEFR level: ${level}.`;
  return clip(`Write an original ${language} listening practice for a Chinese learner.
Scene: ${scene}. Topic: ${topic}. ${levelLine}
Return exactly 8 lines. Each line is: Speaker | original sentence | Simplified Chinese
No markdown. No borrowed textbook characters. Speakers use plain role names.`, 1800);
}
