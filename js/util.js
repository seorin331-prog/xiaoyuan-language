export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

export function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + n);
  return dayKey(date);
}

export function uid(prefix = "id") {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function toast(message) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2600);
}

export function linkify(text, lang, extra = {}) {
  const source = String(text ?? "");
  const re = lang === "ko" ? /[가-힣]+/g : /[A-Za-z]+(?:['’-][A-Za-z]+)*/g;
  // highlight(跟读卡片里的重点表达):属于这个短语的词加 key 样式,下面画粉线。
  const hl = String(extra.highlight || "").toLowerCase();
  // phrases(词组画线):重点短语整段画彩线、可点开解释,最多 3 个。英文不分
  // 大小写找,韩文照原文找;最长的先占,重叠的让开;句里找不到的跳过。
  const phrases = (extra.phrases || []).slice(0, 3);
  const spans = [];
  if (phrases.length) {
    const lower = source.toLowerCase();
    const found = phrases
      .map((p, i) => {
        const needle = String(p.text || "").trim();
        if (!needle) return null;
        const at = lang === "ko" ? source.indexOf(needle) : lower.indexOf(needle.toLowerCase());
        return at < 0 ? null : { start: at, end: at + needle.length, phrase: p, order: i };
      })
      .filter(Boolean)
      .sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
    for (const span of found) {
      if (spans.some((s) => span.start < s.end && s.start < span.end)) continue;
      spans.push(span);
    }
    spans.sort((a, b) => a.start - b.start);
  }
  // 一段普通文字里,一个个词还是可点开查词的按钮。
  const wordsHtml = (part) => {
    let html = "";
    let index = 0;
    for (const match of part.matchAll(re)) {
      html += esc(part.slice(index, match.index));
      const word = match[0];
      const lower = word.toLowerCase();
      const key = hl && (hl.includes(lower) || lower.includes(hl)) ? " key" : "";
      html += `<button type="button" class="word${key}" data-act="word" data-word="${esc(word)}" data-lang="${lang}" data-sentence="${esc(extra.sentence || source)}" data-zh="${esc(extra.zh || "")}">${esc(word)}</button>`;
      index = match.index + word.length;
    }
    html += esc(part.slice(index));
    return html;
  };
  // 按短语切段:短语段画彩线(四色轮着来),其余段还是一个个词可点。
  let html = "";
  let index = 0;
  let color = 0;
  for (const span of spans) {
    html += wordsHtml(source.slice(index, span.start));
    html += `<button type="button" class="key-phrase c${color++ % 4}" data-act="phrase" data-phrase="${esc(span.phrase.text)}" data-meaning="${esc(span.phrase.meaning || "")}" data-note="${esc(span.phrase.note || "")}" data-lang="${lang}" data-sentence="${esc(extra.sentence || source)}" data-zh="${esc(extra.zh || "")}">${esc(source.slice(span.start, span.end))}</button>`;
    index = span.end;
  }
  html += wordsHtml(source.slice(index));
  return html;
}

// 卡拉 OK 估词:把一句的词按词长分摊到整句时长里,算出 elapsed 时刻
// 正在读第几个词。没有真人时间戳,只是估计,别当精确值用。
export function wordIndexAt(lengths, elapsed, duration) {
  const lens = (lengths || []).map((n) => Math.max(0, Number(n) || 0));
  const total = lens.reduce((a, b) => a + b, 0);
  if (!lens.length || !total || !Number.isFinite(duration) || duration <= 0) return -1;
  if (!Number.isFinite(elapsed) || elapsed < 0) return -1;
  if (elapsed >= duration) return lens.length - 1;
  let acc = 0;
  for (let i = 0; i < lens.length; i++) {
    const start = (acc / total) * duration;
    acc += lens[i];
    const end = (acc / total) * duration;
    if (elapsed >= start && elapsed < end) return i;
  }
  return lens.length - 1;
}

// 跟读卡片里的重点词没得挑时,标这句里最长的词,卡片上总有一个词亮着。
export function longestWord(text, lang) {
  const re = lang === "ko" ? /[가-힣]+/g : /[A-Za-z]+(?:['’-][A-Za-z]+)*/g;
  let best = "";
  for (const match of String(text || "").matchAll(re)) {
    if (match[0].length > best.length) best = match[0];
  }
  return best;
}

export function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[“”".,!?;:()[\]{}。！？…]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^['’\-]+|['’\-]+$/g, ""))
    .filter(Boolean);
}

export function scoreUtterance(expected, said, options = {}) {
  const ref = tokenize(expected);
  const hyp = tokenize(said);
  const n = ref.length;
  const m = hyp.length;
  const dp = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  const back = Array.from({ length: n + 1 }, () => Array(m + 1).fill(""));
  for (let i = 0; i <= n; i++) { dp[i][0] = i; back[i][0] = "del"; }
  for (let j = 0; j <= m; j++) { dp[0][j] = j; back[0][j] = "ins"; }
  back[0][0] = "";
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const same = ref[i - 1] === hyp[j - 1];
      const sub = dp[i - 1][j - 1] + (same ? 0 : 1);
      const del = dp[i - 1][j] + 1;
      const ins = dp[i][j - 1] + 1;
      if (sub <= del && sub <= ins) { dp[i][j] = sub; back[i][j] = same ? "eq" : "sub"; }
      else if (del <= ins) { dp[i][j] = del; back[i][j] = "del"; }
      else { dp[i][j] = ins; back[i][j] = "ins"; }
    }
  }
  const words = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const op = back[i][j];
    if (op === "eq") { words.push({ text: ref[i - 1], status: "correct", score: 100 }); i--; j--; }
    else if (op === "sub") { words.push({ text: ref[i - 1], heard: hyp[j - 1], status: "wrong", score: 40 }); i--; j--; }
    else if (op === "del") { words.push({ text: ref[i - 1], status: "omitted", score: 0 }); i--; }
    else { words.push({ text: hyp[Math.max(0, j - 1)] || "", status: "extra", score: 0 }); j--; }
  }
  words.reverse();
  const correct = words.filter((word) => word.status === "correct").length;
  const omitted = words.filter((word) => word.status === "omitted").length;
  const extra = words.filter((word) => word.status === "extra").length;
  const wrong = words.filter((word) => word.status === "wrong").length;
  const pronunciation = ref.length ? Math.round((correct / ref.length) * 100) : 0;
  let fluency = Math.max(0, Math.min(100, pronunciation - extra * 8 - omitted * 4 - wrong * 6));
  const seconds = Number(options.seconds);
  if (seconds > 0 && ref.length) {
    const ratio = seconds / (ref.length * 0.45);
    const pace = ratio > 2.2 || ratio < 0.35 ? 15 : ratio > 1.6 || ratio < 0.55 ? 8 : 0;
    fluency = Math.max(0, fluency - pace);
  }
  return { words, correct, omitted, extra, wrong, pronunciation, fluency, said, expected };
}

export function stampToSeconds(value) {
  const clean = String(value || "").trim().replace(",", ".");
  const parts = clean.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

export function formatStamp(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const whole = Math.floor(r);
  const ms = Math.round((r - whole) * 1000);
  const pad = (n, len = 2) => String(n).padStart(len, "0");
  return `${pad(h)}:${pad(m)}:${pad(whole)},${pad(ms, 3)}`;
}

export function parseTranscript(raw) {
  const clean = String(raw || "").replace(/\r/g, "").trim();
  if (!clean) return [];
  if (clean.includes("-->")) {
    return clean.split(/\n\s*\n/).map((block) => {
      const rows = block.split("\n").map((row) => row.trim()).filter(Boolean);
      const timeIndex = rows.findIndex((row) => row.includes("-->"));
      if (timeIndex < 0) return null;
      const [start, end] = rows[timeIndex].split("-->");
      const body = rows.slice(timeIndex + 1);
      const zhRow = body.find((row) => row.startsWith("中：") || row.startsWith("中:"));
      const text = body.filter((row) => row !== zhRow).join(" ").trim();
      const zh = zhRow ? zhRow.replace(/^中[:：]/, "").trim() : "";
      return { speaker: "", text, zh, start: stampToSeconds(start), end: stampToSeconds(end) };
    }).filter((line) => line?.text);
  }
  const lines = [];
  const rows = clean.split("\n").map((row) => row.trim()).filter(Boolean);
  for (let i = 0; i < rows.length; i++) {
    if (/^中[:：]/.test(rows[i])) continue;
    const text = rows[i];
    const zh = /^中[:：]/.test(rows[i + 1] || "") ? rows[++i].replace(/^中[:：]/, "").trim() : "";
    lines.push({ speaker: "", text, zh, start: null, end: null });
  }
  return lines;
}

export function toSrt(lines) {
  let cursor = 0;
  return lines.map((line, index) => {
    const start = line.start ?? cursor;
    const end = line.end ?? (lines[index + 1]?.start ?? start + Math.max(2, String(line.text || "").length * 0.16));
    cursor = end;
    return `${index + 1}\n${formatStamp(start)} --> ${formatStamp(end)}\n${line.text || ""}${line.zh ? `\n${line.zh}` : ""}\n`;
  }).join("\n");
}

export function toTxt(lines) {
  return lines.map((line) => [line.speaker, line.text, line.zh].filter(Boolean).join("\n")).join("\n\n");
}

export function download(filename, content, type = "text/plain") {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function clip(text, max = 2400) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max) : clean;
}

// 秒 -> 0:00 / 1:05:18(超过一小时前面带小时)。
export function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}

export function detectSpeech(text) {
  const line = String(text || "");
  if (/습니다|습니까|십시오|세요|십니까/.test(line)) {
    return { level: "존댓말", to: "店员、长辈或不熟的人", note: "句尾用了正式或尊敬表达。对第一次见面的人，这样最稳。" };
  }
  if (/요[.!?…]*$/.test(line.trim()) || /요[,.!?\s]/.test(line)) {
    return { level: "해요체", to: "日常里需要礼貌的对象", note: "해요体亲切，也保持距离。咖啡馆、地铁、同学之间都可以用。" };
  }
  return { level: "반말或未完句", to: "很亲近的人", note: "这样对店员或长辈会显得太随意。对朋友可以，对初次见面的人要换回去。" };
}

export function localExplain(line, lang) {
  // No curated chunks? Show none — never fabricate 3-word slices labelled "一个意群".
  const chunks = line.chunks || [];
  return {
    translation: line.zh || "这句还没有译注。",
    structure: line.structure || (lang === "ko" ? "先听主语和句尾，句尾决定语气。" : "先找谁做了什么，再看补充的细节。"),
    chunks,
    expression: line.expression || "把这一句放回上下句里听，它是在请求、确认，还是在回应。",
    speech: lang === "ko" ? (line.speech || detectSpeech(line.text)) : null,
  };
}

export function highlightStory(text, words) {
  let out = esc(text);
  for (const word of [...words].sort((a, b) => b.length - a.length)) {
    if (!word) continue;
    const pattern = esc(word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(pattern, "giu"), (match) => `<mark>${match}</mark>`);
  }
  return out;
}

