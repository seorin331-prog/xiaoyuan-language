import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { catalog } from "../content/index.js";
import { dispatch } from "../js/dispatch.js";
import { ui } from "../js/session.js";
import { closeSheet, openListenSentence } from "../js/sheets.js";
import { exportData, importData, state } from "../js/store.js";
import { toast } from "../js/util.js";

// 底页切页不关(2026-12-07):在转录页点一句的讲解打开详情底页,
// 再跳去别的页面(比如 #/modules),底页还盖在新页面上,侧边栏
// 也被它挡住,只能手动点 × 才能走。原因是底页画在 #page 外面的
// #sheet 里,draw() 只重画 #page,所以切页从来没关过它。
// 修法:hashchange 那一刻先 closeSheet() 再 draw(),切页的唯一
// 入口就是这个监听器(侧边栏、锚点、代码里改 location.hash 都
// 走它)。main.js 不能直接 import 进测试(顶层就 draw()、
// initCloud()),所以接线用源码断言,关底页本身的行为用真 DOM
// 桩子测。

const LESSON = catalog.lessons[0];
const mainSrc = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");

function stubEnv() {
  const sheetEl = { innerHTML: "" };
  const toastEl = { textContent: "", classList: { add() {}, remove() {} } };
  const locBefore = globalThis.location;
  const fetchBefore = globalThis.fetch;
  const docBefore = globalThis.document;
  globalThis.location = { hash: `#/listen/${LESSON.id}/transcript`, hostname: "localhost" };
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

function openSheet() {
  assert.ok(LESSON.lines?.length, "the first catalog lesson should have lines");
  const piece = { id: LESSON.id, title: LESSON.title, lang: LESSON.lang || "en", lines: LESSON.lines };
  ui.sentenceSheet = { pieceId: LESSON.id, lineIdx: 0 };
  openListenSentence(piece, 0);
  return piece;
}

test("the hashchange listener closes the sheet before drawing the new page", () => {
  assert.match(
    mainSrc,
    /window\.addEventListener\("hashchange", \(\) => \{[^}]*closeSheet\(\);[^}]*draw\(\); \}\);/,
    "route change must close the sheet first, then draw",
  );
  // The old three-step listener is gone: it left the sheet covering the
  // new page.
  assert.doesNotMatch(
    mainSrc,
    /addEventListener\("hashchange", \(\) => \{ clearTranslationFailures\(\); stopAudio\(\); draw\(\); \}\);/,
  );
});

test("closing the sheet (what a route change now does) empties it and clears its state", () => {
  const env = stubEnv();
  const before = exportData();
  const sheetBefore = ui.sentenceSheet;
  try {
    openSheet();
    assert.match(env.sheetEl.innerHTML, /读这句/, "sheet is open");
    assert.ok(ui.sentenceSheet, "sentence-sheet state is set while open");
    // This is exactly what the hashchange handler in main.js runs
    // before drawing the new page.
    closeSheet();
    assert.equal(env.sheetEl.innerHTML, "", "sheet element is emptied");
    assert.equal(ui.sentenceSheet, null, "sentence-sheet state is cleared");
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
    ui.sentenceSheet = sheetBefore;
    env.restore();
  }
});

test("the × button path still closes the sheet (control)", async () => {
  const env = stubEnv();
  const before = exportData();
  const sheetBefore = ui.sentenceSheet;
  try {
    openSheet();
    assert.match(env.sheetEl.innerHTML, /读这句/, "sheet is open");
    await dispatch("close-sheet", { dataset: {} });
    assert.equal(env.sheetEl.innerHTML, "", "sheet element is emptied");
    assert.equal(ui.sentenceSheet, null, "sentence-sheet state is cleared");
    // The sheet is not stuck closed: it opens again normally.
    openSheet();
    assert.match(env.sheetEl.innerHTML, /读这句/, "sheet opens again after closing");
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
    ui.sentenceSheet = sheetBefore;
    env.restore();
  }
});

test("closing an already-closed sheet is a no-op", () => {
  const env = stubEnv();
  const sheetBefore = ui.sentenceSheet;
  try {
    ui.sentenceSheet = null;
    env.sheetEl.innerHTML = "";
    closeSheet();
    assert.equal(env.sheetEl.innerHTML, "");
    assert.equal(ui.sentenceSheet, null);
  } finally {
    ui.sentenceSheet = sheetBefore;
    env.restore();
  }
});
