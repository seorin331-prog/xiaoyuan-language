import { idbGet } from "./idb.js";
import { setQuotaHandler, stopAudio } from "./audio.js";
import { applyWordFilters, dispatch, ensureNewsExtras, onChange, onGrammarInput, setRenderer, syncListenTime, updateBackFab } from "./dispatch.js";
import { openQuota, closeSheet, ensureGrammarGuides } from "./sheets.js";
import { save, state } from "./store.js";
import { initCloud, onCloudChange } from "./cloud.js";
import { dayKey, esc } from "./util.js";
import { ui } from "./session.js";
import { clearTranslationFailures, ensureListenFlow, ensurePhrases, ensureTranslations, phrasesNeedRetry, translationStatus } from "./listen-flow.js";
import { pieceById } from "../content/index.js";
import { render } from "./views.js";
import { streakFrom, weekCount } from "./progress.js";

const KO_ONLY = new Set(["hangul", "diary", "shop", "grammar", "cafe", "radio", "reading", "practice", "news"]);
const EN_ONLY = new Set(["library"]);

setQuotaHandler(openQuota);
setRenderer(draw);

function route() {
  const raw = (location.hash || "#/").replace(/^#/, "");
  const [path, query = ""] = raw.split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query) };
}

function crumb(name) {
  return {
    "": "今日首页",
    study: "我的单词",
    words: "我的单词",
    modules: "学习模块",
    learn: "今天的新词",
    hangul: "韩语40音",
    diary: "小源的韩语日记",
    vocab: "我的单词",
    review: "复习",
    library: "英语听力内容库",
    import: "导入资料",
    listen: "学习播放器",
    news: "今日热点",
    story: "词汇生成文章",
    cafe: "AI口语练习",
    drama: "剧集精听",
    podcast: "播客精听",
    passive: "熏听单",
    shop: "词汇商店",
    grammar: "语法库",
    radio: "小源电台",
    reading: "书店阅读 + TOPIK",
    practice: "综合练习",
    me: "我的",
    stats: "学习进度",
    source: "学习资料",
  }[name] || "学习空间";
}

function ensureShell() {
  if (document.querySelector(".app")) return;
  document.getElementById("app").innerHTML = `<div class="app"><aside class="sidebar"><div class="brand"><span class="mark">源</span><div><b>小源语言</b><small>LANGUAGE, LITTLE BY LITTLE</small></div></div><div><div class="nav-label" id="nav-label"></div><nav class="nav" id="nav"></nav></div><div class="side-foot" id="side-foot"></div></aside><main class="main"><header class="topbar"><div class="crumb">学习空间　/　<span id="crumb"></span></div><div class="right"><div class="langswitch"><button type="button" data-set-lang="ko">한국어</button><button type="button" data-set-lang="en">English</button></div><button type="button" class="iconbtn" data-go="#/me" title="设置">🌱</button></div></header><div class="page" id="page"></div></main></div>`;
}

function paintChrome() {
  const ko = state.activeLang !== "en";
  const items = ko
    ? [["", "⌂", "今日首页"], ["diary", "▤", "小源的韩语日记"], ["words", "♡", "我的单词"], ["import", "⇧", "导入资料"], ["modules", "✦", "学习模块"]]
    : [["", "⌂", "今日首页"], ["library", "◖", "听力内容库"], ["words", "♡", "我的单词"], ["import", "⇧", "导入资料"], ["modules", "✦", "学习模块"]];
  const current = route().parts[0] || "";
  document.getElementById("nav-label").textContent = ko ? "韩语 · 小源的90天日记" : "英语 · 用真实内容精听";
  document.getElementById("nav").innerHTML = items.map(([id, icon, label]) => `<button type="button" data-go="#/${id}" class="${current === id || (id === "words" && ["words", "study", "vocab", "review", "learn"].includes(current)) ? "active" : ""}"><span class="ico">${icon}</span><span class="label">${label}</span></button>`).join("");
  document.querySelectorAll("[data-set-lang]").forEach((button) => button.classList.toggle("on", button.dataset.setLang === state.activeLang));
  const dates = state.checkins.map((item) => item.date);
  const today = dayKey();
  document.getElementById("side-foot").innerHTML = `🔥 连续学习 ${streakFrom(dates, today)} 天<br>本周完成 ${weekCount(dates, today)} / 7 天<br><button type="button" class="ghost" data-go="#/me">⚙ AI 与语音设置</button>`;
  document.getElementById("crumb").textContent = crumb(current);
}

function draw() {
  ensureShell();
  paintChrome();
  const r = route();
  // 称呼草稿只在我的页有效:离开就清掉,回来再看保存过的名字。
  if (r.parts[0] !== "me") ui.nickDraft = null;
  // The book-plan sheet belongs to the books tab only: leaving the tab
  // closes it, so it never pops back open when you come back later.
  if (!(r.parts[0] === "words" && r.parts[1] === "books")) ui.bookPlan = null;
  const page = document.getElementById("page");
  try {
    page.innerHTML = render(r);
  } catch (error) {
    page.innerHTML = `<h1 class="page-title">这一页没有打开</h1><p class="warn">${esc(error.message || "未知错误")}</p>`;
  }
  hydrate();
  bindMapSlider();
  applyWordFilters();
  updateBackFab();
}

function bindMapSlider() {
  const viewport = document.getElementById("map-viewport");
  if (!viewport) return;
  const pages = [...viewport.querySelectorAll(".map-page")];
  if (!pages.length) return;
  const heading = document.getElementById("map-range");
  const totalLine = document.getElementById("map-total");
  const slider = viewport.closest(".map-slider");
  const prev = slider?.querySelector("[data-dir='-1']");
  const next = slider?.querySelector("[data-dir='1']");
  const total = Number(viewport.dataset.total) || pages.length * 7;
  const show = (index) => {
    const safe = Math.max(0, Math.min(pages.length - 1, index));
    ui.mapPage = safe;
    const start = pages[safe].dataset.start;
    const end = Number(pages[safe].dataset.end);
    if (heading) heading.textContent = start === String(end) ? `第 ${start} 天` : `第 ${start}-${end} 天`;
    if (totalLine) totalLine.hidden = end < total;
    if (prev) prev.disabled = safe === 0;
    if (next) next.disabled = safe === pages.length - 1;
    return safe;
  };
  let frame = 0;
  viewport.addEventListener("scroll", () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const width = viewport.clientWidth || 1;
      show(Math.round(viewport.scrollLeft / width));
    });
  }, { passive: true });
  const start = show(Number(viewport.dataset.initial) || 0);
  requestAnimationFrame(() => {
    viewport.scrollLeft = start * (viewport.clientWidth || 0);
  });
}

// 翻译补失败了:这一页还开着的话,20 秒后自动再补一次(只补一次),省得
// 用户一直等不到中文。跳走就作废;到时间时还没失败(正在补或已补好)就
// 不动。
let translationRetryHash = "";
function scheduleTranslationRetry() {
  const hash = location.hash || "";
  const parts = hash.replace(/^#/, "").split("?")[0].split("/").filter(Boolean);
  if (parts[0] !== "listen" || !parts[1]) return;
  const piece = pieceById(parts[1]) || state.imports.find((item) => item.id === parts[1]);
  if (!piece) return;
  const lines = state.edits[piece.id] || piece.lines || [];
  if (!translationStatus(piece.id, lines).missing || translationRetryHash === hash) return;
  translationRetryHash = hash;
  setTimeout(async () => {
    if ((location.hash || "") !== hash) return;
    const fresh = state.edits[piece.id] || piece.lines || [];
    if (!translationStatus(piece.id, fresh).failed) return;
    const changed = await ensureTranslations(piece.id, fresh, piece.lang || "en");
    if (changed && (location.hash || "") === hash) draw();
  }, 20000);
}

// 词组画线 AI 没取到:这一页还开着的话,20 秒后自动再试一次(只试一次),
// 试好了就重画,线就出来了。跳走就作废;到时间时已经取到了就不动。
let phraseRetryHash = "";
function schedulePhraseRetry() {
  const hash = location.hash || "";
  const parts = hash.replace(/^#/, "").split("?")[0].split("/").filter(Boolean);
  if (parts[0] !== "listen" || !parts[1]) return;
  const piece = pieceById(parts[1]) || state.imports.find((item) => item.id === parts[1]);
  if (!piece) return;
  if (!phrasesNeedRetry(piece.id) || phraseRetryHash === hash) return;
  phraseRetryHash = hash;
  setTimeout(async () => {
    if ((location.hash || "") !== hash) return;
    if (!phrasesNeedRetry(piece.id)) return;
    const lines = state.edits[piece.id] || piece.lines || [];
    const changed = await ensurePhrases(piece.id, lines, piece.lang || "en");
    if (changed && (location.hash || "") === hash) draw();
  }, 20000);
}

async function hydrate() {
  // Usage cheat-sheets generate in the background once per grammar id.
  ensureGrammarGuides();
  // 听力页:后台补齐这一段的分段和预习词,补好了就重画一次。
  if (await ensureListenFlow()) draw();
  // 今日热点文章页:后台补整篇中文翻译和本文语法(备用文章自带,
  // 运行时拉到的新文章现场生成),补好后 fill 里自己重画。
  {
    const newsParts = route().parts;
    if (newsParts[0] === "news" && newsParts[1]) ensureNewsExtras(newsParts[1]);
  }
  // 翻译补失败了:这一页还开着的话,20 秒后自动再补一次(只补一次)。
  scheduleTranslationRetry();
  // 词组画线 AI 没取到:这一页还开着的话,20 秒后自动再试一次(只试一次)。
  schedulePhraseRetry();
  const media = document.getElementById("media");
  // 转录页的时间行:原音频一就绪就填总时长,播的时候跟着走。
  if (media) {
    media.addEventListener("loadedmetadata", () => syncListenTime(media), { once: true });
    media.addEventListener("timeupdate", () => syncListenTime(media));
    if (media.readyState >= 1) syncListenTime(media);
  }
  if (!media?.dataset.media || media.src) return;
  try {
    const blob = await idbGet(media.dataset.media);
    if (blob) media.src = URL.createObjectURL(blob);
  } catch (error) {
    const note = document.getElementById("import-status");
    if (note) note.textContent = error.message;
  }
}

function setLearningLang(next) {
  state.activeLang = next === "en" ? "en" : "ko";
  save();
  const top = route().parts[0] || "";
  if ((state.activeLang === "en" && KO_ONLY.has(top)) || (state.activeLang === "ko" && EN_ONLY.has(top))) location.hash = "#/";
  else draw();
}

document.body.addEventListener("click", (event) => {
  if (swipeMoved) { swipeMoved = false; return; }
  if (event.target.classList?.contains("modal-bg")) { const onFav = (location.hash || "").startsWith("#/favorites"); closeSheet(); if (onFav) draw(); return; }
  if (event.target.classList?.contains("book-sheet-bg")) { ui.bookPlan = null; draw(); return; }
  const langButton = event.target.closest("[data-set-lang]");
  if (langButton) { setLearningLang(langButton.dataset.setLang); return; }
  const go = event.target.closest("[data-go]");
  if (go && !event.target.closest("[data-act]")) { location.hash = go.dataset.go; return; }
  const el = event.target.closest("[data-act]");
  if (!el) return;
  event.preventDefault();
  dispatch(el.dataset.act, el, event);
});

// Escape closes the book-plan sheet on #/words/books.
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && ui.bookPlan) { ui.bookPlan = null; draw(); }
});

// Live grammar search: filter on every keystroke (the change event only
// fires on blur, which is too late for a search pill).
document.body.addEventListener("input", (event) => {
  if (event.target?.id === "grammar-search") onGrammarInput(event.target.value);
  // 我的页的称呼输入框是非受控的:云端状态一变整页就会重画,打了一半的字
  // 会被按 state 重建的输入框清掉。先把草稿记在 ui 里,重画时用草稿回填。
  if (event.target?.id === "nick") ui.nickDraft = event.target.value;
});

document.body.addEventListener("change", (event) => {
  if (event.target?.dataset?.act || event.target?.dataset?.planDate || event.target?.id === "progress-file" || event.target?.id === "word-search") onChange(event.target);
});

// 转录页的悬浮“回到当前”按钮:滚页面时重新算正在播的那句还在不在屏幕里。
window.addEventListener("scroll", () => updateBackFab(), { passive: true });

// Learn-card swipe: a horizontal swipe on a [data-learn-swipe] card moves
// to the next/previous card, same as the on-screen buttons. The click that
// follows a swipe is swallowed so the card does not flip right after moving.
let swipeX = null;
let swipeMoved = false;
document.body.addEventListener("touchstart", (event) => {
  if (!event.target.closest?.("[data-learn-swipe]")) return;
  swipeX = event.changedTouches[0].clientX;
}, { passive: true });
document.body.addEventListener("touchend", (event) => {
  if (swipeX === null) return;
  const dx = event.changedTouches[0].clientX - swipeX;
  swipeX = null;
  const card = event.target.closest?.("[data-learn-swipe]");
  if (!card || Math.abs(dx) < 40) return;
  swipeMoved = true;
  setTimeout(() => { swipeMoved = false; }, 350);
  dispatch("learn-move", { dataset: { dir: dx < 0 ? "1" : "-1" } }, event);
}, { passive: true });

document.body.addEventListener("submit", (event) => {
  if (event.target?.dataset?.act !== "search-library") return;
  event.preventDefault();
  const q = new FormData(event.target).get("q") || "";
  location.hash = `#/library?q=${encodeURIComponent(String(q))}`;
});

// 切页时清掉翻译失败标记,下次再打开这段就重补一次(失败不跨页锁死)。
// 底页(句子详情/查词/字幕设置)也跟着关掉:它不属于新的一页,留着会
// 盖住新页面,还挡住侧边栏,只能手动点 × 才能走。
window.addEventListener("hashchange", () => { clearTranslationFailures(); stopAudio(); closeSheet(); draw(); });
draw();

// Cloud login restores its session in the background and syncs once. Sync
// status changes only re-render the 我的 page — everywhere else a background
// push must never interrupt what the user is doing (e.g. audio playback).
onCloudChange(() => {
  if ((route().parts[0] || "") === "me") draw();
});
initCloud();

setInterval(() => {
  if (document.hidden) return;
  const name = route().parts[0] || "";
  if (["diary", "listen", "hangul", "review", "practice", "cafe", "radio", "podcast", "drama", "grammar", "reading", "shop", "story", "learn", "news"].includes(name)) {
    state.stats.studyMs += 15000;
    save();
  }
}, 15000);
