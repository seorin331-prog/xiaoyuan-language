import { clip, esc } from "./util.js";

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

// 复述语音对话的服务端转文字:浏览器录音(15 秒以内)发到 /api/stt,火山
// 录音文件识别2.0 识别后返回原文。浏览器自带的语音识别不可用或失败时才走这条路。
export async function transcribeSpeech(blob, lang) {
  if (!blob || !blob.size) throw new Error("没有录到声音。");
  if (blob.size > 2.5 * 1024 * 1024) throw new Error("这段录音太长了，说短一点再试。");
  const data = await blobToBase64Any(blob);
  let response;
  try {
    response = await fetch(apiUrl("/api/stt"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audio: data, lang: lang === "ko" ? "ko" : "en" }),
    });
  } catch {
    throw new Error("连接不上语音服务。");
  }
  let payload = {};
  try { payload = await response.json(); } catch { payload = {}; }
  if (!response.ok) throw new Error(payload.error || `语音服务暂时不可用（HTTP ${response.status}）。`);
  return String(payload.text || "").trim();
}

// base64:Node 用 Buffer(测试里),浏览器用 FileReader。
async function blobToBase64Any(blob) {
  if (typeof Buffer !== "undefined" && typeof blob.arrayBuffer === "function") {
    return Buffer.from(await blob.arrayBuffer()).toString("base64");
  }
  return blobToBase64(blob);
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

export async function fetchArticleText(url) {
  const value = String(url || "").trim();
  if (!value) throw new Error("先粘贴一篇文章链接。");
  let response;
  try {
    response = await fetch(apiUrl(`/api/article-text?url=${encodeURIComponent(value)}`));
  } catch {
    throw new Error("连接不上共享服务。请确认打开的是已部署的网站。");
  }
  let data = {};
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) throw new Error(data.error || `抓正文失败（HTTP ${response.status}）。`);
  if (!data.text || data.text.length < 50) throw new Error("这篇文章没有抓到正文。");
  return data;
}

export function parseDictionaryEntry(data) {
  const entry = Array.isArray(data) ? data[0] : null;
  if (!entry || typeof entry !== "object") return null;
  let phonetic = entry.phonetic || "";
  let audio = "";
  for (const p of entry.phonetics || []) {
    if (p?.text && !phonetic) phonetic = p.text;
    if (p?.audio && !audio) audio = p.audio;
  }
  const meanings = [];
  for (const m of entry.meanings || []) {
    const defs = (m.definitions || []).filter((d) => d?.definition).slice(0, 2).map((d) => ({ definition: d.definition, example: d.example || "" }));
    if (defs.length) meanings.push({ pos: m.partOfSpeech || "", definitions: defs });
  }
  if (!meanings.length) return null;
  return { word: entry.word || "", phonetic, audio, meanings: meanings.slice(0, 2) };
}

// Free dictionary API (dictionaryapi.dev): no key, no signup. Returns null
// on any failure (unknown word, network/CORS) so callers fall back to AI.
export async function fetchEnglishDictionary(word) {
  const clean = String(word || "").trim().toLowerCase();
  if (!clean || /[^a-z' -]/.test(clean)) return null;
  let response;
  try {
    response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`);
  } catch {
    return null;
  }
  if (!response.ok) return null;
  let data = null;
  try { data = await response.json(); } catch { return null; }
  return parseDictionaryEntry(data);
}

// Parse the fixed-format Chinese word explanation the AI is asked to return:
// 词性：… / 罗马音|音标：… / 中文意思：… / 例句1：<sentence> | <translation> …
export function parseWordExplanation(text) {
  const out = { pos: "", pron: "", meaning: "", examples: [], root: "", phrases: [], sameRoot: [] };
  for (const raw of String(text || "").split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(词性|罗马音|音标|读音|中文意思|意思|词根|常用短语|同根词|例句\s*[12]?)\s*[：:]\s*(.*)$/);
    if (!m) continue;
    const key = m[1].replace(/\s/g, "");
    const value = m[2].trim();
    if (!value) continue;
    if (key === "词性") out.pos = value;
    else if (key === "罗马音" || key === "音标" || key === "读音") out.pron = value;
    else if (key === "中文意思" || key === "意思") out.meaning = value;
    else if (key === "词根") out.root = value;
    else if (key === "常用短语") {
      for (const part of value.split(/[；;]/)) {
        const [t, z] = part.split("|").map((x) => x.trim().replace(/[<>]/g, ""));
        if (t) out.phrases.push({ text: t, zh: z || "" });
      }
    } else if (key === "同根词") {
      for (const part of value.split(/[；;]/)) {
        const t = part.trim().replace(/[<>]/g, "");
        if (t) out.sameRoot.push(t);
      }
    } else if (key.startsWith("例句")) {
      const [t, z] = value.split("|").map((s) => s.trim().replace(/[<>]/g, ""));
      if (t) out.examples.push({ text: t, zh: z || "" });
    }
  }
  return out;
}

export function wordExplanationPrompt({ word, lang, sentence, zh, dict }) {
  const language = lang === "ko" ? "韩语" : "英语";
  const dictHint = dict ? `词典给出的英文释义（只作参考，不要照抄英文）：${dict.meanings.map((m) => `${m.pos || ""}：${m.definitions.map((d) => d.definition).join("； ")}`).join(" / ")}。` : "";
  const rootLines = lang === "en" ? `
词根：……（这个词的词根、词缀和来源，用中文一两句话讲清楚）
常用短语：<短语> | <中文意思>；<短语> | <中文意思>（2-3 个常用短语）
同根词：<单词>（<词性>）<中文意思>；<单词>（<词性>）<中文意思>（2-4 个相同词根的单词）` : "";
  return `用简体中文给中国学习者解释这个${language}词：“${word}”。${sentence ? `课文句子：“${sentence}”${zh ? `（中文：${zh}）` : ""}。` : ""}${dictHint}请严格按下面格式返回，不要多余文字，不要 markdown：
词性：……
${lang === "ko" ? "罗马音" : "音标"}：……
中文意思：……（结合课文语境，最多两条，用、隔开）${rootLines}
例句1：<${language}原创例句> | <中文翻译>
例句2：<${language}原创例句> | <中文翻译>`;
}

// 画线短语的 AI 讲解:这句里的意思 + 用法 + 1-2 个原创例句,小源口吻,
// 别写成词典体。调用方把短语所在的那句当语境传进来。
export function phraseExplanationPrompt({ phrase, lang, sentence, zh }) {
  const language = lang === "ko" ? "韩语" : "英语";
  return `用简体中文给中国学习者讲讲这个${language}短语：“${phrase}”。${sentence ? `它出自这句课文：“${sentence}”${zh ? `（中文：${zh}）` : ""}。` : ""}请严格按下面格式返回，不要多余文字，不要 markdown：
这句里的意思：……（结合这句的语境，一句话）
用法：……（什么时候用、跟什么词搭，一两句话，口语一点）
例句1：<${language}原创例句> | <中文翻译>
例句2：<${language}原创例句> | <中文翻译>`;
}

// 解析上面那份固定格式:意思 / 用法 / 例句 1-2,多余行直接跳过。
export function parsePhraseExplanation(text) {
  const out = { meaning: "", usage: "", examples: [] };
  for (const raw of String(text || "").split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(这句里的意思|意思|用法|例句\s*[12]?)\s*[：:]\s*(.*)$/);
    if (!m) continue;
    const key = m[1].replace(/\s/g, "");
    const value = m[2].trim();
    if (!value) continue;
    if (key === "这句里的意思" || key === "意思") out.meaning = value;
    else if (key === "用法") out.usage = value;
    else if (key.startsWith("例句")) {
      const [t, z] = value.split("|").map((s) => s.trim().replace(/[<>]/g, ""));
      if (t) out.examples.push({ text: t, zh: z || "" });
    }
  }
  return out;
}

// How many subtitle lines go into one AI translation request. 15 keeps the
// Chinese output comfortably under the /api/ai 1200-token cap even for long
// merged subtitle sentences.
export const TRANSLATE_BATCH_SIZE = 15;

// 句子多的大段落用小一点的包:一次翻 15 句长句容易顶到输出上限,
// 截断了整包都白翻;8 句一包留的余量大,坏一包也只丢 8 句。
export function translateBatchSize(total) {
  return total > 45 ? 8 : TRANSLATE_BATCH_SIZE;
}

export function splitBatches(items, size = TRANSLATE_BATCH_SIZE) {
  const out = [];
  for (let i = 0; i < (items || []).length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// Prompt for translating one batch of subtitle lines. Source lines are
// numbered in the prompt; the answer must come back numbered the same way,
// exactly one Simplified Chinese translation per line, in order.
export function translateBatchPrompt({ lang, lines }) {
  const language = lang === "ko" ? "韩语" : "英语";
  const numbered = lines.map((line, i) => `${i + 1}. ${line}`).join("\n");
  return `把下面的${language}句子逐句翻译成自然的简体中文。每句只给一个译文，口语化，符合原意。严格按下面的格式返回，一行一个，不要多余文字，不要 markdown，不要解释，不要漏句，也不要多加句子：
1. ……
2. ……
……
${numbered}`;
}

// Parse a numbered translation answer into an array of exactly `count`
// translations, aligned by number. Lines that are missing or unusable stay
// "" so callers never attach a translation to the wrong sentence.
export function parseTranslations(text, count) {
  const out = Array.from({ length: count }, () => "");
  const numbered = new Map();
  const plain = [];
  for (const raw of String(text || "").split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(\d+)\s*[.、:：)）\]]\s*(.*)$/);
    if (m) {
      const n = Number(m[1]);
      if (n >= 0 && n <= count && m[2].trim()) numbered.set(n, stripQuotes(m[2].trim()));
    } else {
      plain.push(stripQuotes(line));
    }
  }
  if (numbered.size) {
    // 0 起号的也认(完整的 0..count-1 一套),但 1 起号优先。
    const zeroBased = numbered.has(0) && numbered.size === count && !numbered.has(count);
    for (let i = 1; i <= count; i++) out[i - 1] = numbered.get(zeroBased ? i - 1 : i) || "";
    return out;
  }
  // No numbers at all: only trust the answer if it has exactly one line
  // per source line, in order.
  if (plain.length === count) return plain;
  return out;
}

// 译文两头的引号(“…”、"…"、'…')是 AI 的包装,不是译文本身,去掉一层。
function stripQuotes(text) {
  const pairs = [["“", "”"], ['"', '"'], ["'", "'"], ["「", "」"]];
  for (const [open, close] of pairs) {
    if (text.length >= 2 && text.startsWith(open) && text.endsWith(close)) return text.slice(open.length, text.length - close.length).trim();
  }
  return text;
}

// Translate the zh-missing lines of `lines` (line objects with .text/.zh)
// into Simplified Chinese via the shared /api/ai path, in batches. Fills
// line.zh in place. A failed batch leaves those lines untranslated and
// counts them in `failed` — it never blocks the rest. `onProgress(done,
// total)` is called after every batch.
export async function translateLines(lines, lang, onProgress) {
  const missing = (lines || []).filter((line) => !(line.zh || "").trim() && (line.text || "").trim());
  let translated = 0;
  let failed = 0;
  let done = 0;
  const total = missing.length;
  for (const batch of splitBatches(missing, translateBatchSize(total))) {
    try {
      const answer = await askAI(translateBatchPrompt({ lang, lines: batch.map((line) => line.text) }), 1100);
      const parsed = parseTranslations(answer, batch.length);
      batch.forEach((line, i) => {
        if (parsed[i]) { line.zh = parsed[i]; translated += 1; }
        else failed += 1;
      });
    } catch {
      failed += batch.length;
    }
    done += batch.length;
    if (onProgress) onProgress(done, total);
  }
  return { translated, failed, total };
}

// Grammar explanation: strict-format prompt + parser, mirroring the word
// explanation. The AI answers in Simplified Chinese with Korean examples:
// when to use it, conjugation changes, the closest similar grammar and how
// they differ (one example each), two new example sentences with
// translations, and one small multiple-choice question.
export function grammarExplanationPrompt(entry) {
  const examples = (entry.examples || [])
    .slice(0, 2)
    .map((example) => `${example.ko}（${example.zh}）`)
    .join("；");
  return `用简体中文给中国学习者讲解这个韩语语法：“${entry.title}”（${entry.meaning}）。结构：${entry.structure}。接续提示：${entry.attach}。例句：${examples}。请严格按下面格式返回，不要多余文字，不要 markdown：\n【什么时候用】一两句话讲清使用场景\n【接续变化】讲清接在动词、形容词、名词后面时怎么变，有收音没收音怎么分\n【容易混的语法】最接近的一个语法：<语法> — 差别一句话。这个语法例句：<韩语> | <中文>；本语法例句：<韩语> | <中文>\n【新例句】例句1：<韩语原创例句> | <中文翻译>\n例句2：<韩语原创例句> | <中文翻译>\n【小测一题】题目：<一句话> 选项：A. …… B. …… C. …… 答案：<字母>`;
}

// Short usage cheat-sheet for a grammar card: uses + conjugation + one note.
export function grammarGuidePrompt(entry) {
  const examples = (entry.examples || [])
    .slice(0, 2)
    .map((example) => `${example.ko}（${example.zh}）`)
    .join("；");
  return `用简体中文给中国学习者写这个韩语语法的用法小抄：“${entry.title}”（${entry.meaning || ""}）。结构：${entry.structure}。接续提示：${entry.attach}。例句：${examples}。请严格按下面格式返回，不要多余文字，不要 markdown：\n【用法】2 到 3 行，每行写一个用法，每行不超过 20 个字\n【变法】一两句话讲清接在动词、形容词、名词后面时怎么变，有收音没收音怎么分\n【注意】一句话提醒最容易错的地方`;
}

export function parseGrammarGuide(text) {
  const clean = String(text || "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*/g, "");
  const parts = clean.split(/(?=【[^】]{1,12}】)/).map((part) => part.trim()).filter(Boolean);
  const out = { uses: [], conjugation: "", note: "" };
  for (const part of parts) {
    const head = part.match(/^【([^】]{1,12})】/);
    const title = head ? head[1] : "";
    const body = (head ? part.slice(head[0].length) : part).trim();
    const lines = body.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    if (title === "用法") out.uses = lines.map((line) => line.replace(/^[-·•\d.、\s]+/, "")).filter(Boolean);
    else if (title === "变法") out.conjugation = lines.join(" ");
    else if (title === "注意") out.note = lines.join(" ");
  }
  if (!out.uses.length && !out.conjugation && !out.note) return null;
  return out;
}

export function renderGrammarGuide(guide) {
  if (!guide) return "";
  const uses = (guide.uses || []).map((use) => `<p>· ${esc(use)}</p>`).join("");
  const conjugation = guide.conjugation ? `<p>· <b>变法</b>：${esc(guide.conjugation)}</p>` : "";
  const note = guide.note ? `<p>· <b>注意</b>：${esc(guide.note)}</p>` : "";
  const body = `${uses}${conjugation}${note}`;
  return body || "";
}

export function parseGrammarExplanation(text) {
  const out = { when: "", attach: "", similar: "", examples: [], quiz: null };
  const clean = String(text || "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*/g, "");
  const parts = clean.split(/(?=【[^】]{1,12}】)/).map((part) => part.trim()).filter(Boolean);
  for (const part of parts) {
    const head = part.match(/^【([^】]{1,12})】/);
    const title = head ? head[1] : "";
    const body = (head ? part.slice(head[0].length) : part).trim();
    const lines = body.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    if (title === "什么时候用") out.when = lines.join(" ");
    else if (title === "接续变化") out.attach = lines.join(" ");
    else if (title === "容易混的语法") out.similar = lines.join(" ");
    else if (title === "新例句") {
      for (const line of lines) {
        const m = line.match(/^例句\s*[12]?\s*[：:]\s*(.*)$/);
        const value = (m ? m[1] : line).trim().replace(/[<>]/g, "");
        const [t, z] = value.split("|").map((x) => x.trim());
        if (t) out.examples.push({ text: t, zh: z || "" });
      }
    } else if (title === "小测一题") {
      const joined = lines.join(" ");
      const q = joined.match(/题目\s*[：:]\s*(.+?)\s*选项\s*[：:]/);
      const opts = joined.match(/选项\s*[：:]\s*(.+?)\s*答案\s*[：:]/);
      const ans = joined.match(/答案\s*[：:]\s*([A-C])/);
      if (q || opts || ans) {
        out.quiz = {
          question: q ? q[1].trim() : "",
          options: opts
            ? opts[1].split(/\s*(?=[A-C][.、]\s*)/).map((x) => x.trim()).filter(Boolean)
            : [],
          answer: ans ? ans[1] : "",
        };
      }
    }
  }
  return out;
}

// Which subtitle languages a YouTube fetch produced. `okLangs` is an array
// of "en"/"ko" that succeeded. Pure helper so the message stays consistent.
export function summarizeTranscriptLanguages(okLangs) {
  const names = { en: "英语", ko: "韩语" };
  const got = ["en", "ko"].filter((l) => okLangs.includes(l)).map((l) => names[l]);
  const missing = ["en", "ko"].filter((l) => !okLangs.includes(l)).map((l) => names[l]);
  let message = got.length ? `抓到了${got.join("、")}字幕。` : "没有抓到字幕。";
  if (missing.length && got.length) message += `这个视频没有${missing.join("、")}字幕。`;
  return { got, missing, message };
}

export function linkStatus(url) {
  const value = String(url || "").trim();
  if (!value) return { provider: "empty", status: "idle", reason: "还没有链接。" };
  if (/youtu\.be|youtube\.com/i.test(value)) {
    return { provider: "YouTube", status: "captions", reason: "YouTube 链接会同时试着抓英语和韩语字幕：一个视频可能只有其中一种字幕，没有字幕的抓不到。" };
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
  if (/\.xml($|\?)|\/feed|rss/i.test(value)) return { provider: "RSS", status: "not_connected", reason: "浏览器不能稳定地跨站抓取 RSS。这个链接现在还抓不到，请上传本地文件，或使用站内内容。" };
  return { provider: "link", status: "not_connected", reason: "这个链接还不能直接抓取。请上传本地文件，或使用站内内容。" };
}

export function aiPracticePrompt({ lang, topic, level, scene }) {
  const language = lang === "ko" ? "Korean" : "English";
  const koLevel = {
    "TOPIK 1": "beginner",
    "TOPIK 2": "elementary",
    "TOPIK 3": "intermediate",
    "TOPIK 4": "upper-intermediate",
    "TOPIK 5": "advanced",
    "TOPIK 6": "most advanced",
  }[level];
  const levelLine = lang === "ko"
    ? `Do not use CEFR. Keep it at ${level}${koLevel ? ` (${koLevel})` : ""} as requested.`
    : `CEFR level: ${level}.`;
  return clip(`Write an original ${language} listening practice for a Chinese learner.
Scene: ${scene}. Topic: ${topic}. ${levelLine}
Return exactly 8 lines. Each line is: Speaker | original sentence | Simplified Chinese
No markdown. No borrowed textbook characters. Speakers use plain role names.`, 1800);
}
