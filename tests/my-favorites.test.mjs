import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { catalog } from "../content/index.js";
import { dispatch } from "../js/dispatch.js";
import { ui } from "../js/session.js";
import { exportData, importData, state } from "../js/store.js";
import { toast } from "../js/util.js";
import { favoriteGroups, render } from "../js/views.js";

// 我的收藏 (2026-12-07):学习模块里加一个“我的收藏”,韩语英语两边
// 都有;一页列出所有收藏过的句子(精听、日记;韩语、英语),按材料分
// 组,点一句打开它的讲解底页,页里就能取消收藏。之前收藏的句子
// 只能在每一篇自己的底页里看到(这段收藏的句子),没有一个总地方。

const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};

const DAY = catalog.diary.find((day) => day.day === 4);
const KEY_IDX = DAY.lines.findIndex((line) => line.text === "열쇠는 이 상자 안에 있어요.");
const LESSON = catalog.lessons[0];
const IMPORT_PIECE = {
  id: "imp-test-ko",
  title: "내가 가져온 글",
  lang: "ko",
  lines: [
    { text: "오늘 날씨가 정말 좋네요.", zh: "今天天气真好。" },
    { text: "같이 산책할까요?", zh: "一起去散步吧?" },
  ],
};

function stubEnv() {
  const sheetEl = { innerHTML: "" };
  const toastEl = { textContent: "", classList: { add() {}, remove() {} } };
  const locBefore = globalThis.location;
  const fetchBefore = globalThis.fetch;
  const docBefore = globalThis.document;
  globalThis.location = { hash: "#/favorites", hostname: "localhost" };
  globalThis.fetch = async () => {
    throw new Error("no network in test");
  };
  globalThis.document = {
    getElementById: (id) => (id === "sheet" ? sheetEl : id === "toast" ? toastEl : null),
    querySelectorAll: () => [],
    querySelector: () => null,
  };
  return {
    sheetEl,
    toastEl,
    restore() {
      if (locBefore === undefined) delete globalThis.location;
      else globalThis.location = locBefore;
      if (fetchBefore === undefined) delete globalThis.fetch;
      else globalThis.fetch = fetchBefore;
      if (docBefore === undefined) delete globalThis.document;
      else globalThis.document = docBefore;
      clearTimeout(toast._t);
    },
  };
}

function favEl(id, line) {
  return { dataset: { id, line: String(line) }, textContent: "★ 已收藏" };
}

test("modules list: 我的收藏 is present in both the Korean and English views", () => {
  const before = exportData();
  try {
    state.activeLang = "ko";
    const koHtml = render(route("#/modules"));
    assert.match(koHtml, /<a class="card module" href="#\/favorites">/, "ko modules link to #/favorites");
    assert.match(koHtml, /我的收藏/, "ko modules show 我的收藏");
    state.activeLang = "en";
    const enHtml = render(route("#/modules"));
    assert.match(enHtml, /<a class="card module" href="#\/favorites">/, "en modules link to #/favorites");
    assert.match(enHtml, /我的收藏/, "en modules show 我的收藏");
    // The card shows how many sentences are saved.
    state.listenFavs = { [`${LESSON.id}:0`]: { at: 1 } };
    state.activeLang = "ko";
    assert.match(render(route("#/modules")), /已收藏 1 句/, "module card shows the count");
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
  }
});

test("favorites page: Korean, English and diary favorites grouped by piece with language tags and translations", () => {
  const before = exportData();
  try {
    state.imports.push(IMPORT_PIECE);
    state.listenFavs = {
      [`${LESSON.id}:0`]: { at: 100 },
      [`${LESSON.id}:1`]: { at: 110 },
      [`day-4:${KEY_IDX}`]: { at: 300 },
      [`${IMPORT_PIECE.id}:0`]: { at: 200 },
    };
    const groups = favoriteGroups();
    assert.equal(groups.length, 3, "three pieces");
    assert.deepEqual(groups.map((g) => g.piece.id), ["day-4", IMPORT_PIECE.id, LESSON.id], "most recently favorited piece first");
    assert.deepEqual(groups.find((g) => g.piece.id === LESSON.id).items.map((i) => i.lineIdx), [0, 1], "lines in dialogue order");
    const html = render(route("#/favorites"));
    assert.match(html, /一共收藏了 4 句/, "total count");
    // Each piece appears once as a group header, with its language tag.
    assert.equal((html.match(new RegExp(`<b>${LESSON.title}</b>`, "g")) || []).length, 1);
    assert.match(html, new RegExp(`<b>${LESSON.title}</b><span class="pill">英语</span>`));
    assert.match(html, new RegExp(`<b>第 4 天 · ${DAY.title}</b><span class="pill">韩语</span>`));
    assert.match(html, new RegExp(`<b>${IMPORT_PIECE.title}</b><span class="pill">韩语</span>`));
    // Sentence + Chinese translation, and the per-entry open + un-fav buttons.
    assert.match(html, new RegExp(LESSON.lines[0].text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(html, new RegExp(LESSON.lines[0].zh.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(html, /열쇠는 이 상자 안에 있어요\./);
    assert.match(html, /钥匙在这个盒子里。/);
    assert.match(html, /오늘 날씨가 정말 좋네요\./);
    assert.match(html, /data-act="fav-open" data-id="day-4"/);
    assert.match(html, /data-act="fav-line" data-id="day-4"[^>]*>★ 已收藏<\/button>/);
  } finally {
    state.imports = state.imports.filter((item) => item.id !== IMPORT_PIECE.id);
    importData(JSON.parse(JSON.stringify(before)));
  }
});

test("favorites page: empty state when there are no favorites", () => {
  const before = exportData();
  try {
    state.listenFavs = {};
    const html = render(route("#/favorites"));
    assert.match(html, /还没有收藏的句子，去精听或日记里点 ☆ 收藏吧。/);
    assert.equal(favoriteGroups().length, 0);
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
  }
});

test("favorites page: a favorite whose piece or line cannot be resolved is skipped, not shown and not thrown", () => {
  const before = exportData();
  try {
    state.listenFavs = {
      "no-such-piece:0": { at: 1 },
      "day-999:0": { at: 2 },
      "badkey": { at: 3 },
      [`day-4:${DAY.lines.length + 5}`]: { at: 4 },
    };
    assert.equal(favoriteGroups().length, 0, "nothing resolvable");
    const html = render(route("#/favorites"));
    assert.match(html, /还没有收藏的句子/, "empty state, no blank rows");
    assert.doesNotMatch(html, /no-such-piece|day-999/);
    // Mixed: the good one still renders, the bad ones are dropped.
    state.listenFavs = { "no-such-piece:0": { at: 1 }, [`day-4:${KEY_IDX}`]: { at: 2 } };
    const mixed = render(route("#/favorites"));
    assert.match(mixed, /열쇠는 이 상자 안에 있어요\./);
    assert.doesNotMatch(mixed, /no-such-piece/);
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
  }
});

test("un-favoriting from the page removes the entry (and the page goes empty when it was the only one)", async () => {
  const env = stubEnv();
  const before = exportData();
  const sheetBefore = ui.sentenceSheet;
  try {
    state.listenFavs = {};
    ui.sentenceSheet = null;
    // Favorite it first, through the same toggle the page uses.
    await dispatch("fav-line", { dataset: { id: LESSON.id, line: "0" }, textContent: "☆ 收藏这句" });
    assert.ok(state.listenFavs[`${LESSON.id}:0`], "favorite is stored");
    assert.equal(env.toastEl.textContent, "已收藏这句，可以在学习模块的「我的收藏」里找到它。");
    assert.match(render(route("#/favorites")), new RegExp(LESSON.lines[0].text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    // Now un-favorite from the page: no sheet is open, so it re-renders.
    await dispatch("fav-line", favEl(LESSON.id, 0));
    assert.equal(state.listenFavs[`${LESSON.id}:0`], undefined, "favorite is removed");
    assert.equal(env.toastEl.textContent, "已取消收藏这句");
    const html = render(route("#/favorites"));
    assert.doesNotMatch(html, new RegExp(LESSON.lines[0].text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(html, /还没有收藏的句子/, "empty state once the last one is gone");
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
    ui.sentenceSheet = sheetBefore;
    env.restore();
  }
});

test("tapping a favorited sentence opens its sentence-detail sheet", async () => {
  const env = stubEnv();
  const before = exportData();
  const sheetBefore = ui.sentenceSheet;
  try {
    state.listenFavs = { [`day-4:${KEY_IDX}`]: { at: 1 } };
    ui.sentenceSheet = null;
    await dispatch("fav-open", { dataset: { id: "day-4", line: String(KEY_IDX) } });
    assert.deepEqual(ui.sentenceSheet, { pieceId: "day-4", lineIdx: KEY_IDX });
    assert.match(env.sheetEl.innerHTML, /열쇠는 이 상자 안에 있어요\./, "sheet shows the sentence");
    assert.match(env.sheetEl.innerHTML, /钥匙在这个盒子里。/, "sheet shows the translation");
    assert.match(env.sheetEl.innerHTML, /★ 已收藏/, "sheet shows the favorited state");
    // An unresolvable id opens nothing and does not throw.
    env.sheetEl.innerHTML = "";
    await dispatch("fav-open", { dataset: { id: "no-such-piece", line: "0" } });
    assert.equal(env.sheetEl.innerHTML, "");
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
    ui.sentenceSheet = sheetBefore;
    env.restore();
  }
});

test("source: #/favorites route exists and the module links to it from both languages", () => {
  const viewsSrc = readFileSync(new URL("../js/views.js", import.meta.url), "utf8");
  const dispatchSrc = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
  assert.match(viewsSrc, /name === "favorites"/);
  assert.match(viewsSrc, /"#\/favorites"/);
  assert.match(dispatchSrc, /act === "fav-open"/);
  // Closing a sheet clears the sheet state, so un-favoriting on the
  // favorites page after closing a sheet re-renders the page instead
  // of re-opening a stale sheet.
  const sheetsSrc = readFileSync(new URL("../js/sheets.js", import.meta.url), "utf8");
  assert.match(sheetsSrc, /ui\.sentenceSheet = null;\n  const root = document\.getElementById\("sheet"\)/);
});
