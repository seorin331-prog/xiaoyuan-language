// 听点点式听力训练的逻辑:分段、预习词、句子讲解、复述。
// 纯逻辑 + AI 调用,不直接碰 DOM(录音除外,有浏览器保护),所以可以在
// Node 测试里直接跑。页面渲染在 js/views.js,动作在 js/dispatch.js。
import { askAI, translateLines } from "./api.js";
import { pieceById } from "../content/index.js";
import { markStep, save, state } from "./store.js";

// 练习四步:0 预习 1 盲听 2 精听 3 跟读。旧的三步(盲听/精听/跟读)
// 是现在的 1/2/3,老链接 #/listen/:id/:step 会按旧步数 +1 跳进来。
export const PRACTICE_STEPS = ["预习", "盲听", "精听", "跟读"];
export const PRACTICE_STEP_LABELS = ["预习生词", "盲听大意", "双语精听", "影子跟读"];

export function segKey(pieceId, seg) {
  return `${pieceId}:${seg}`;
}

export function lineKey(pieceId, lineIdx) {
  return `${pieceId}:${lineIdx}`;
}

// ---- 分段 ----

// 不用 AI 时的本地分段:按时间断点切,每段 4-8 句,不足 3 句的尾段并入上一段。
export function segmentLinesLocal(lines) {
  const groups = [];
  let current = [];
  const flush = () => {
    if (current.length) groups.push(current);
    current = [];
  };
  for (let i = 0; i < (lines || []).length; i++) {
    const line = lines[i];
    const prev = lines[i - 1];
    const gap =
      line?.start != null && prev?.end != null ? Number(line.start) - Number(prev.end) : 0;
    if (current.length >= 4 && gap > 10) flush();
    current.push(i);
    if (current.length >= 8) flush();
  }
  flush();
  // 尾段太短就并入上一段(整段只有一段时不动)。
  if (groups.length > 1 && groups.at(-1).length < 3) {
    groups.at(-2).push(...groups.pop());
  }
  return groups.length ? groups : (lines || []).map((_, i) => [i]);
}

export function segmentPrompt(lang, lines) {
  const numbered = lines.map((line, i) => `${i}. ${line.text || ""}`).join("\n");
  const langName = lang === "ko" ? "韩语" : "英语";
  return `把下面这段${langName}听力按意思和停顿分成小段,每段 4 到 8 句,一段讲完一个小意思再换段。只返回 JSON,格式是行号的数组的数组,例如 [[0,1,2,3],[4,5,6]]。行号从 0 开始,每一行只能出现一次,所有行都要分进去,不要加任何解释。\n${numbered}`;
}

export function parseSegments(text, total) {
  if (!total) return null;
  let data = null;
  try {
    data = JSON.parse(String(text || "").replace(/```json|```/g, "").trim());
  } catch {
    return null;
  }
  if (!Array.isArray(data) || !data.length) return null;
  const seen = new Set();
  const groups = [];
  for (const group of data) {
    if (!Array.isArray(group) || group.length < 2 || group.length > 10) return null;
    const nums = group.map((n) => Number(n));
    if (nums.some((n) => !Number.isInteger(n) || n < 0 || n >= total || seen.has(n))) return null;
    nums.forEach((n) => seen.add(n));
    groups.push([...nums].sort((a, b) => a - b));
  }
  if (seen.size !== total) return null;
  return groups;
}

// 读缓存的分段;没有缓存就用本地分段顶着,AI 分段在后台补(见 ensureSegments)。
export function getSegments(pieceId, lines) {
  const cached = state.listenSegs?.[pieceId];
  if (cached && Array.isArray(cached.segments) && cached.segments.length) {
    const flat = cached.segments.flat();
    if (flat.length === (lines || []).length) return cached.segments;
  }
  return segmentLinesLocal(lines);
}

const segmentInFlight = new Set();

// 后台生成 AI 分段并缓存。返回 changed:缓存里的分段是否变了
// (变了调用方就重画一次;没变就不动,不会循环重画)。
export async function ensureSegments(pieceId, lines, lang) {
  if (typeof document === "undefined" || !(lines || []).length) return false;
  const cached = state.listenSegs?.[pieceId];
  if (cached?.ai) return false;
  if (segmentInFlight.has(pieceId)) return false;
  segmentInFlight.add(pieceId);
  try {
    const answer = await askAI(segmentPrompt(lang, lines), 900);
    const parsed = parseSegments(answer, lines.length);
    if (!parsed) return false;
    const before = JSON.stringify(getSegments(pieceId, lines));
    state.listenSegs[pieceId] = { segments: parsed, ai: true, at: Date.now() };
    save();
    return JSON.stringify(parsed) !== before;
  } catch {
    return false;
  } finally {
    segmentInFlight.delete(pieceId);
  }
}

// 重新分段:强制用 AI 再切一次,旧的按段进度作废(整段的总进度保留)。
export async function resegmentListen(pieceId, lines, lang) {
  const answer = await askAI(segmentPrompt(lang, lines), 900);
  const parsed = parseSegments(answer, lines.length);
  if (!parsed) throw new Error("这次没分好,可以再点一次试试。");
  state.listenSegs[pieceId] = { segments: parsed, ai: true, at: Date.now() };
  const prog = state.lessons[pieceId];
  if (prog) prog.segSteps = {};
  save();
  return parsed;
}

// ---- 按段进度 ----

export function segStepsOf(prog, seg) {
  return new Set((prog?.segSteps?.[seg] || []).map(Number));
}

export function segmentDone(prog, seg) {
  const done = segStepsOf(prog, seg);
  return [0, 1, 2, 3].every((step) => done.has(step));
}

export function markPracticeStep(prog, seg, step) {
  if (!prog.segSteps) prog.segSteps = {};
  const list = (prog.segSteps[seg] ||= []);
  markStep(list, step);
  markStep(prog.steps, step);
}

export function practiceCount(prog, seg) {
  return segStepsOf(prog, seg).size;
}

// ---- 预习词 ----

export function previewWordsPrompt(lang, sentences) {
  const text = sentences.map((line, i) => `${i + 1}. ${line.text || ""}`).join("\n");
  if (lang === "ko") {
    return `下面是一段韩语听力的几句话。从里面挑 8 到 12 个最值得学的词:一定是这段里出现、学了就能马上用上的实词(名词、动词、形容词、副词、常用短语),不要挑 조사、어미、이/가/을/를 这类虚词,也不要挑太简单的词。只返回 JSON 数组,每个词一个对象,字段:word(韩语原形)、pos(词性,用中文:名词/动词/形容词/副词/短语)、meaning(中文释义)、def(中文讲解,一句话)、example(用这个词造的韩语例句)、exampleZh(例句的中文翻译)。不要加任何解释。\n${text}`;
  }
  return `Below are a few sentences from an English listening passage. Pick 8 to 12 words most worth learning: real content words that appear in these sentences and are useful right away (nouns, verbs, adjectives, adverbs, common phrases). Skip function words (the, of, to, and...) and words too easy for a beginner. Return ONLY a JSON array, one object per word, with fields: word, pos (n. / v. / adj. / adv. / phrase), ipa (US IPA), ipaUk (UK IPA), meaning (Simplified Chinese gloss), def (English definition, one sentence), example (an English example sentence), exampleZh (its Simplified Chinese translation). No other text.\n${text}`;
}

export function parsePreviewWords(text, lang) {
  let data = null;
  try {
    data = JSON.parse(String(text || "").replace(/```json|```/g, "").trim());
  } catch {
    return null;
  }
  if (!Array.isArray(data)) return null;
  const words = data
    .map((item) => ({
      word: String(item?.word || "").trim(),
      pos: String(item?.pos || "").trim(),
      ipa: String(item?.ipa || "").trim(),
      ipaUk: String(item?.ipaUk || "").trim(),
      meaning: String(item?.meaning || "").trim(),
      def: String(item?.def || "").trim(),
      example: String(item?.example || "").trim(),
      exampleZh: String(item?.exampleZh || "").trim(),
    }))
    .filter((item) => item.word && item.meaning && item.example);
  if (words.length < 3) return null;
  return words.slice(0, 12);
}

export function getPreviewWords(pieceId, seg) {
  return state.listenWords?.[segKey(pieceId, seg)]?.words || null;
}

const wordsInFlight = new Set();

export async function ensurePreviewWords(pieceId, seg, lines, lang) {
  if (typeof document === "undefined") return false;
  const key = segKey(pieceId, seg);
  if (state.listenWords?.[key]?.words?.length) return false;
  if (wordsInFlight.has(key)) return false;
  wordsInFlight.add(key);
  try {
    const answer = await askAI(previewWordsPrompt(lang, lines), 1100);
    const words = parsePreviewWords(answer, lang);
    if (!words) return false;
    state.listenWords[key] = { words, at: Date.now() };
    save();
    return true;
  } catch {
    return false;
  } finally {
    wordsInFlight.delete(key);
  }
}

// ---- 句子讲解(精听详情) ----

export function sentenceDetailPrompt(lang, line) {
  const langName = lang === "ko" ? "韩语" : "英语";
  const body = `${line.text || ""}${line.zh ? `\n中文:${line.zh}` : ""}`;
  return `讲解下面这句${langName},只返回 JSON,不要加任何解释。字段:
chunks:把这句按意群切开,每块 {text(原文片段), meaning(中文意思), role(这块在句里起什么作用,一句话)};
expressions:这句里最值得记的表达,最多 3 个,每项 {text, meaning(中文意思), note(为什么值得记,一句话)};
parallel:举一反三,换个说法再造一句,{text(原语言), zh(中文翻译)};
questions:围绕这句提 3 个能帮学习者想明白的问题,用中文,数组。
${body}`;
}

export function parseSentenceDetail(text) {
  let data = null;
  try {
    data = JSON.parse(String(text || "").replace(/```json|```/g, "").trim());
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const chunks = (Array.isArray(data.chunks) ? data.chunks : [])
    .map((c) => ({ text: String(c?.text || "").trim(), meaning: String(c?.meaning || "").trim(), role: String(c?.role || "").trim() }))
    .filter((c) => c.text && c.meaning);
  const expressions = (Array.isArray(data.expressions) ? data.expressions : [])
    .map((e) => ({ text: String(e?.text || "").trim(), meaning: String(e?.meaning || "").trim(), note: String(e?.note || "").trim() }))
    .filter((e) => e.text && e.meaning)
    .slice(0, 3);
  const parallel =
    data.parallel?.text
      ? { text: String(data.parallel.text).trim(), zh: String(data.parallel.zh || "").trim() }
      : null;
  const questions = (Array.isArray(data.questions) ? data.questions : [])
    .map((q) => String(q || "").trim())
    .filter(Boolean)
    .slice(0, 3);
  if (!chunks.length && !expressions.length && !parallel) return null;
  return { chunks, expressions, parallel, questions, qa: {} };
}

export function getSentenceDetail(pieceId, lineIdx) {
  return state.listenExplain?.[lineKey(pieceId, lineIdx)] || null;
}

const detailInFlight = new Set();

export async function ensureSentenceDetail(pieceId, lineIdx, line, lang) {
  if (typeof document === "undefined") return false;
  const key = lineKey(pieceId, lineIdx);
  if (state.listenExplain?.[key]?.chunks?.length || state.listenExplain?.[key]?.expressions?.length) return false;
  if (detailInFlight.has(key)) return false;
  detailInFlight.add(key);
  try {
    const answer = await askAI(sentenceDetailPrompt(lang, line), 900);
    const parsed = parseSentenceDetail(answer);
    if (!parsed) return false;
    state.listenExplain[key] = { ...parsed, at: Date.now() };
    save();
    return true;
  } catch {
    return false;
  } finally {
    detailInFlight.delete(key);
  }
}

export function sentenceAskPrompt(lang, line, question) {
  const langName = lang === "ko" ? "韩语" : "英语";
  return `学习者正在学下面这句${langName},他问:${question}\n句子:${line.text || ""}${line.zh ? `\n中文:${line.zh}` : ""}\n用简体中文回答,3 句话以内,不要加寒暄。`;
}

// ---- 词组画线(转录/精听里的重点短语,彩色下划线) ----
// 优先用句子讲解里的重点表达(精听时已经讲过的),没有才整段一次挑出来,
// 按段存在 state.listenPhrases 里,每句最多 3 个。

export function phrasesPrompt(lang, lines) {
  const langName = lang === "ko" ? "韩语" : "英语";
  const body = (lines || []).map((line, i) => `${i}. ${line.text || ""}`).join("\n");
  return `下面是一段${langName}的逐句文字稿。给每句挑最多 3 个最值得记的短语/词组(成语、固定搭配、动词短语、常用句型),只挑真正值得记的,不要每句都凑满,没有就空着。只返回 JSON 数组,不要加任何解释,每项 {line(第几句,从 0 数), text(短语原文,照抄句里的写法), meaning(简体中文意思,一句话)}。\n${body}`;
}

export function parsePhrases(text, lineCount) {
  const cleaned = String(text || "").replace(/```json|```/g, "").trim();
  // AI 常在 JSON 前后加一两句说明,先把第一个 [...] 抠出来再解析。
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  const json = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  let data = null;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(data)) {
    // 有的模型包一层对象返回,如 {phrases:[...]}。
    if (data && typeof data === "object") {
      const arr = Object.values(data).find((v) => Array.isArray(v));
      if (!arr) return null;
      data = arr;
    } else return null;
  }
  const out = {};
  for (const item of data) {
    const line = Number(item?.line);
    const phrase = String(item?.text || "").trim();
    // 意思可以空着(没写意思也值得画线,点开会提示去看 AI 讲解);短语本身必须有。
    const meaning = String(item?.meaning || "").trim();
    if (!Number.isInteger(line) || line < 0 || line >= lineCount || !phrase) continue;
    out[line] = out[line] || [];
    if (out[line].length >= 3) continue;
    if (out[line].some((p) => p.text === phrase)) continue;
    out[line].push({ text: phrase, meaning });
  }
  return out;
}

export function getPhrases(pieceId, lineIdx) {
  const detail = state.listenExplain?.[lineKey(pieceId, lineIdx)];
  if (detail?.expressions?.length) return detail.expressions.slice(0, 3).map((e) => ({ text: e.text, meaning: e.meaning, note: e.note || "" }));
  return (state.listenPhrases?.[pieceId]?.[lineIdx] || []).slice(0, 3);
}

// 本地兜底挑短语:AI 没取到、预习词也没做过时,直接从句子本身找。
// 英文:动词短语/固定搭配(3 词优先,2 词其次);韩文:常见助动词搭配。
// 每句最多 3 个,最长的先占、重叠的让开;实在找不到就标这句最长的内容词。
// 意思留空(openPhrase 会提示去看 AI 讲解),只保证每句都有线画。
const EN_PARTICLES = new Set(["up", "down", "out", "off", "away", "back", "over", "forward", "around", "along", "aside", "through"]);
const EN_PREPS = new Set(["for", "of", "with", "about", "into", "on", "at", "from", "after", "before", "over", "under"]);
const EN_PREPS_3 = new Set([...EN_PREPS, "to"]);
const EN_STOP = new Set(["a", "an", "the", "this", "that", "it", "i", "you", "he", "she", "we", "they", "my", "your", "his", "her", "our", "their", "and", "but", "or", "so", "is", "am", "are", "was", "were", "be", "been", "have", "has", "had", "do", "does", "did", "will", "would", "can", "could", "should", "there", "here", "what", "when", "where", "who", "how", "not", "no", "very", "just", "really", "please", "yes", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]);
// 韩文常见助动词搭配的词尾(去掉最后一个字,好接上 -요/-어/-아요 这些口语尾巴)。
const KO_TAILS = ["수 있다", "수 없다", "것 같다", "고 있다", "게 되다", "기로 하다", "해야 한다", "고 싶다", "아 보다", "어 보다", "아 주다", "어 주다", "ㄹ 수 있다", "을 것이다", "를 것이다", "고 나다", "지 않다", "지 말다", "아야 한다", "어야 한다"];

export function localPhrasesForLine(text, lang) {
  const source = String(text || "");
  if (!source.trim()) return [];
  const found = [];
  const push = (start, end) => {
    if (end <= start) return;
    const phrase = source.slice(start, end).replace(/[.,!?。！？…]+$/g, "").trim();
    if (phrase) found.push({ start, end, text: phrase });
  };
  if (lang === "ko") {
    // 어절(空格断开的词块)带下标,方便按位置取短语。
    const tokens = [...source.matchAll(/[^\s]+/g)].map((m) => ({ word: m[0], start: m.index, end: m.index + m[0].length }));
    for (const tail of KO_TAILS) {
      const stem = tail.slice(0, -1);
      let at = source.indexOf(stem);
      while (at >= 0) {
        const j = tokens.findIndex((t) => at >= t.start && at < t.end);
        if (j >= 0) {
          const from = j >= 1 ? tokens[j - 1].start : tokens[j].start;
          const to = tokens[Math.min(j + 1, tokens.length - 1)].end;
          push(from, to);
        }
        at = source.indexOf(stem, at + 1);
      }
    }
    if (!found.length) {
      const longest = tokens
        .map((t) => t.word.replace(/[.,!?。！？…]+$/g, ""))
        .reduce((best, word) => (word.length > best.length ? word : best), "");
      if (longest) found.push({ start: 0, end: 0, text: longest });
    }
  } else {
    const tokens = [...source.matchAll(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)].map((m) => ({ word: m[0], lower: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length }));
    const content = (t) => t && !EN_STOP.has(t.lower) && !EN_PREPS_3.has(t.lower) && !EN_PARTICLES.has(t.lower);
    for (let i = 0; i < tokens.length; i++) {
      const a = tokens[i];
      const b = tokens[i + 1];
      const c = tokens[i + 2];
      // 3 词:(实词 + 实词/小品词 + 介词),如 make room for、look forward to。
      if (a && b && c && content(a) && (content(b) || EN_PARTICLES.has(b.lower)) && EN_PREPS_3.has(c.lower)) push(a.start, c.end);
      // 3 词:(实词 + 介词 + 实词),如 cup of tea、lot of time。
      if (a && b && c && content(a) && EN_PREPS.has(b.lower) && content(c)) push(a.start, c.end);
      // 2 词:实词 + 小品词,如 wake up;实词 + of/for,如 kind of。
      if (a && b && content(a) && (EN_PARTICLES.has(b.lower) || b.lower === "of" || b.lower === "for")) push(a.start, b.end);
    }
    if (!found.length) {
      const best = tokens.filter(content).reduce((m, t) => (t.word.length > (m?.word.length || 0) ? t : m), null)
        || tokens.reduce((m, t) => (t.word.length > (m?.word.length || 0) ? t : m), null);
      if (best) push(best.start, best.end);
    }
  }
  // 最长的先占,重叠的让开,每句最多 3 个。
  found.sort((x, y) => (y.end - y.start) - (x.end - x.start) || x.start - y.start);
  const picked = [];
  for (const cand of found) {
    if (picked.length >= 3) break;
    if (picked.some((p) => cand.start < p.end && p.start < cand.end)) continue;
    picked.push(cand);
  }
  return picked.map((p) => ({ text: p.text, meaning: "" }));
}

// AI 挑短语失败时的本地兜底:先用已经缓存的预习词(做过预习那步就有,
// 带真意思);还没有短语的句子,用句子本身的本地模式补一条,保证每句都有线画。
// 预习词没做过、AI 那次没取到,也不至于整段光秃秃。
export function fallbackPhrases(pieceId, lines, lang) {
  const out = {};
  for (const [seg, group] of getSegments(pieceId, lines).entries()) {
    const words = getPreviewWords(pieceId, seg);
    if (!words?.length) continue;
    for (const idx of group) {
      const text = lines[idx]?.text || "";
      if (!text) continue;
      const lower = lang === "ko" ? text : text.toLowerCase();
      for (const w of words) {
        const needle = String(w.word || "").trim();
        if (!needle) continue;
        const at = lang === "ko" ? text.indexOf(needle) : lower.indexOf(needle.toLowerCase());
        if (at < 0) continue;
        out[idx] = out[idx] || [];
        if (out[idx].length >= 3) break;
        if (out[idx].some((p) => p.text === needle)) continue;
        out[idx].push({ text: needle, meaning: w.meaning || w.def || "" });
      }
    }
  }
  for (let idx = 0; idx < (lines || []).length; idx++) {
    if (out[idx]?.length) continue;
    const local = localPhrasesForLine(lines[idx]?.text || "", lang);
    if (local.length) out[idx] = local.slice(0, 3);
  }
  return out;
}

// 只比短语本身(去掉 at / fallback 这些存放标记),兜底没变就不重画。
function samePhrases(a, b) {
  const strip = (entry) => {
    if (!entry) return null;
    const out = {};
    for (const [k, v] of Object.entries(entry)) {
      if (k === "at" || k === "fallback") continue;
      out[k] = v;
    }
    return out;
  };
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}

// AI 漏挑的句子,用本地兜底补上,保证每句都有线画。
export function fillMissingPhrases(pieceId, parsed, lines, lang) {
  const out = { ...(parsed || {}) };
  const fallback = fallbackPhrases(pieceId, lines, lang);
  for (const [key, value] of Object.entries(fallback)) {
    if (!out[key]?.length) out[key] = value;
  }
  return out;
}

// 词组还没 AI 挑好(没有,或者只有本地兜底):20 秒后自动再试一次 AI。
export function phrasesNeedRetry(pieceId) {
  const entry = state.listenPhrases?.[pieceId];
  return !entry || !!entry.fallback;
}

const phrasesInFlight = new Set();

export async function ensurePhrases(pieceId, lines, lang) {
  if (typeof document === "undefined" || !(lines || []).length) return false;
  const existing = state.listenPhrases?.[pieceId];
  // AI 挑好的结果不再重跑;本地兜底的下次打开还可以再试一次 AI。
  // 失败不再整会话锁死:每打开一次页面就重试一次。
  if (existing && !existing.fallback) {
    // 旧版存下来的 AI 结果可能只覆盖了部分句子(比如只第 1 句):别直接
    // 跳过,用本地兜底把缺的句子补上再存回去,这一页就能全画上线。
    // 补完就是完整的了,下次打开不再重跑 AI。
    const topped = fillMissingPhrases(pieceId, existing, lines, lang);
    if (!samePhrases(existing, topped)) {
      state.listenPhrases[pieceId] = { ...topped, at: Date.now() };
      save();
      return true;
    }
    return false;
  }
  if (phrasesInFlight.has(pieceId)) return false;
  phrasesInFlight.add(pieceId);
  try {
    const answer = await askAI(phrasesPrompt(lang, lines), 1200);
    const parsed = parsePhrases(answer, lines.length);
    if (!parsed) throw new Error("phrases parse failed");
    state.listenPhrases[pieceId] = { ...fillMissingPhrases(pieceId, parsed, lines, lang), at: Date.now() };
    save();
    return true;
  } catch (error) {
    // AI 这次没取到:控制台留一句原因,好排查;页面上照样用本地兜底画线。
    if (typeof console !== "undefined") console.warn("[phrases] AI pass failed for", pieceId, error?.message || error);
    const fallback = fallbackPhrases(pieceId, lines, lang);
    if (Object.keys(fallback).length && !samePhrases(existing, fallback)) {
      state.listenPhrases[pieceId] = { ...fallback, fallback: true, at: Date.now() };
      save();
      return true;
    }
    return false;
  } finally {
    phrasesInFlight.delete(pieceId);
  }
}

// ---- 复述 ----

export const RETELL_OPENER = "先说一件你还记得的。想不起来就说「不记得了」。";

export function retellPrompt(lang, segmentText, history) {
  const langName = lang === "ko" ? "韩语" : "英语";
  const past = (history || [])
    .slice(-8)
    .map((item) => `${item.role === "user" ? "学习者" : "小源"}:${item.text}`)
    .join("\n");
  return `你是小源,正在陪学习者复述一段刚听过的${langName}。这段讲的是:\n${segmentText}\n学习者会试着用自己的话复述。你要:先肯定他说对的部分,再温和地补上他漏掉的关键信息,最后问一个小问题引他继续说。每次只回 1 到 3 句,用${langName}说,下一行以"中文:"写出翻译。不要讲课,不要一次说太多。\n对话:\n${past}`;
}

// ---- 录音(跟读回听,只留在浏览器里,不上传) ----

export function recordSupported() {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

export async function startRecording() {
  if (!recordSupported()) throw new Error("这个浏览器不能录音。请改用电脑上的 Chrome 或 Edge。");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    throw new Error("麦克风被拒绝了。请点地址栏旁的锁定图标,把麦克风改为允许,然后再试。");
  }
  const chunks = [];
  const recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (event) => {
    if (event.data?.size) chunks.push(event.data);
  };
  recorder.start();
  return {
    stop() {
      return new Promise((resolve) => {
        recorder.onstop = () => {
          stream.getTracks().forEach((track) => track.stop());
          resolve(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
        };
        try {
          recorder.stop();
        } catch {
          resolve(new Blob(chunks, { type: "audio/webm" }));
        }
      });
    },
  };
}

// ---- 后台补齐(在 main.js hydrate 里调) ----

// 当前在听力页时,补齐这一段的分段和预习词。返回 true 表示缓存变了,
// 调用方重画一次即可;缓存没变就返回 false,不会循环重画。
// ---- 中文翻译自动补 ----
// 打开一段材料时,缺中文的行在后台用 AI 补齐,存进 state.edits,下次直接看,
// 用户不用点任何按钮。每段只补一遍:补完就有了;一次全失败的,本会话不再试
// (刷新页面会再试一次)。只翻缺的行,已有的不动。
const translating = new Set();
const translateFailed = new Set();

export async function ensureTranslations(pieceId, lines, lang) {
  if (typeof document === "undefined" || !(lines || []).length) return false;
  if (translating.has(pieceId) || translateFailed.has(pieceId)) return false;
  const missing = lines.filter((line) => !(line.zh || "").trim() && (line.text || "").trim());
  if (!missing.length) return false;
  // 先把原文拷一份进 state.edits 再翻,别动原稿。
  if (!state.edits[pieceId]) state.edits[pieceId] = lines.map((line) => ({ ...line }));
  const editable = state.edits[pieceId];
  translating.add(pieceId);
  try {
    // 每批翻完就地改一句数字,不用整页重画(重画会打断正在读的句子和滚动位置)。
    // 只改当前这段的提示(data-id 对得上才改),免得用户中途切了材料改错地方。
    const result = await translateLines(editable, lang, () => {
      if (typeof document === "undefined") return;
      const el = document.querySelector(".translate-note");
      if (!el || el.dataset?.id !== pieceId) return;
      const st = translationStatus(pieceId, editable);
      el.textContent = `正在翻译中，已翻译 ${st.translated}/${st.total} 句`;
    });
    if (result.translated > 0) {
      save();
      return true;
    }
    translateFailed.add(pieceId);
    return false;
  } catch {
    translateFailed.add(pieceId);
    return false;
  } finally {
    translating.delete(pieceId);
  }
}

// 转录页看翻译状态:还缺几句、正在补、还是补失败了;已翻译/总数给那句
// “正在翻译中，已翻译 X/Y 句”用。total 只算有原文的句子(空行不算句),
// translated + missing = total,和以前 missing 的算法一致。
export function translationStatus(pieceId, lines) {
  const textLines = (lines || []).filter((line) => (line.text || "").trim());
  const translated = textLines.filter((line) => (line.zh || "").trim()).length;
  return { missing: textLines.length - translated, translated, total: textLines.length, working: translating.has(pieceId), failed: translateFailed.has(pieceId) };
}

export function clearTranslationFailure(pieceId) {
  translateFailed.delete(pieceId);
}

// 换页就清掉所有失败标记,下次打开这段再试一次(失败不再整会话锁死)。
export function clearTranslationFailures() {
  translateFailed.clear();
}

// 手动重试:先清掉失败标记,再跑一遍自动补翻译。
export async function retryTranslations(pieceId, lines, lang) {
  clearTranslationFailure(pieceId);
  return ensureTranslations(pieceId, lines, lang);
}

export async function ensureListenFlow() {
  if (typeof document === "undefined" || typeof location === "undefined") return false;
  const parts = (location.hash || "").replace(/^#/, "").split("?")[0].split("/").filter(Boolean);
  if (parts[0] !== "listen" || !parts[1]) return false;
  // tab 就在地址里(parts[2]),别用外面没声明的变量:之前这里直接读了
  // 一个不存在的 tab,整个后台补齐(翻译/画线/分段/预习词)一打开就报错
  // 停掉,单元测试里 document 不存在又走不到这行,所以一直没被发现。
  const tab = parts[2] || "transcript";
  const piece = pieceById(parts[1]) || state.imports.find((item) => item.id === parts[1]);
  if (!piece) return false;
  const lines = state.edits[piece.id] || piece.lines || [];
  let changed = false;
  // 转录和练习页:缺中文就后台自动补(编辑页不补,免得改着改着重画)。
  const wasTranslationFailed = translateFailed.has(piece.id);
  if ((tab === "transcript" || tab === "practice") && (await ensureTranslations(piece.id, lines, piece.lang || "en"))) changed = true;
  // 补翻译失败了也要重画一次,好让“翻译没取到，点一下重试”露出来。
  if (translateFailed.has(piece.id) && !wasTranslationFailed) changed = true;
  // 词组画线也是后台一次挑完,挑好重画,转录和精听里的重点短语就画上彩线了。
  if (tab === "transcript" || tab === "practice") {
    if (await ensurePhrases(piece.id, lines, piece.lang || "en")) changed = true;
  }
  if (await ensureSegments(piece.id, lines, piece.lang || "en")) changed = true;
  if (tab === "practice") {
    const params = new URLSearchParams((location.hash || "").split("?")[1] || "");
    const seg = Math.max(0, Number(params.get("seg") || 0));
    const step = Math.max(0, Number(params.get("step") || 0));
    if (step === 0) {
      const segments = getSegments(piece.id, lines);
      const segLines = (segments[seg] || []).map((i) => lines[i]).filter(Boolean);
      if (segLines.length && (await ensurePreviewWords(piece.id, seg, segLines, piece.lang || "en"))) changed = true;
    }
  }
  return changed;
}

// 听力页的练习完成逻辑(供 dispatch 用):记下这一步,决定下一步去哪。
export function nextPracticeStep(prog, seg, step, segTotal) {
  markPracticeStep(prog, seg, step);
  if (step < 3) return { tab: "practice", seg, step: step + 1, done: false };
  if (seg < segTotal - 1) return { tab: "practice", seg: seg + 1, step: 0, done: false };
  const allDone = Array.from({ length: segTotal }, (_, i) => segmentDone(prog, i)).every(Boolean);
  return { tab: "practice", seg, step, done: allDone };
}
