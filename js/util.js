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
  let html = "";
  let index = 0;
  for (const match of source.matchAll(re)) {
    html += esc(source.slice(index, match.index));
    const word = match[0];
    html += `<button type="button" class="word" data-act="word" data-word="${esc(word)}" data-lang="${lang}" data-sentence="${esc(extra.sentence || source)}" data-zh="${esc(extra.zh || "")}">${esc(word)}</button>`;
    index = match.index + word.length;
  }
  html += esc(source.slice(index));
  return html;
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
  const chunks = line.chunks?.length ? line.chunks : fallbackChunks(line.text, lang);
  return {
    translation: line.zh || "这句还没有译注。",
    structure: line.structure || (lang === "ko" ? "先听主语和句尾，句尾决定语气。" : "Listen for who does what, then the extra detail."),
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

function fallbackChunks(text, lang) {
  const parts = String(text || "").split(/\s+/).filter(Boolean);
  const size = lang === "ko" ? 2 : 3;
  const chunks = [];
  for (let i = 0; i < parts.length; i += size) chunks.push({ text: parts.slice(i, i + size).join(" "), note: "一个意群" });
  return chunks.length ? chunks : [{ text: text || "", note: "整句" }];
}
