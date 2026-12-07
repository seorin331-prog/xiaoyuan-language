import { askAI, fetchEnglishDictionary, grammarExplanationPrompt, grammarGuidePrompt, parseGrammarExplanation, parseGrammarGuide, parsePhraseExplanation, parseWordExplanation, phraseExplanationPrompt, renderGrammarGuide, wordExplanationPrompt } from "./api.js";
import { xiaoyuan } from "./art.js";
import { popSticker } from "./delight.js";
import { speak } from "./audio.js";
import { englishGloss, lessonLines, relatedPhrases } from "./en-gloss.js";
import { lookup, phrasesIn } from "./lexicon.js";
import { addWord, hasWord, save, state } from "./store.js";
import { ui } from "./session.js";
import { detectSpeech, esc, linkify, toast } from "./util.js";
import { formatEtymology, getNewsArticle, newsEtymologyPrompt, parseNewsEtymology } from "./news.js";

export function closeSheet() {
  // 底页关了,它的临时状态(正在看哪句)也要清掉,不然下次在别处点
  // 收藏还会以为底页开着,去刷新一个已经不存在的底页。
  ui.sentenceSheet = null;
  const root = document.getElementById("sheet");
  if (root) root.innerHTML = "";
}

export function openSheet(html) {
  const root = document.getElementById("sheet");
  if (!root) return;
  root.innerHTML = `<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true"><button type="button" class="modal-x" data-act="close-sheet" aria-label="关闭">×</button><span class="sheet-face">${xiaoyuan("happy", "开心")}</span>${html}</div></div>`;
}

export function openQuota() {
  openSheet(`<header class="sheet-head"><h2>朗读额度已用完</h2></header><p>豆包语音合成的免费额度已经用完。本站已停止所有朗读请求，不会继续按量计费。跟读、生词、讲解和其他学习功能仍然可以免费使用。</p>`);
}

// Play the dictionary's native audio; if it fails (the dictionary host
// often refuses the file), fall back to TTS automatically instead of
// leaving the user with a dead button.
export function playAudioUrl(url, fallbackText = "", fallbackLang = "en") {
  const fallback = () => {
    if (fallbackText) speak(fallbackText, fallbackLang, 1);
    else toast("原声音频放不出来，试试朗读。");
  };
  if (!url) return fallback();
  try {
    const audio = new Audio(url);
    audio.play().catch(fallback);
  } catch {
    fallback();
  }
}

export async function openWord(word, lang, sentence = "", zh = "", opts = {}) {
  const known = lookup(word, lang);
  const gloss = lang === "en" ? englishGloss(word) : null;
  const hits = relatedPhrases(sentence, phrasesIn(sentence, lang), word);
  const lines = lessonLines(sentence);
  const escapedWord = String(word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // \b only works for Latin words; Korean (and other non-ASCII) words need
  // a plain substring match or the lesson sentence would never count.
  const wordRe = /[A-Za-z]/.test(word) ? new RegExp(`\\b${escapedWord}\\b`, "i") : new RegExp(escapedWord);
  const other = lines.find((line) => line.text !== sentence && wordRe.test(line.text));
  const localMeaning = known?.zh || known?.meaning || gloss?.zh || "";
  const localExample = known?.example && known.example !== sentence ? known.example : (other?.text || "");
  const localExampleZh = localExample === known?.example ? (known?.exampleZh || "") : (other?.zh || "");
  // detail is rendered, then enriched in place: local lexicon first, then
  // dictionary API (English) and structured AI (both languages).
  const detail = {
    pos: known?.pos || gloss?.pos || "",
    pron: known?.ipa || known?.rom || gloss?.ipa || "",
    meaning: localMeaning,
    examples: [],
    root: "",
    phrases: [],
    sameRoot: [],
    audio: "",
    loading: true,
    error: "",
  };
  if (sentence && wordRe.test(sentence)) detail.examples.push({ text: sentence, zh: zh || "" });
  if (localExample) detail.examples.push({ text: localExample, zh: localExampleZh || "" });
  const saveMeaning = () => detail.meaning || (zh ? `这句里：${zh}` : "");
  const saveExample = () => detail.examples.find((e) => e.text !== sentence)?.text || sentence || "";
  openSheet(`<header class="sheet-head"><h2>${esc(word)}</h2></header><div id="word-body"></div>`);
  const render = () => {
    const body = document.getElementById("word-body");
    if (!body) return;
    const shown = saveMeaning();
    body.innerHTML = `<p class="ipa">${esc([detail.pron, detail.pos].filter(Boolean).join(" · "))}</p>
    ${detail.meaning ? `<p>中文：${esc(detail.meaning)}</p>` : detail.loading ? "<p>正在查这个词的详细解释…</p>" : `<p>中文：${esc(shown || "这句里先看整句的中文。")}</p>`}
    ${detail.ety ? `<p>${esc(detail.ety)}</p>` : ""}
    ${sentence ? `<p>课文原句：${esc(sentence)}${zh ? `<br>${esc(zh)}` : ""}</p>` : ""}
    ${detail.ai ? `<p class="sub">✦ 小源的讲解</p>` : ""}
    ${detail.root ? `<p>词根：${esc(detail.root)}</p>` : ""}
    ${detail.phrases.length ? `<p>常用短语：</p><ul>${detail.phrases.map((item) => `<li><b>${esc(item.text)}</b>${item.zh ? ` — ${esc(item.zh)}` : ""}</li>`).join("")}</ul>` : ""}
    ${detail.sameRoot.length ? `<p>同根词：</p><ul>${detail.sameRoot.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>` : ""}
    ${detail.examples.length ? detail.examples.slice(0, 3).map((e, i) => `<p class="example">例句${i + 1}：${esc(e.text)}${e.zh ? `<br>${esc(e.zh)}` : ""}</p>`).join("") : ""}
    ${known?.collocation ? `<p>搭配：${esc(known.collocation)}</p>` : ""}
    ${hits.length ? `<p>这句里的短语：${hits.map((item) => `${esc(item.word)}（${esc(item.zh || item.meaning || "")}）`).join("、")}</p>` : ""}
    ${detail.error ? `<p class="warn">${esc(detail.error)}</p>` : ""}
    <div class="bar">
      <button type="button" class="secondary" data-act="say" data-text="${esc(word)}" data-lang="${lang}">朗读</button>
      ${detail.audio ? `<button type="button" class="secondary" data-act="play-audio" data-url="${esc(detail.audio)}" data-text="${esc(word)}" data-lang="${esc(lang)}">听原声发音</button>` : ""}
      ${detail.examples.length ? `<button type="button" class="secondary" data-act="say" data-text="${esc(detail.examples.find((e) => e.text !== sentence)?.text || sentence)}" data-lang="${lang}">读例句</button>` : ""}
      ${hasWord(lang, word) ? `<button type="button" class="secondary" data-act="remove-word" data-word="${esc(word)}" data-lang="${lang}">已收藏 · 移除</button>` : `<button type="button" class="primary" data-act="save-word" data-word="${esc(word)}" data-lang="${lang}" data-meaning="${esc(shown)}" data-pos="${esc(detail.pos)}" data-ipa="${esc(detail.pron)}" data-example="${esc(saveExample())}" data-sentence="${esc(sentence)}">加入生词本</button>`}
    </div>`;
  };
  render();
  try {
    let dict = null;
    if (lang === "en" && (!detail.meaning || !detail.pron || detail.examples.length < 2)) {
      dict = await fetchEnglishDictionary(word);
      if (dict) {
        detail.pron = detail.pron || dict.phonetic;
        detail.audio = dict.audio || "";
      }
    }
    // Enrich with AI when the local entry is thin: no Chinese meaning, or
    // fewer than 2 example sentences. Local meaning is never overwritten.
    // Wordbook taps always ask 小源 for an AI explanation.
    if (opts.ai || !detail.meaning || detail.examples.length < 2) {
      const raw = await askAI(wordExplanationPrompt({ word, lang, sentence, zh, dict }), 700);
      const parsed = parseWordExplanation(raw);
      if (parsed.pos) detail.pos = detail.pos || parsed.pos;
      if (parsed.pron) detail.pron = detail.pron || parsed.pron;
      if (parsed.meaning) detail.meaning = detail.meaning || parsed.meaning;
      if (parsed.root) detail.root = parsed.root;
      for (const item of parsed.phrases) {
        if (!detail.phrases.some((p) => p.text === item.text)) detail.phrases.push(item);
      }
      for (const item of parsed.sameRoot) {
        if (!detail.sameRoot.includes(item)) detail.sameRoot.push(item);
      }
      for (const ex of parsed.examples) {
        if (!detail.examples.some((e) => e.text === ex.text)) detail.examples.push(ex);
      }
      if (parsed.meaning || parsed.examples.length) detail.ai = true;
      if (!parsed.meaning && !parsed.examples.length && !detail.meaning) {
        detail.error = "详细解释没查到，先看课文里的意思。";
      }
    }
    // 词源(韩语新闻页才现场问):先看缓存和这篇文章自带的,都没有
    // 就问一次 AI,按词存进 state.newsEtymology,下次点同一个词
    // 直接显示。拿不准的词 AI 会返回固有词,不会编一个来源出来。
    if (lang === "ko") {
      let ety = state.newsEtymology[word] || null;
      const parts = (location.hash || "").replace(/^#/, "").split("?")[0].split("/").filter(Boolean);
      if (!ety && parts[0] === "news" && parts[1]) {
        const art = getNewsArticle(parts[1]);
        ety = art?.words?.find((entry) => entry.word === word)?.ety || null;
        if (!ety) {
          try {
            const raw = await askAI(newsEtymologyPrompt([{ word, sentence }]), 200);
            ety = parseNewsEtymology(raw)[word] || null;
          } catch {
            ety = null;
          }
        }
        if (ety) {
          state.newsEtymology[word] = ety;
          save();
        }
      }
      detail.ety = ety ? formatEtymology(ety) : "";
    }
  } catch (error) {
    if (!detail.meaning) detail.error = error.message || "详细解释没查到，先看课文里的意思。";
  }
  detail.loading = false;
  render();
}

export async function openExplain(line, lang) {
  const speech = lang === "ko" ? (line.speech || detectSpeech(line.text)) : null;
  openSheet(`<header class="sheet-head"><h2>✦ 这句话</h2></header>
    <div class="explain-src"><p class="src">${linkify(line.text, lang, { sentence: line.text, zh: line.zh || "" })}</p>${line.zh ? `<p class="zh">${esc(line.zh)}</p>` : ""}</div>
    <div class="explain-sec"><span class="explain-label">结构</span><p>${esc(line.structure || (lang === "ko" ? "先听句尾，句尾决定对谁说。" : "先找谁做了什么，再看补充的细节。"))}</p></div>
    ${(line.chunks || []).length ? `<h3 class="explain-h">✦ 意群</h3><ul class="explain-chunks">${(line.chunks || []).map((chunk) => `<li><b>${esc(chunk.text)}</b>${chunk.note ? `<span>${esc(chunk.note)}</span>` : ""}</li>`).join("")}</ul>` : `<p class="muted">意群还没拆。点下面“让小源再讲细一点”，会把这句按意群拆开，每个意群都讲意思。</p>`}
    ${line.expression ? `<div class="explain-sec"><span class="explain-label">表达</span><p>${esc(line.expression)}</p></div>` : ""}
    ${speech ? `<div class="explain-sec explain-tone"><span class="explain-label">语气</span><p>${esc(speech.level)} · 对${esc(speech.to)}说。${esc(speech.note)}</p></div>` : ""}
    <div id="explain-more"></div>
    <button type="button" class="primary explain-ai" data-act="ai-explain" data-text="${esc(line.text)}" data-zh="${esc(line.zh || "")}" data-lang="${lang}">⛵ 让小源再讲细一点</button>`);
}

// 字幕设置(听点点式):原文/翻译各是 显示 | 单击显示 | 不显示;
// 翻译与解释语言目前只有简体中文。改完立刻存下来,页面和底页都跟着变。
export function openSubtitleSettings() {
  const cap = state.settings.captions || "show";
  const capZh = state.settings.captionsZh || "show";
  const choice = (key, val, label) => {
    const on = (key === "captions" ? cap : capZh) === val;
    return `<button type="button" class="${on ? "primary" : "secondary"}" data-act="sub-set" data-key="${key}" data-val="${val}">${label}</button>`;
  };
  openSheet(`<header class="sheet-head"><h2>字幕设置</h2></header>
    <h3 class="explain-h">字幕（原文）</h3>
    <div class="bar">${choice("captions", "show", "显示")}${choice("captions", "tap", "单击显示")}${choice("captions", "hide", "不显示")}</div>
    <h3 class="explain-h">翻译（译文与解释）</h3>
    <div class="bar">${choice("captionsZh", "show", "显示")}${choice("captionsZh", "tap", "单击显示")}${choice("captionsZh", "hide", "不显示")}</div>
    <h3 class="explain-h">翻译与解释语言</h3>
    <div class="bar"><button type="button" class="primary" data-act="sub-set" data-key="explainLang" data-val="zh-CN">简体中文</button></div>
    <p class="muted">字幕译文、查词和 AI 解释使用此语言。</p>
    <p class="muted">“单击显示”是点一下那句才露出来，点的时候还会读那句。</p>`);
}

// 画线短语的 AI 讲解区:这句里的意思 + 用法 + 例句。意思跟上面那行
// 短释义重复就不单列,只讲用法和例句。
function renderPhraseExplain(ex, shownMeaning) {
  const parts = [];
  if (ex.meaning && ex.meaning !== shownMeaning) parts.push(`<p>这句里的意思：${esc(ex.meaning)}</p>`);
  if (ex.usage) parts.push(`<p>用法：${esc(ex.usage)}</p>`);
  if (ex.examples?.length) parts.push(ex.examples.slice(0, 2).map((e, i) => `<p class="example">例句${i + 1}：${esc(e.text)}${e.zh ? `<br>${esc(e.zh)}` : ""}</p>`).join(""));
  if (!parts.length) return "";
  return `<p class="sub">✦ 小源的讲解</p>${parts.join("")}`;
}

// 词组画线:点一句里的彩线短语,弹出这个短语的意思 + 读一读 + 加入生词,
// 再加一段小源的 AI 讲解(这句里的意思、用法、例句),按“短语 + 所在句子”
// 存下来,下次点开直接看,不用再等。AI 讲不出来也不影响弹窗:意思和
// 加入生词照常在,讲解区直接留空。
export async function openPhrase({ phrase, meaning, note, lang, sentence = "", zh = "" }) {
  const key = JSON.stringify([phrase, sentence || ""]);
  const cached = state.listenPhraseExplain?.[key];
  openSheet(`<header class="sheet-head"><h2>${esc(phrase)}</h2></header>
    <div class="explain-sec expr-card"><p><b>${esc(phrase)}</b> <button type="button" class="secondary say-mini" data-act="say" data-text="${esc(phrase)}" data-lang="${lang}" aria-label="读这个短语">🔊</button> <button type="button" class="secondary" data-act="save-known" data-word="${esc(phrase)}" data-lang="${lang}" data-meaning="${esc(meaning || "")}">加入生词</button></p><p>${esc(meaning || "小源还没给这个短语写意思,点开这句的 AI 讲解看看。")}</p>${note ? `<p class="muted">${esc(note)}</p>` : ""}</div>
    <div id="phrase-ai">${cached ? renderPhraseExplain(cached, meaning) : `<p class="muted">小源正在讲…</p>`}</div>
    <p class="muted">点“加入生词”就收到生词本里,以后复习能碰到它。</p>`);
  if (cached) return;
  try {
    const raw = await askAI(phraseExplanationPrompt({ phrase, lang, sentence, zh }), 600);
    const parsed = parsePhraseExplanation(raw);
    if (!parsed.meaning && !parsed.usage && !parsed.examples.length) return;
    state.listenPhraseExplain[key] = { meaning: parsed.meaning, usage: parsed.usage, examples: parsed.examples.slice(0, 2) };
    save();
    if (typeof document !== "undefined") {
      const slot = document.getElementById("phrase-ai");
      if (slot) slot.innerHTML = renderPhraseExplain(state.listenPhraseExplain[key], meaning);
    }
  } catch {
    // 讲不出来就留空,弹窗照常用。
    if (typeof document !== "undefined") {
      const slot = document.getElementById("phrase-ai");
      if (slot) slot.innerHTML = "";
    }
  }
}

// 转录页右上角的 ••• 菜单:导出 SRT / 导出 TXT / 重新分段 / 复制全文。
// 都是原来就有的功能,只是换了个地方收起来,点完就合上。
export function openListenMore(piece) {
  openSheet(`<header class="sheet-head"><h2>更多</h2></header>
    <div class="bar">
      <button type="button" class="secondary" data-act="export-srt">导出 SRT</button>
      <button type="button" class="secondary" data-act="export-txt">导出 TXT</button>
      <button type="button" class="secondary" data-act="resegment-listen" data-id="${esc(piece.id)}">重新分段</button>
      <button type="button" class="secondary" data-act="copy-all">复制全文</button>
    </div>
    <p class="muted">导出是这段的双语文字稿；重新分段会让小源按意思再切一次。</p>`);
}

// 精听详情底页(听点点式):快速理解(意群)、重点表达、举一反三、
// 快问快答、句子笔记 + 这段收藏的句子。讲解是 AI 现讲的,第一次
// 打开要等几秒,讲好就按句存下来,下次直接看。
export function openListenSentence(piece, lineIdx) {
  const line = (state.edits[piece.id] || piece.lines || [])[lineIdx];
  if (!line) return;
  const key = `${piece.id}:${lineIdx}`;
  const lang = piece.lang === "ko" ? "ko" : "en";
  const detail = state.listenExplain?.[key] || null;
  const note = state.listenNotes?.[key] || "";
  const fav = !!state.listenFavs?.[key];
  const favs = Object.keys(state.listenFavs || {})
    .filter((k) => k.startsWith(`${piece.id}:`) && state.listenFavs[k] && k !== key)
    .map((k) => Number(k.split(":")[1]))
    .filter((i) => Number.isInteger(i) && (state.edits[piece.id] || piece.lines || [])[i])
    .slice(0, 5);
  const questions = [
    "这句话适合在什么场景用？",
    "再给我几个相似句",
    "这里最值得记的表达是什么？",
  ];
  // 快速理解那条横滑条里被点中的一块,存在 ui.sentenceSheet 里;换一句就归零。
  const chunkIdx = Math.max(0, Math.min(ui.sentenceSheet?.chunk || 0, (detail?.chunks?.length || 1) - 1));
  const chunk = detail?.chunks?.[chunkIdx] || null;
  openSheet(`<header class="sheet-head sentence-head">
    <div class="explain-src"><p class="src">${linkify(line.text, lang, { sentence: line.text, zh: line.zh || "" })}</p>${line.zh ? `<p class="zh">${esc(line.zh)}</p>` : ""}</div>
    <div class="bar">
      <button type="button" class="secondary" data-act="play-line" data-i="${lineIdx}">▶ 读这句</button>
      <button type="button" class="secondary" data-act="fav-line" data-id="${esc(piece.id)}" data-line="${lineIdx}">${fav ? "★ 已收藏" : "☆ 收藏这句"}</button>
    </div>
  </header>
    ${!detail ? `<p class="muted">小源正在想这句怎么讲，等几秒……</p>` : `
    ${detail.chunks?.length ? `<h3 class="explain-h">✦ 快速理解</h3>
    <div class="chunk-strip" role="tablist" aria-label="意群">${detail.chunks.map((c, i) => `<button type="button" role="tab" aria-selected="${i === chunkIdx}" class="chunk-chip${i === chunkIdx ? " active" : ""}" data-act="sentence-chunk" data-i="${i}">${esc(c.text)}</button>`).join("")}</div>
    ${chunk ? `<div class="chunk-card"><p><b>${esc(chunk.text)}</b> · ${esc(chunk.meaning)}</p><p>它在整句里的作用：${esc(chunk.role || "把这块的意思连进整句。")}</p></div>` : ""}` : ""}
    ${detail.expressions?.length ? `<h3 class="explain-h">✦ 重点表达</h3>${detail.expressions.map((item) => `<div class="explain-sec expr-card"><p><b>${esc(item.text)}</b> <button type="button" class="secondary say-mini" data-act="say" data-text="${esc(item.text)}" data-lang="${lang}" aria-label="读这个表达">🔊</button> <button type="button" class="secondary" data-act="save-known" data-word="${esc(item.text)}" data-lang="${lang}" data-meaning="${esc(item.meaning)}">加入生词</button></p><p>${esc(item.meaning)}</p>${item.note ? `<p class="muted">${esc(item.note)}</p>` : ""}</div>`).join("")}` : ""}
    ${detail.parallel ? `<h3 class="explain-h">✦ 举一反三</h3><div class="explain-sec"><p>${linkify(detail.parallel.text, lang, { sentence: detail.parallel.text, zh: detail.parallel.zh || "" })} <button type="button" class="secondary say-mini" data-act="say" data-text="${esc(detail.parallel.text)}" data-lang="${lang}" aria-label="读这句">🔊</button></p>${detail.parallel.zh ? `<p class="muted">${esc(detail.parallel.zh)}</p>` : ""}</div>` : ""}
    <h3 class="explain-h">✦ 快问快答</h3>
    <div class="bar sentence-asks">${questions.map((q) => `<button type="button" class="secondary" data-act="sentence-ask" data-q="${esc(q)}" ${detail.qa?.[q] ? "disabled" : ""}>${esc(q)}</button>`).join("")}<button type="button" class="secondary" data-act="sentence-ask-focus">✎ 自定义</button></div>
    ${questions.filter((q) => detail.qa?.[q]).map((q) => `<div class="explain-sec"><span class="explain-label">${esc(q)}</span><p>${esc(detail.qa[q])}</p></div>`).join("")}
    ${Object.keys(detail.qa || {}).filter((q) => !questions.includes(q)).map((q) => `<div class="explain-sec"><span class="explain-label">${esc(q)}</span><p>${esc(detail.qa[q])}</p></div>`).join("")}
    <div class="sentence-askbar"><input id="sentence-ask-input" placeholder="问小源关于这句的任何问题…"><button type="button" class="primary" data-act="sentence-ask-custom">发送</button></div>
    <p class="muted ask-note">AI 生成，仅供参考</p>`}
    <h3 class="explain-h">✦ 句子笔记</h3>
    <textarea data-act="listen-note" data-id="${esc(piece.id)}" data-line="${lineIdx}" rows="3" placeholder="写一句你自己的理解、联想，或者容易错的地方……">${esc(note)}</textarea>
    <p class="muted">写完点别处就自动存下来了。</p>
    ${favs.length ? `<h3 class="explain-h">✦ 这段收藏的句子</h3><div class="fav-sentences">${favs.map((i) => { const favLine = (state.edits[piece.id] || piece.lines || [])[i]; return `<button type="button" class="fav-sentence" data-act="sentence-detail" data-i="${i}">${esc(favLine.text || "")}</button>`; }).join("")}</div>` : ""}`);
}

// Render an AI explanation as clean sections. The prompt asks for
// 【意群】【结构】【用法】 with no markdown; this also strips any stray
// markdown (#, **, leading dashes) so the sheet never shows raw markup.
function renderExplain(raw) {
  const clean = String(raw || "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*/g, "")
    .replace(/^\s*[-•·]\s+/gm, "");
  const parts = clean.split(/(?=【[^】]{1,12}】)/).map((part) => part.trim()).filter(Boolean);
  const sections = parts.length ? parts : [clean.trim()];
  return sections.map((section) => {
    const head = section.match(/^【([^】]{1,12})】/);
    const title = head ? head[1] : "";
    const body = (head ? section.slice(head[0].length) : section).trim();
    const lines = body.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    if (title === "意群") {
      return `<h3 class="explain-h">✦ 意群</h3><ul class="explain-chunks">${lines.map((line) => {
        const m = line.match(/^(.*?)(?:\s*[—–-]\s*|\s*[:：]\s*)(.+)$/);
        return m ? `<li><b>${esc(m[1].trim())}</b><span>${esc(m[2].trim())}</span></li>` : `<li>${esc(line)}</li>`;
      }).join("")}</ul>`;
    }
    return `<div class="explain-sec">${title ? `<span class="explain-label">${esc(title)}</span>` : ""}${lines.map((line) => `<p>${esc(line)}</p>`).join("")}</div>`;
  }).join("");
}

export async function fillExplain(text, zh, lang) {
  const slot = document.getElementById("explain-more");
  if (!slot) return;
  slot.textContent = "正在讲解…";
  try {
    const answer = await askAI(`用简体中文讲解这句${lang === "ko" ? "韩语" : "英语"}。句子：${text}。已知译文：${zh}。按下面格式返回，不要用 markdown，不要用 #、*、-、加粗符号，每部分另起一行：
【意群】先把句子拆成 2-4 个意群，每行一个，格式：原文 — 中文意思
【结构】一两句话讲清句子结构
【用法】一个用法提醒，不要空话`, 420);
    slot.innerHTML = renderExplain(answer);
  } catch (error) {
    slot.innerHTML = `<span class="warn">${esc(error.message)}</span>`;
  }
}

// Render a parsed grammar explanation (from parseGrammarExplanation) as
// clean sections: when / conjugation / the confusing twin (with its two
// example lines) / new examples / quiz. Falls back to the raw text if the
// AI did not follow the format.
export function renderGrammarExplain(parsed, raw) {
  const hasAnything = parsed && (parsed.when || parsed.attach || parsed.similar || parsed.examples.length || parsed.quiz);
  if (!hasAnything) {
    const clean = String(raw || "").replace(/^#{1,6}\s*/gm, "").replace(/\*\*/g, "").trim();
    return clean ? clean.split(/\n+/).map((line) => `<p>${esc(line.trim())}</p>`).join("") : `<p class="muted">小源这次没讲清楚，换个语法再试试。</p>`;
  }
  const exampleLines = (parsed.examples || []).map(
    (example) => `<li><b>${esc(example.text)}</b>${example.zh ? ` — ${esc(example.zh)}` : ""}</li>`,
  );
  const quiz = parsed.quiz && (parsed.quiz.question || parsed.quiz.options.length)
    ? `<h3>小测一题</h3><p>${esc(parsed.quiz.question)}</p>${parsed.quiz.options.length ? `<ul>${parsed.quiz.options.map((option) => `<li>${esc(option)}</li>`).join("")}</ul>` : ""}${parsed.quiz.answer ? `<p class="muted">答案：${esc(parsed.quiz.answer)}</p>` : ""}`
    : "";
  return `${parsed.when ? `<h3>什么时候用</h3><p>${esc(parsed.when)}</p>` : ""}${parsed.attach ? `<h3>接续变化</h3><p>${esc(parsed.attach)}</p>` : ""}${parsed.similar ? `<h3>容易混的语法</h3><p>${esc(parsed.similar)}</p>` : ""}${exampleLines.length ? `<h3>新例句</h3><ul>${exampleLines.join("")}</ul>` : ""}${quiz}`;
}

export async function fillGrammarExplain(id, button) {
  const slot = button?.closest?.("article")?.querySelector(".grammar-ai-out") || document.getElementById("grammar-ai-out");
  if (!slot) return;
  slot.textContent = "小源正在想怎么讲…";
  try {
    // The card itself carries the entry (the same JSON the usage guide
    // uses), so diary items that never enter the library catalog — e.g.
    // d02-3 -(으)ㄹ까(요) — still work. Only fall back to the library
    // lookup when the card has no usable entry.
    let entry = null;
    try {
      const raw = button?.closest?.("article")?.querySelector(".grammar-guide-box")?.dataset?.guideEntry || "";
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.title) entry = parsed;
    } catch {
      entry = null;
    }
    if (!entry) {
      const { grammarById } = await import("../content/grammar/index.js");
      entry = grammarById(id);
    }
    if (!entry) throw new Error("找不到这条语法。");
    const answer = await askAI(grammarExplanationPrompt(entry), 900);
    slot.innerHTML = renderGrammarExplain(parseGrammarExplanation(answer), answer);
  } catch (error) {
    slot.innerHTML = `<span class="warn">${esc(error.message)}</span>`;
  }
}

// Usage cheat-sheets are generated once per grammar id and cached in
// persisted state. Cards render a loading placeholder when uncached; this
// fills every visible placeholder after a render. Failures fall back to the
// card's own attach text and are not cached, so they retry on next render.
const guideInFlight = new Set();

export function cachedGuide(id) {
  return state.grammarGuides?.[id] || null;
}

function fillGuideSlots(id, html) {
  if (typeof document === "undefined") return;
  document.querySelectorAll("[data-guide-for]").forEach((slot) => {
    if (slot.dataset.guideFor === id) slot.innerHTML = html;
  });
}

export async function ensureGrammarGuides() {
  if (typeof document === "undefined") return;
  const slots = [...document.querySelectorAll("[data-guide-for]")];
  const ids = [...new Set(slots.map((slot) => slot.dataset.guideFor).filter(Boolean))];
  for (const id of ids) {
    if (cachedGuide(id) || guideInFlight.has(id)) continue;
    const slot = slots.find((item) => item.dataset.guideFor === id);
    let entry = null;
    try {
      entry = JSON.parse(slot?.dataset.guideEntry || "");
    } catch {
      entry = null;
    }
    if (!entry?.title) continue;
    guideInFlight.add(id);
    try {
      const answer = await askAI(grammarGuidePrompt(entry), 420);
      const parsed = parseGrammarGuide(answer);
      if (!parsed) throw new Error("小源这次没讲清楚。");
      if (!state.grammarGuides) state.grammarGuides = {};
      state.grammarGuides[id] = parsed;
      save();
      fillGuideSlots(id, renderGrammarGuide(parsed));
    } catch (error) {
      fillGuideSlots(
        id,
        `<p>${esc(entry.attach || "先看上面的说明。")}</p><p class="muted">小源这次没讲出来，下次打开再试试。</p>`,
      );
    } finally {
      guideInFlight.delete(id);
    }
  }
}

export function saveFromSheet(button) {
  addWord({
    word: button.dataset.word,
    lang: button.dataset.lang,
    meaning: button.dataset.meaning,
    pos: button.dataset.pos,
    ipa: button.dataset.ipa,
    example: button.dataset.example,
    sourceSentence: button.dataset.sentence,
    sourceLesson: "点词",
  });
  toast(`「${button.dataset.word}」已收入${button.dataset.lang === "ko" ? "韩语" : "英语"}生词本`);
  popSticker("已收藏");
  closeSheet();
}

export async function playSay(button) {
  await speak(button.dataset.text, button.dataset.lang || state.activeLang, Number(button.dataset.rate || 1));
}
