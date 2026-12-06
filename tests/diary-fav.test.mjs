import assert from "node:assert/strict";
import test from "node:test";
import { catalog } from "../content/index.js";
import { dispatch } from "../js/dispatch.js";
import { ui } from "../js/session.js";
import { openListenSentence } from "../js/sheets.js";
import { exportData, importData, state } from "../js/store.js";
import { toast } from "../js/util.js";

// 收藏日记对话里的句子(2026-12-07):在日记第 4 天点一句的
// “☆ 收藏这句”,弹的不是“已收藏”,而是
// “Cannot read properties of null (reading 'id')”。
// 原因是 toggleFavLine 刷新底页时用 loadPiece(id) 找材料,
// 日记对话的 piece(id 是 day-N)不在课文目录也不在导入里,
// loadPiece 返回 null,openListenSentence(null) 在 piece.id
// 上炸了。收藏本身在报错前已经存下来了,只是底页没刷新,
// 还顶了一条报错。dispatch() 会把抛出的错当 toast 显示,
// 所以这里断言的是看得见的结果:toast 是成功文案、底页
// 刷成了“★ 已收藏”,而不是“没有抛错”。

const DAY = catalog.diary.find((day) => day.day === 4);
const LINE_IDX = DAY.lines.findIndex((line) => line.text === "열쇠는 이 상자 안에 있어요.");
const LESSON_ID = catalog.lessons[0].id;

function stubEnv() {
  const sheetEl = { innerHTML: "" };
  const toastEl = { textContent: "", classList: { add() {}, remove() {} } };
  const locBefore = globalThis.location;
  const fetchBefore = globalThis.fetch;
  const docBefore = globalThis.document;
  globalThis.location = { hash: "#/diary/4/2", hostname: "localhost" };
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
  return { dataset: { id, line: String(line) }, textContent: "☆ 收藏这句" };
}

test("diary line is on day 4 (guard against data drift)", () => {
  assert.ok(LINE_IDX >= 0, "the key line should exist in day 4");
  assert.equal(DAY.lines[LINE_IDX].zh, "钥匙在这个盒子里。");
});

test("favoriting a diary line refreshes the sheet to ★ 已收藏 with no error toast", async () => {
  const env = stubEnv();
  const before = exportData();
  const sheetBefore = ui.sentenceSheet;
  try {
    state.listenFavs = {};
    ui.sentenceSheet = { pieceId: "day-4", lineIdx: LINE_IDX };
    const el = favEl("day-4", LINE_IDX);
    await dispatch("fav-line", el);
    assert.ok(state.listenFavs[`day-4:${LINE_IDX}`], "favorite is stored");
    assert.equal(env.toastEl.textContent, "已收藏这句，可以在学习模块的「我的收藏」里找到它。");
    assert.match(env.sheetEl.innerHTML, /★ 已收藏/, "sheet refreshes to the favorited state");
    assert.doesNotMatch(env.toastEl.textContent, /Cannot read properties/);
    // Second tap un-favorites through the same path.
    await dispatch("fav-line", el);
    assert.equal(state.listenFavs[`day-4:${LINE_IDX}`], undefined, "second tap removes the favorite");
    assert.equal(env.toastEl.textContent, "已取消收藏这句");
    assert.match(env.sheetEl.innerHTML, /☆ 收藏这句/, "sheet refreshes back to the unfavorited state");
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
    ui.sentenceSheet = sheetBefore;
    env.restore();
  }
});

test("a favorited diary line shows under 这段收藏的句子 on another line's sheet", async () => {
  const env = stubEnv();
  const before = exportData();
  const sheetBefore = ui.sentenceSheet;
  try {
    state.listenFavs = { [`day-4:${LINE_IDX}`]: { at: Date.now() } };
    const piece = { id: "day-4", title: DAY.title, lang: "ko", lines: DAY.lines };
    ui.sentenceSheet = { pieceId: "day-4", lineIdx: 3 };
    openListenSentence(piece, 3);
    assert.match(env.sheetEl.innerHTML, /这段收藏的句子/, "favs section renders");
    assert.match(env.sheetEl.innerHTML, /열쇠는 이 상자 안에 있어요\./, "favorited diary line is listed");
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
    ui.sentenceSheet = sheetBefore;
    env.restore();
  }
});

test("favoriting a normal catalog piece still works (control)", async () => {
  const env = stubEnv();
  const before = exportData();
  const sheetBefore = ui.sentenceSheet;
  try {
    state.listenFavs = {};
    ui.sentenceSheet = { pieceId: LESSON_ID, lineIdx: 0 };
    const el = favEl(LESSON_ID, 0);
    await dispatch("fav-line", el);
    assert.ok(state.listenFavs[`${LESSON_ID}:0`], "favorite is stored");
    assert.equal(env.toastEl.textContent, "已收藏这句，可以在学习模块的「我的收藏」里找到它。");
    assert.match(env.sheetEl.innerHTML, /★ 已收藏/, "sheet refreshes to the favorited state");
    await dispatch("fav-line", el);
    assert.equal(state.listenFavs[`${LESSON_ID}:0`], undefined, "second tap removes the favorite");
  } finally {
    importData(JSON.parse(JSON.stringify(before)));
    ui.sentenceSheet = sheetBefore;
    env.restore();
  }
});
