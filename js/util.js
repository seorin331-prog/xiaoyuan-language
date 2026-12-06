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

// Story-generator highlighting: Korean verbs/adjectives match by stem +
// conjugated ending, because the AI writes natural forms (있어요, 줘요, 해요)
// instead of dictionary forms (있다, 주다, 하다). Matching works in jamo
// space, from the END of a token: strip a valid verb ending, and the rest
// must end with a stem variant — so 공부합니다 matches 하다 (공부하),
// while 학교 never matches 하 (교 is not an ending) and 가방 never matches
// 가 (방 is not). Jamo space is needed because endings fuse into the stem's
// last syllable in real text: 합니다 is 하 + ㅂ니다, but the ㅂ lives as the
// jongseong of 합, so the plain string "ㅂ니다" never occurs; in jamo space
// 합니다 = ㅎㅏㅂㄴㅣㄷㅏ and the ending strips cleanly. The 관형사형 endings
// obey their phonological rule: 은/을 only after a consonant-final stem
// (있을), ㄴ/ㄹ only after a vowel-final one (갈) — so 가을 (autumn) never
// matches 가다. 를 is not a verb ending at all (나를 must not match 나다).
// Returns { html, matched } — matched = target words with >=1 highlight.
function hangulParts(ch) {
  const code = ch.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return null;
  return { cho: Math.floor(code / 588), jung: Math.floor(code / 28) % 21, jong: code % 28 };
}

function hangulSyllable(cho, jung, jong) {
  return String.fromCharCode(0xac00 + cho * 588 + jung * 28 + jong);
}

// Jamo tables (U+1100 choseong, U+1161 jungseong, U+11A8 jongseong).
const JAMO_CHO = Array.from({ length: 19 }, (_, i) => String.fromCharCode(0x1100 + i));
const JAMO_JUNG = Array.from({ length: 21 }, (_, i) => String.fromCharCode(0x1161 + i));
const JAMO_JONG = Array.from({ length: 28 }, (_, i) => (i === 0 ? "" : String.fromCharCode(0x11a7 + i)));

// Decompose a string into its jamo sequence; non-Hangul chars pass through.
function toJamo(str) {
  return [...str].map((ch) => {
    const d = hangulParts(ch);
    return d ? JAMO_CHO[d.cho] + JAMO_JUNG[d.jung] + JAMO_JONG[d.jong] : ch;
  }).join("");
}

const verbEnding = (text, jong = null) => ({ j: toJamo(text), jong });
const DA_JAMO = toJamo("다"); // dictionary-form 다, for the 다+ending case (없다고 = 없다 + 고)
const STORY_VERB_ENDINGS = [
  ...["다", "아요", "어요", "여요", "예요", "아", "어", "여",
    "았어요", "었어요", "했어요", "았", "었",
    "았는데", "었는데", "았는지", "었는지", "았다가", "었다가",
    "았으면", "었으면", "았던", "었던", "았을", "었을",
    "았어", "었어", "았지", "었지", "았다", "었다",
    "는", "고", "지", "면", "는데", "니까",
    "아서", "어서", "여서", "네요", "죠", "요", "네", "니", "게",
    "도록", "려고", "자", "세요", "십시오",
    "지만", "거나", "든지", "면서", "다가", "부터", "까지", "도", "만", "은데",
  ].map((text) => verbEnding(text)),
  verbEnding("은", 1), verbEnding("을", 1), // 은/을 need a consonant-final stem
  // ㅂ/습 family: the ㅂ is the jongseong of the fused syllable (합/습),
  // so these endings are built from jamo, not written as plain strings.
  { j: JAMO_JONG[17] + toJamo("니다"), jong: 0 }, // ㅂ니다 (갑니다)
  { j: JAMO_CHO[9] + JAMO_JUNG[18] + JAMO_JONG[17] + toJamo("니다"), jong: 1 }, // 습니다 (먹습니다)
  { j: JAMO_JONG[17] + toJamo("니까"), jong: 0 }, // ㅂ니까
  { j: JAMO_CHO[9] + JAMO_JUNG[18] + JAMO_JONG[17] + toJamo("니까"), jong: 1 }, // 습니까
  { j: JAMO_JONG[4], jong: 0 }, // ㄴ (간)
  { j: JAMO_JONG[8], jong: 0 }, // ㄹ (갈)
];
// Particles a Korean noun target may carry: 빵 → 빵을 still highlights,
// 빵집 does not.
const STORY_PARTICLES = new Set([
  "은", "는", "이", "가", "을", "를", "에", "에서", "에게", "한테",
  "로", "으로", "와", "과", "하고", "의", "도", "만", "부터", "까지",
  "랑", "이랑", "아", "야", "에도", "에서도", "이다", "입니다", "이에요", "예요",
]);

// Jungseong indices (U+1161 base, verified against real syllables):
// ㅜ=13, ㅝ=14, ㅡ=18, ㅏ=0, ㅓ=4, ㅗ=8.
function koreanStemVariants(stem) {
  const variants = new Set([stem]);
  const last = stem[stem.length - 1];
  const d = hangulParts(last);
  if (!d) return [...variants];
  if (d.jung === 13 && d.jong === 0) variants.add(stem.slice(0, -1) + hangulSyllable(d.cho, 14, 0)); // 주 → 줘
  if (last === "하") {
    variants.add(stem.slice(0, -1) + "해");
    variants.add(stem.slice(0, -1) + "했");
  }
  if (d.jung === 18 && d.jong === 0) {
    // ㅡ-drop: 크 → 커, 예쁘 → 예뻐 (ㅏ after ㅏ/ㅗ, else ㅓ).
    const prev = stem.length > 1 ? hangulParts(stem[stem.length - 2]) : null;
    const vowel = prev && (prev.jung === 0 || prev.jung === 8) ? 0 : 4;
    variants.add(stem.slice(0, -1) + hangulSyllable(d.cho, vowel, 0));
  }
  // ㅆ past fusion for vowel-final stems: 가 → 갔, 줘 → 줬, 커 → 컸.
  // (Non-occurring forms like 줐/큳 are harmless: they never appear in text.)
  for (const variant of [...variants]) {
    const tail = hangulParts(variant[variant.length - 1]);
    if (tail && tail.jong === 0) variants.add(variant.slice(0, -1) + hangulSyllable(tail.cho, tail.jung, 20));
  }
  return [...variants];
}

function verbEndingFits(ending, variant) {
  if (ending.jong == null) return true;
  const tail = hangulParts(variant[variant.length - 1]);
  if (!tail) return true;
  return ending.jong === 1 ? tail.jong !== 0 : tail.jong === 0;
}

export function highlightStory(text, words) {
  const targets = [...new Set((words || []).filter(Boolean))];
  const matchers = targets.map((word) => {
    const koVerb = /다$/.test(word) && /[\uac00-\ud7a3]/.test(word);
    const ko = /[\uac00-\ud7a3]/.test(word);
    return {
      word, koVerb, ko,
      variants: koVerb ? koreanStemVariants(word.slice(0, -1)).map((variant) => ({ text: variant, jamo: toJamo(variant) })) : null,
    };
  });
  const matched = new Set();
  const html = String(text ?? "").split(/(\s+)/).map((part) => {
    if (!part || /^\s+$/.test(part)) return esc(part);
    const lead = part.match(/^[^\p{L}\p{N}]+/u)?.[0] || "";
    const trail = part.match(/[^\p{L}\p{N}]+$/u)?.[0] || "";
    const core = part.slice(lead.length, part.length - trail.length);
    if (!core) return esc(part);
    const coreJamo = toJamo(core);
    const hits = matchers.filter((m) => {
      if (m.koVerb) {
        return m.variants.some((variant) => {
          if (coreJamo === variant.jamo) return true;
          for (const ending of STORY_VERB_ENDINGS) {
            if (coreJamo.length <= ending.j.length || !coreJamo.endsWith(ending.j)) continue;
            if (!verbEndingFits(ending, variant.text)) continue;
            const rest = coreJamo.slice(0, -ending.j.length);
            if (rest.endsWith(variant.jamo)) return true;
            // Dictionary form + ending: 없다고 = 없다 + 고, 있다고 = 있다 + 고.
            // Strip 다, then the stem may carry one more ending (ㄴ/는 in the
            // present declarative: 간다고 = 가 + ㄴ + 다 + 고).
            if (rest.endsWith(DA_JAMO)) {
              const base = rest.slice(0, -DA_JAMO.length);
              if (base.endsWith(variant.jamo)) return true;
              for (const inner of STORY_VERB_ENDINGS) {
                if (base.length <= inner.j.length || !base.endsWith(inner.j)) continue;
                if (!verbEndingFits(inner, variant.text)) continue;
                if (base.slice(0, -inner.j.length).endsWith(variant.jamo)) return true;
              }
            }
          }
          return false;
        });
      }
      if (m.ko) {
        return core === m.word || (core.startsWith(m.word) && STORY_PARTICLES.has(core.slice(m.word.length)));
      }
      return core.toLowerCase() === m.word.toLowerCase();
    });
    if (!hits.length) return esc(part);
    hits.forEach((m) => matched.add(m.word));
    return `${esc(lead)}<mark>${esc(core)}</mark>${esc(trail)}`;
  }).join("");
  return { html, matched: targets.filter((word) => matched.has(word)) };
}

