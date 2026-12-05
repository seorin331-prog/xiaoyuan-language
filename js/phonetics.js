const CHO = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
const JUNG = ["ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ", "ㅙ", "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ", "ㅣ"];
const JONG = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];

const NASAL_TO_NG = new Set(["ㄱ", "ㄲ", "ㅋ", "ㄳ", "ㄺ"]);
const NASAL_TO_N = new Set(["ㄷ", "ㅅ", "ㅆ", "ㅈ", "ㅊ", "ㅌ", "ㅎ"]);
const NASAL_TO_M = new Set(["ㅂ", "ㅍ", "ㅄ"]);
const TENSE_JONG = new Set(["ㄱ", "ㄲ", "ㄳ", "ㄷ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ"]);
const TENSE_CHO = new Set(["ㄱ", "ㄷ", "ㅂ", "ㅅ", "ㅈ"]);

const KO_MANUAL = [
  { phrase: "같이", surface: "가치", kind: "腭化", rule: "收音 ㄷ 或 ㅌ 后面接 이 时，会读成 지 或 치。", why: "같 的收音是 ㅌ，后面的 이 把它拉成 치。", example: "같이 가요 听起来像 가치 가요。", detail: true },
  { phrase: "맛있어요", surface: "마시써요", kind: "连音", rule: "ㅅ 收音先连到后面的元音，紧挨着的 ㅅ 还会变紧。", why: "맛있어요 在句子里通常一整块读成 마시써요。", example: "국이 맛있어요。", detail: true },
  { phrase: "없어요", surface: "업써요", kind: "紧音化", rule: "없 的复合收音连过去以后，后面的 ㅅ 读成紧音。", why: "없어요 不要拆成两个清楚的 ㅅ。", example: "시간이 없어요。", detail: true },
  { phrase: "한국어", surface: "한구거", kind: "连音", rule: "收音碰到后面以 ㅇ 开头的音节，会挪到下一个音节开头。", why: "국 的 ㄱ 跑到 어 前面，所以听到 구거。", example: "한국어를 공부해요。", detail: true },
];

const EN_MANUAL = [
  { phrase: "want to", kind: "弱读", rule: "to 在 want 后面通常弱读成 /tə/，快的时候更轻，但不要求说成 wanna。", why: "先认出 want，再听一个很轻的 to。", example: "I want to sit by the window.", detail: true },
  { phrase: "going to", kind: "缩读", rule: "going to 表打算时，to 会变轻，going 的 g 也可能含糊。", why: "听到这个组合，先判断是不是“打算”。", example: "I am going to call her.", detail: true },
  { phrase: "kind of", kind: "缩读", rule: "of 弱读，kind of 常常黏成一块。", why: "它多半是在缓和语气，不是在说“种类”。", example: "It is kind of spicy.", detail: true },
  { phrase: "a lot of", kind: "弱读", rule: "of 读得很轻，lot 带着重音。", why: "重音在 lot，of 只是轻轻带过。", example: "We have a lot of time.", detail: true },
  { phrase: "have to", kind: "弱读", rule: "have to 表示必须时，have 里的 v 常听成 /f/。", why: "这是义务，不是“拥有”。", example: "I have to leave now.", detail: true },
  { phrase: "cup of", kind: "连读", rule: "cup 末尾的 /p/ 会连向 of 的元音，of 本身也弱。", why: "听起来像一杯，而不是两个分开的词。", example: "A cup of tea, please.", detail: true },
  { phrase: "next to", kind: "失去爆破", rule: "next 的 /t/ 在 to 前面常常不完整爆破。", why: "舌头放到 /t/ 就放下，不要把两个 t 都读得很满。", example: "The café is next to the station.", detail: true },
];

const WEAK = new Set(["to", "of", "and", "can", "you", "for", "a", "the", "have", "was", "are", "or", "them", "your"]);
const FLAP = new Set(["water", "better", "little", "city", "party", "pretty"]);

export function decompose(ch) {
  const code = ch.codePointAt(0) - 0xac00;
  if (code < 0 || code > 11171) return null;
  return {
    cho: CHO[Math.floor(code / 588)],
    jung: JUNG[Math.floor((code % 588) / 28)],
    jong: JONG[code % 28],
  };
}

function syllables(text) {
  const out = [];
  for (let i = 0; i < text.length; i++) {
    const part = decompose(text[i]);
    if (part) out.push({ index: i, ch: text[i], ...part });
  }
  return out;
}

function makeLink(partial) {
  return {
    kind: partial.kind,
    phrase: partial.phrase,
    surface: partial.surface || partial.phrase,
    rule: partial.rule,
    why: partial.why || partial.rule,
    example: partial.example,
    slow: partial.slow || partial.phrase,
    fast: partial.fast || partial.surface || partial.phrase,
    detail: Boolean(partial.detail),
    start: partial.start ?? 0,
    end: partial.end ?? 0,
  };
}

function covered(start, end, ranges) {
  return ranges.some((range) => start < range.end && end > range.start);
}

export function annotate(text, lang, extra = []) {
  const source = String(text || "");
  if (!source.trim()) return [];
  return lang === "ko" ? annotateKorean(source, extra) : annotateEnglish(source, extra);
}

function annotateKorean(text, extra) {
  const links = [];
  const ranges = [];
  const manuals = [...extra, ...KO_MANUAL];
  manuals.forEach((item) => {
    if (!item?.phrase) return;
    const start = text.indexOf(item.phrase);
    if (start < 0 || covered(start, start + item.phrase.length, ranges)) return;
    const end = start + item.phrase.length;
    ranges.push({ start, end });
    links.push(makeLink({ ...item, start, end, slow: item.slow || item.phrase, fast: item.fast || item.surface || item.phrase }));
  });
  const pieces = syllables(text);
  const seen = new Set();
  for (let i = 0; i < pieces.length - 1; i++) {
    const cur = pieces[i];
    const next = pieces[i + 1];
    if (!cur.jong || covered(cur.index, next.index + 1, ranges)) continue;
    let found = null;
    if ((cur.jong === "ㄷ" || cur.jong === "ㅌ") && next.cho === "ㅇ" && next.jung === "ㅣ") {
      found = { kind: "腭化", rule: "ㄷ/ㅌ 收音遇到 이，读音变成 지/치。", why: `${cur.ch}${next.ch} 的收音被后面的 이 拉向腭部。`, detail: true };
    } else if ((next.cho === "ㄴ" || next.cho === "ㅁ") && (NASAL_TO_NG.has(cur.jong) || NASAL_TO_N.has(cur.jong) || NASAL_TO_M.has(cur.jong))) {
      const surface = NASAL_TO_NG.has(cur.jong) ? "ㅇ" : NASAL_TO_M.has(cur.jong) ? "ㅁ" : "ㄴ";
      found = { kind: "鼻音化", rule: `塞音收音碰到 ㄴ/ㅁ 时，改读成鼻音 ${surface}。`, why: `${cur.ch} 的收音在 ${next.ch} 前面要让气流从鼻子出来。`, detail: !seen.has("鼻音化") };
    } else if ((cur.jong === "ㄴ" && next.cho === "ㄹ") || (cur.jong === "ㄹ" && next.cho === "ㄴ")) {
      found = { kind: "流音化", rule: "ㄴ 和 ㄹ 碰到一起，前面的音也读成 ㄹ。", why: `${cur.ch}${next.ch} 这一对会读成两个连着的 ㄹ。`, detail: !seen.has("流音化") };
    } else if (TENSE_JONG.has(cur.jong) && TENSE_CHO.has(next.cho)) {
      found = { kind: "紧音化", rule: "某些收音后面的 ㄱㄷㅂㅅㅈ 会读成紧音。", why: `${cur.ch} 收住以后，${next.ch} 的声母变得更紧。`, detail: !seen.has("紧音化") };
    } else if (next.cho === "ㅇ") {
      found = { kind: "连音", rule: "收音遇到以 ㅇ 开头的音节，会移到下一个音节的开头。", why: `${cur.ch} 的收音 ${cur.jong} 连到 ${next.ch}，中间不要停。`, detail: !seen.has("连音") };
    }
    if (!found) continue;
    seen.add(found.kind);
    const phrase = text.slice(cur.index, next.index + 1);
    links.push(makeLink({
      ...found,
      phrase,
      surface: found.kind === "连音" ? `${phrase}（${cur.jong} 连过去）` : phrase,
      example: `${phrase} 可以再放进一句短句里听一次。`,
      slow: `${cur.ch} ${next.ch}`,
      fast: phrase,
      start: cur.index,
      end: next.index + 1,
    }));
  }
  return links;
}

function annotateEnglish(text, extra) {
  const links = [];
  const ranges = [];
  const manuals = [...extra, ...EN_MANUAL];
  const lower = text.toLowerCase();
  manuals.forEach((item) => {
    if (!item?.phrase) return;
    const start = lower.indexOf(item.phrase.toLowerCase());
    if (start < 0 || covered(start, start + item.phrase.length, ranges)) return;
    const end = start + item.phrase.length;
    const phrase = text.slice(start, end);
    ranges.push({ start, end });
    links.push(makeLink({
      ...item,
      phrase,
      start,
      end,
      slow: item.slow || phrase.replace(/\s+/g, ", "),
      fast: item.fast || phrase,
      example: item.example || phrase,
    }));
  });
  const wordRe = /[A-Za-z]+(?:['’-][A-Za-z]+)?/g;
  const words = [...text.matchAll(wordRe)];
  const seen = new Set();
  for (let i = 0; i < words.length; i++) {
    const word = words[i][0];
    const start = words[i].index;
    const end = start + word.length;
    const key = word.toLowerCase();
    if (FLAP.has(key) && !covered(start, end, ranges)) {
      ranges.push({ start, end });
      links.push(makeLink({
        kind: "闪音",
        phrase: word,
        surface: `${word} 里的 t 在美音中常闪成接近 d 的轻音`,
        rule: "元音中间的 /t/ 在美音里常常变成很轻的闪音。",
        why: `${word} 不要把中间的 t 读成清楚的爆破。`,
        example: `Listen again: ${word}.`,
        slow: word,
        fast: word,
        detail: !seen.has("闪音"),
        start,
        end,
      }));
      seen.add("闪音");
    }
    if (WEAK.has(key) && !covered(start, end, ranges)) {
      const detail = !seen.has(key) && (key === "to" || key === "you" || key === "can");
      ranges.push({ start, end });
      links.push(makeLink({
        kind: "弱读",
        phrase: word,
        surface: `${word} 轻读`,
        rule: "功能词在句子里通常不重读，元音会变短、变轻。",
        why: `${word} 在这句里是垫词，把重音留给实词。`,
        example: `Say the sentence again and let ${word} stay light.`,
        slow: word,
        fast: word,
        detail,
        start,
        end,
      }));
      seen.add(key);
    }
    const next = words[i + 1];
    if (!next) continue;
    const between = text.slice(end, next.index);
    if (!/^\s+$/.test(between)) continue;
    const pairStart = start;
    const pairEnd = next.index + next[0].length;
    if (covered(pairStart, pairEnd, ranges)) continue;
    const tail = key.at(-1);
    const head = next[0][0].toLowerCase();
    if ("ptkbdg".includes(tail) && /[bcdfghjklmnpqrstvwxyz]/.test(head)) {
      const phrase = text.slice(pairStart, pairEnd);
      ranges.push({ start: pairStart, end: pairEnd });
      links.push(makeLink({
        kind: "失去爆破",
        phrase,
        surface: `${phrase}（前一个塞音收住）`,
        rule: "词尾塞音后面紧接另一个辅音时，往往只做口型、不完整爆破。",
        why: `${word} 的尾音碰到 ${next[0]}，气流会收一下。`,
        example: phrase,
        slow: `${word}, ${next[0]}`,
        fast: phrase,
        detail: !seen.has("失去爆破"),
        start: pairStart,
        end: pairEnd,
      }));
      seen.add("失去爆破");
    } else if (/[bcdfghjklmnpqrstvwxz]/.test(tail) && /[aeiou]/.test(head)) {
      const phrase = text.slice(pairStart, pairEnd);
      ranges.push({ start: pairStart, end: pairEnd });
      links.push(makeLink({
        kind: "连读",
        phrase,
        surface: `${phrase} 连成一串`,
        rule: "前一个词以辅音结束、后一个词以元音开始时，两词会连上。",
        why: `${word} 的尾音直接滑进 ${next[0]}，中间没有停顿。`,
        example: phrase,
        slow: `${word}, ${next[0]}`,
        fast: phrase,
        detail: !seen.has("连读"),
        start: pairStart,
        end: pairEnd,
      }));
      seen.add("连读");
    }
  }
  return links;
}

export function linkComplete(link) {
  return Boolean(link?.kind && link.rule && link.why && link.example && link.slow && link.fast);
}
