import { askAI } from "./api.js";
import { xiaoyuan } from "./art.js";
import { popSticker } from "./delight.js";
import { speak } from "./audio.js";
import { englishGloss, lessonLines, relatedPhrases } from "./en-gloss.js";
import { lookup, phrasesIn } from "./lexicon.js";
import { addWord, hasWord, state } from "./store.js";
import { detectSpeech, esc, toast } from "./util.js";

export function closeSheet() {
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

export function openLink(link) {
  if (!link) return;
  const lang = state.activeLang;
  openSheet(`<header class="sheet-head"><h2>${esc(link.kind)} · ${esc(link.phrase)}</h2></header>
    <p>${esc(link.why)}</p>
    <p class="rule">${esc(link.rule)}</p>
    <p class="muted">表面读法：${esc(link.surface || link.fast)}</p>
    <p>再听一个例子：${esc(link.example)}</p>
    <div class="bar">
      <button type="button" class="secondary" data-act="say" data-text="${esc(link.slow)}" data-lang="${lang}" data-rate="0.75">慢速</button>
      <button type="button" class="secondary" data-act="say" data-text="${esc(link.fast)}" data-lang="${lang}" data-rate="1">正常语速</button>
    </div>`);
}

export async function openWord(word, lang, sentence = "", zh = "") {
  const known = lookup(word, lang);
  const gloss = lang === "en" ? englishGloss(word) : null;
  const hits = relatedPhrases(sentence, phrasesIn(sentence, lang), word);
  const lines = lessonLines(sentence);
  const other = lines.find((line) => line.text !== sentence && new RegExp(`\\b${String(word).replace(/[.*+?^${}()|[\\]\\\\]/g, "\\$&")}\\b`, "i").test(line.text));
  const meaning = known?.zh || known?.meaning || gloss?.zh || (zh ? `这句里：${zh}` : "");
  const ipa = known?.ipa || known?.rom || gloss?.ipa || "";
  const pos = known?.pos || gloss?.pos || "";
  const example = known?.example && known.example !== sentence ? known.example : (other?.text || "");
  const exampleZh = example === known?.example ? (known?.exampleZh || "") : (other?.zh || "");
  openSheet(`<header class="sheet-head"><h2>${esc(word)}</h2></header><div id="word-body"></div>`);
  const body = document.getElementById("word-body");
  if (!body) return;
  if (!meaning && lang === "ko") body.innerHTML = "<p>正在查这个词…</p>";
  let shown = meaning;
  let note = "";
  if (!shown && lang === "ko") {
    try {
      shown = await askAI(`用简体中文给中国学习者解释这个韩语词：“${word}”。给出词性、读音、中文意思、一个原创例句和例句翻译。如果句子是“${sentence}”，补一句语境义。要短。`, 280);
    } catch (error) {
      note = error.message;
      shown = "词库里还没有这个词。";
    }
  }
  if (!shown) shown = zh ? `这句里：${zh}` : "这句里先看整句的中文。";
  if (!document.getElementById("word-body")) return;
  document.getElementById("word-body").innerHTML = `<p class="ipa">${esc([ipa, pos].filter(Boolean).join(" · "))}</p>
    <p>中文：${esc(shown).replaceAll("\n", "<br>")}</p>
    ${sentence ? `<p>课文原句：${esc(sentence)}${zh ? `<br>${esc(zh)}` : ""}</p>` : ""}
    ${example ? `<p class="example">例句：${esc(example)}${exampleZh ? `<br>${esc(exampleZh)}` : ""}</p>` : ""}
    ${known?.collocation ? `<p>搭配：${esc(known.collocation)}</p>` : ""}
    ${hits.length ? `<p>这句里的短语：${hits.map((item) => `${esc(item.word)}（${esc(item.zh || item.meaning || "")}）`).join("、")}</p>` : ""}
    ${note ? `<p class="warn">${esc(note)}</p>` : ""}
    <div class="bar">
      <button type="button" class="secondary" data-act="say" data-text="${esc(word)}" data-lang="${lang}">朗读</button>
      ${example ? `<button type="button" class="secondary" data-act="say" data-text="${esc(example)}" data-lang="${lang}">读例句</button>` : `<button type="button" class="secondary" data-act="say" data-text="${esc(sentence || word)}" data-lang="${lang}">读原句</button>`}
      ${hasWord(lang, word) ? `<button type="button" class="secondary" data-act="remove-word" data-word="${esc(word)}" data-lang="${lang}">已收藏 · 移除</button>` : `<button type="button" class="primary" data-act="save-word" data-word="${esc(word)}" data-lang="${lang}" data-meaning="${esc(shown)}" data-pos="${esc(pos)}" data-ipa="${esc(ipa)}" data-example="${esc(sentence || example)}" data-sentence="${esc(sentence)}">加入生词本</button>`}
    </div>`;
}

export async function openExplain(line, lang) {
  const speech = lang === "ko" ? (line.speech || detectSpeech(line.text)) : null;
  openSheet(`<header class="sheet-head"><h2>这句话</h2></header>
    <p class="src">${esc(line.text)}</p><p>${esc(line.zh || "")}</p>
    <p>${esc(line.structure || (lang === "ko" ? "先听句尾，句尾决定对谁说。" : "先找谁做了什么。"))}</p>
    <ul>${(line.chunks || []).map((chunk) => `<li>${esc(chunk.text)} · ${esc(chunk.note)}</li>`).join("") || "<li>可以按意群再听一遍。</li>"}</ul>
    <p>${esc(line.expression || "")}</p>
    ${speech ? `<p>语气：${esc(speech.level)} · 对象：${esc(speech.to)}。${esc(speech.note)}</p><p><a href="#/owl?text=${encodeURIComponent(line.text)}">送到猫头鹰解词屋</a></p>` : ""}
    <div id="explain-more"></div>
    <button type="button" class="secondary" data-act="ai-explain" data-text="${esc(line.text)}" data-zh="${esc(line.zh || "")}" data-lang="${lang}">让 AI 再讲细一点</button>`);
}

export async function fillExplain(text, zh, lang) {
  const slot = document.getElementById("explain-more");
  if (!slot) return;
  slot.textContent = "正在讲解…";
  try {
    slot.textContent = await askAI(`用简体中文讲解这句${lang === "ko" ? "韩语" : "英语"}。句子：${text}。已知译文：${zh}。给出结构、两个意群、一个用法提醒。不要空话。`, 360);
  } catch (error) {
    slot.innerHTML = `<span class="warn">${esc(error.message)}</span>`;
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
