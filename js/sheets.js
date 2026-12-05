import { askAI } from "./api.js";
import { speak } from "./audio.js";
import { lookup, phrasesIn } from "./lexicon.js";
import { addWord, state } from "./store.js";
import { detectSpeech, esc, toast } from "./util.js";

export function closeSheet() {
  const root = document.getElementById("sheet");
  if (root) root.innerHTML = "";
}

export function openSheet(html) {
  const root = document.getElementById("sheet");
  if (!root) return;
  root.innerHTML = `<div class="sheet-bg"><section class="sheet" role="dialog">${html}</section></div>`;
}

export function openQuota() {
  openSheet(`<header class="sheet-head"><h2>朗读额度已用完</h2><button type="button" class="ghost" data-act="close-sheet">关闭</button></header><p>豆包语音合成的免费额度已经用完。本站已停止所有朗读请求，不会继续按量计费。跟读、生词、讲解和其他学习功能仍然可以免费使用。</p>`);
}

export function openLink(link) {
  if (!link) return;
  const lang = state.activeLang;
  openSheet(`<header class="sheet-head"><h2>${esc(link.kind)} · ${esc(link.phrase)}</h2><button type="button" class="ghost" data-act="close-sheet">关闭</button></header>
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
  const hits = phrasesIn(sentence, lang).filter((item) => item.word.toLowerCase() !== word.toLowerCase());
  openSheet(`<header class="sheet-head"><h2>${esc(word)}</h2><button type="button" class="ghost" data-act="close-sheet">关闭</button></header><div id="word-body"><p>正在查这个词…</p></div>`);
  let meaning = known?.zh || known?.meaning || "";
  let ipa = known?.ipa || known?.rom || "";
  let pos = known?.pos || "";
  let example = known?.example || "";
  let exampleZh = known?.exampleZh || "";
  let extra = "";
  if (!meaning && lang === "en" && /^[a-z][a-z'’-]*$/i.test(word)) {
    try {
      const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
      if (response.ok) {
        const entries = await response.json();
        const entry = entries[0];
        ipa = ipa || entry.phonetic || entry.phonetics?.find((item) => item.text)?.text || "";
        pos = entry.meanings?.[0]?.partOfSpeech || pos;
        meaning = entry.meanings?.slice(0, 2).map((item) => `${item.partOfSpeech}: ${item.definitions?.[0]?.definition || ""}`).join("\n");
        example = example || entry.meanings?.[0]?.definitions?.find((item) => item.example)?.example || "";
      }
    } catch {
      extra = "在线词典没有连上。";
    }
  }
  if (!meaning) {
    try {
      meaning = await askAI(`用简体中文给中国学习者解释这个${lang === "ko" ? "韩语" : "英语"}词：“${word}”。给出词性、读音、中文意思、一个原创例句和例句翻译。如果句子是“${sentence}”，补一句语境义。要短。`, 280);
    } catch (error) {
      extra = error.message;
      meaning = meaning || "词库里还没有这个词。";
    }
  }
  if (!document.getElementById("word-body")) return;
  const body = document.getElementById("word-body");
  body.innerHTML = `<p class="ipa">${esc(ipa)}</p><p>${esc(pos)} ${esc(meaning).replaceAll("\n", "<br>")}</p>
    ${zh ? `<p>这句里：${esc(zh)}</p>` : ""}
    ${known?.collocation ? `<p>搭配：${esc(known.collocation)}</p>` : ""}
    ${known?.synonym ? `<p>近义：${esc(known.synonym)}</p>` : ""}
    ${known?.antonym ? `<p>反义：${esc(known.antonym)}</p>` : ""}
    ${example ? `<p class="example">${esc(example)} ${exampleZh ? `· ${esc(exampleZh)}` : ""}</p>` : ""}
    ${hits.length ? `<p>相关短语：${hits.map((item) => esc(item.word)).join("、")}</p>` : ""}
    ${extra ? `<p class="warn">${esc(extra)}</p>` : ""}
    <div class="bar">
      <button type="button" class="secondary" data-act="say" data-text="${esc(word)}" data-lang="${lang}">朗读</button>
      ${example ? `<button type="button" class="secondary" data-act="say" data-text="${esc(example)}" data-lang="${lang}">读例句</button>` : ""}
      <button type="button" class="primary" data-act="save-word" data-word="${esc(word)}" data-lang="${lang}" data-meaning="${esc(meaning)}" data-pos="${esc(pos)}" data-ipa="${esc(ipa)}" data-example="${esc(example)}" data-sentence="${esc(sentence)}">加入生词本</button>
    </div>`;
}

export async function openExplain(line, lang) {
  const speech = lang === "ko" ? (line.speech || detectSpeech(line.text)) : null;
  openSheet(`<header class="sheet-head"><h2>这句话</h2><button type="button" class="ghost" data-act="close-sheet">关闭</button></header>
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
  closeSheet();
}

export async function playSay(button) {
  await speak(button.dataset.text, button.dataset.lang || state.activeLang, Number(button.dataset.rate || 1));
}
