// Match a grammar pattern's title against a day's dialogue lines, so the
// grammar card can quote the lines where the pattern actually appears.
//
// Precision first: an ending only counts when the character after it is a
// space, the end of the line, or sentence-ending punctuation (a single
// syllable ending needs a space or end of line). That keeps a short
// particle like 만 from matching inside another word (만나요), and a bare
// past marker like 았 from matching inside 갔어요.
import { esc } from "./util.js";

// Hangul final (jongseong) index of each consonant jamo.
const FINAL_INDEX = {
  "ㄱ": 1, "ㄲ": 2, "ㄳ": 3, "ㄴ": 4, "ㄵ": 5, "ㄶ": 6, "ㄷ": 7, "ㄹ": 8,
  "ㄺ": 9, "ㄻ": 10, "ㄼ": 11, "ㄽ": 12, "ㄾ": 13, "ㄿ": 14, "ㅀ": 15,
  "ㅁ": 16, "ㅂ": 17, "ㅄ": 18, "ㅅ": 19, "ㅆ": 20, "ㅇ": 21, "ㅈ": 22,
  "ㅊ": 23, "ㅋ": 24, "ㅌ": 25, "ㅍ": 26, "ㅎ": 27,
};

// Fuse a no-final syllable with a following bare jamo: 으 + ㄹ -> 을.
// Without this, (으)ㄹ expands to the never-occurring string "으ㄹ".
function fuseSyllable(syl, jamo) {
  const finalIndex = FINAL_INDEX[jamo];
  if (!finalIndex) return null;
  const code = syl.charCodeAt(0) - 0xac00;
  if (code < 0 || code >= 11172 || code % 28 !== 0) return null;
  return String.fromCharCode(0xac00 + code + finalIndex);
}

// Expand one parenthesised group: (a/b) -> a, b ; (x) -> x, "".
function expandParens(form) {
  const m = form.match(/\(([^()]*)\)/);
  if (!m) return [form];
  const before = form.slice(0, m.index);
  const after = form.slice(m.index + m[0].length);
  const options = m[1].includes("/") ? m[1].split("/") : [m[1], ""];
  const out = [];
  for (const opt of options) {
    // A vowel option followed by a bare jamo fuses: (으)ㄹ -> 을 / ㄹ.
    if (opt && FINAL_INDEX[after[0]]) {
      const fused = fuseSyllable(opt[opt.length - 1], after[0]);
      if (fused) {
        for (const rest of expandParens(before + opt.slice(0, -1) + fused + after.slice(1))) out.push(rest);
        continue;
      }
    }
    for (const rest of expandParens(before + opt + after)) out.push(rest);
  }
  return out;
}

// Expand one bare slash: it alternates the runs around it and the rest of
// the form is shared, e.g. "아/어 가지고" -> "아 가지고", "어 가지고".
function expandSlash(form) {
  const idx = form.indexOf("/");
  if (idx === -1) return [form];
  const before = form.slice(0, idx);
  const after = form.slice(idx + 1);
  const leftRun = (before.match(/(\S+)$/) || [""])[0];
  const rightRun = (after.match(/^(\S+)/) || [""])[0];
  const prefix = before.slice(0, before.length - leftRun.length);
  const suffix = after.slice(rightRun.length);
  const out = [];
  for (const mid of [leftRun, rightRun]) {
    for (const rest of expandSlash(prefix + mid + suffix)) out.push(rest);
  }
  return out;
}

function cleanEnding(end) {
  return end
    .replace(/N/g, "")
    .replace(/-/g, "")
    .replace(/\s+/g, " ")
    .replace(/[?.!…。]+$/, "")
    .trim();
}

// All matchable endings of a grammar title, longest first.
export function grammarEndings(title) {
  const base = String(title || "")
    .trim()
    .replace(/^[-\u2013\u2014]+/, "");
  const out = new Set();
  for (const form of base.split(/\s+\/\s+/)) {
    for (const noParen of expandParens(form)) {
      for (const expanded of expandSlash(noParen)) {
        const end = cleanEnding(expanded);
        if (end && !/^\s*$/.test(end)) out.add(end);
        // Dialogue uses the polite form, not the dictionary form: 싶다
        // appears as 싶어요, 같다 as 같아요, 가다 as 가요.
        if (end.endsWith("다") && end.length > 1) {
          const stem = end.slice(0, -1);
          for (const tail of ["어요", "아요", "요"]) out.add(stem + tail);
        }
      }
    }
  }
  return [...out].sort((a, b) => b.length - a.length);
}

// The jamo for a Hangul final (jongseong) index, the reverse of FINAL_INDEX.
const FINAL_JAMO = Object.fromEntries(Object.entries(FINAL_INDEX).map(([jamo, index]) => [index, jamo]));

function matchAt(text, ending, at) {
  const next = text[at + ending.length];
  if (next === undefined) return true;
  if (/\s/.test(next)) return true;
  // A one-syllable ending needs a space or end of line; longer endings may
  // also end at sentence punctuation.
  if (ending.length >= 2 && /[?.!…。,;]/.test(next)) return true;
  // 았/었/겠 are past/future markers only, so a following 어/아 is the same
  // verb form (갔어요, 가겠어요), not another word.
  if ((ending === "았" || ending === "었" || ending === "겠") && (next === "어" || next === "아")) return true;
  return false;
}

function findEnding(text, ending) {
  let at = text.indexOf(ending);
  while (at !== -1) {
    if (matchAt(text, ending, at)) return at;
    at = text.indexOf(ending, at + 1);
  }
  return -1;
}

// An ending starting with a bare jamo (ㄹ까, ㄴ데) never occurs literally in
// composed text: the jamo lives as the final of the preceding syllable
// (드릴까요 = 드리 + ㄹ + 까요, the ㄹ inside 릴). Match a syllable whose
// final is that jamo, followed by the rest of the ending.
function findJamoEnding(text, ending) {
  const rest = ending.slice(1);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i) - 0xac00;
    if (code < 0 || code >= 11172) continue;
    const final = code % 28;
    if (final === 0 || FINAL_JAMO[final] !== ending[0]) continue;
    if (!text.startsWith(rest, i + 1)) continue;
    const endPos = i + 1 + rest.length;
    const next = text[endPos];
    if (next === undefined || /\s/.test(next) || /[?.!…。,;]/.test(next)) {
      return { at: i, length: endPos - i };
    }
  }
  return null;
}

// Find one ending in a line: { at, length } of the matched surface, or null.
// A bare jamo alone (ㄹ, ㄴ) is too imprecise to match on its own.
export function findMatch(text, ending) {
  if (FINAL_INDEX[ending[0]]) {
    if (ending.length === 1) return null;
    return findJamoEnding(text, ending);
  }
  const at = findEnding(text, ending);
  return at === -1 ? null : { at, length: ending.length };
}

// Dialogue lines using the pattern, up to 3, in order. Each hit carries the
// longest matching ending and where it starts, for highlighting.
export function matchDialogueLines(title, lines) {
  const endings = grammarEndings(title);
  const out = [];
  for (let index = 0; index < (lines || []).length; index++) {
    const line = lines[index] || {};
    const text = line.text || "";
    for (const ending of endings) {
      const match = findMatch(text, ending);
      if (match) {
        out.push({ index, speaker: line.speaker || "", text, zh: line.zh || "", ending, at: match.at, length: match.length });
        break;
      }
    }
    if (out.length >= 3) break;
  }
  return out;
}

// Escape a line and highlight the matched surface.
export function highlightEnding(text, hit) {
  const safe = esc(text);
  const at = hit?.at;
  const length = hit?.length;
  if (at === undefined || !length || at < 0 || at + length > safe.length) return safe;
  return `${safe.slice(0, at)}<b class="grammar-ex-hl">${safe.slice(at, at + length)}</b>${safe.slice(at + length)}`;
}
