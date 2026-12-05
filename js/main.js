import { idbGet } from "./idb.js";
import { setQuotaHandler } from "./audio.js";
import { dispatch, onChange, setRenderer } from "./dispatch.js";
import { t } from "./i18n.js";
import { openQuota, closeSheet } from "./sheets.js";
import { save, state } from "./store.js";
import { esc } from "./util.js";
import { render } from "./views.js";

const KO_ONLY = new Set(["hangul", "diary", "shop", "grammar", "owl", "cafe", "radio", "reading", "practice"]);
const EN_ONLY = new Set(["library"]);

setQuotaHandler(openQuota);
setRenderer(draw);

function route() {
  const raw = (location.hash || "#/").replace(/^#/, "");
  const [path, query = ""] = raw.split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query) };
}

function draw() {
  const view = document.getElementById("view");
  try {
    view.innerHTML = render(route());
  } catch (error) {
    view.innerHTML = `<h1>这一页没有打开</h1><p class="warn">${esc(error.message || "未知错误")}</p>`;
  }
  paintChrome();
  hydrate();
  const title = view.querySelector("h1");
  if (title) title.tabIndex = -1;
}

function paintChrome() {
  const lang = state.settings.uiLang || "zh";
  const items = [["", t("home", lang)], ["study", t("study", lang)], ["vocab", t("vocab", lang)], ["review", t("review", lang)], ["me", t("me", lang)]];
  const current = route().parts[0] || "";
  const html = items.map(([id, label]) => `<a class="${current === id ? "on" : ""}" href="#/${id}"><span>${label}</span></a>`).join("");
  document.getElementById("side").innerHTML = html;
  document.getElementById("tab").innerHTML = html;
  document.querySelectorAll("[data-set-lang]").forEach((button) => button.classList.toggle("on", button.dataset.setLang === state.activeLang));
  const crumb = document.getElementById("crumb");
  if (crumb) crumb.textContent = state.activeLang === "ko" ? "韩语" : "英语";
}

async function hydrate() {
  const media = document.getElementById("media");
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
  if (event.target.classList?.contains("sheet-bg")) { closeSheet(); return; }
  const langButton = event.target.closest("[data-set-lang]");
  if (langButton) { setLearningLang(langButton.dataset.setLang); return; }
  const el = event.target.closest("[data-act]");
  if (!el) return;
  event.preventDefault();
  dispatch(el.dataset.act, el, event);
});

document.body.addEventListener("change", (event) => {
  if (event.target?.dataset?.act || event.target?.id === "progress-file" || event.target?.id === "word-search") onChange(event.target);
});

document.body.addEventListener("submit", (event) => {
  if (event.target?.dataset?.act !== "search-library") return;
  event.preventDefault();
  const q = new FormData(event.target).get("q") || "";
  location.hash = `#/library?q=${encodeURIComponent(String(q))}`;
});

window.addEventListener("hashchange", draw);
draw();

setInterval(() => {
  if (document.hidden) return;
  const name = route().parts[0] || "";
  if (["diary", "listen", "hangul", "review", "practice", "cafe", "radio", "podcast", "drama", "grammar", "reading", "shop"].includes(name)) {
    state.stats.studyMs += 15000;
    save();
  }
}, 15000);
