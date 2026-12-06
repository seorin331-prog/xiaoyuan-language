import assert from "node:assert/strict";
import test from "node:test";
import { mergeNickname } from "../js/cloud.js";
import { dispatch } from "../js/dispatch.js";
import { ui } from "../js/session.js";
import { exportData, importData, state } from "../js/store.js";
import { render } from "../js/views.js";

// 称呼改了还变回“小源的同学”(2026-12-06):两个洞。
// 洞 1:称呼输入框是非受控的,整页重画(云端状态一变我的页就重画)会按
// state 重建它,打了一半的字被清掉;保存时读到的是旧值,等于把默认名
// 又存了一遍。修法是按键就把草稿记在 ui.nickDraft 里,重画时回填。
// 洞 2:拉取时云端名字只要不是默认就赢,哪怕是很久以前的旧名字;云端
// 的 updated_at 只是最后一次推送任何数据的时间,不是改名的时间。
// 修法是改名时记 nicknameAt,拉取时按改名时间新旧决定哪边赢。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};

test("mergeNickname: both sides set, the more recently changed name wins", () => {
  // 本地刚改的名字 beats 云端旧名字。
  assert.equal(mergeNickname("弋杨", "小源", 2000, 1000), "弋杨");
  // 云端名字改得更晚(另一台设备上改的),云端赢。
  assert.equal(mergeNickname("弋杨", "小源", 1000, 2000), "小源");
  // 没有改名时间(老记录):还是老规矩,云端赢。
  assert.equal(mergeNickname("弋杨", "小源"), "小源");
  // 云端还是默认:本地赢,改名时间不影响。
  assert.equal(mergeNickname("弋杨", "小源的同学", 1000, 2000), "弋杨");
  assert.equal(mergeNickname("弋杨", "", 1000, 2000), "弋杨");
  assert.equal(mergeNickname("小源的同学", "小源", 2000, 1000), "小源");
  assert.equal(mergeNickname("", "", 0, 0), "小源的同学");
});

test("nickname draft survives a full page re-render", () => {
  const before = exportData();
  try {
    state.user.nickname = "小源的同学";
    ui.nickDraft = "弋杨";
    const html = render(route("#/me"));
    // 重画后输入框里还是正在打的字,不是存过的默认名。
    assert.match(html, /<input id="nick"[^>]*value="弋杨"/);
    // 标题还是存过的名字:草稿没保存之前不改标题。
    assert.match(html, /<h1 class="page-title">小源的同学<\/h1>/);
    // 没草稿时输入框显示存过的名字。
    ui.nickDraft = null;
    const html2 = render(route("#/me"));
    assert.match(html2, /<input id="nick"[^>]*value="小源的同学"/);
  } finally {
    ui.nickDraft = null;
    importData(before);
  }
});

test("save-nick reads the draft first, stamps nicknameAt, clears the draft", async () => {
  const before = exportData();
  const prevDocument = globalThis.document;
  const hadDocument = typeof prevDocument !== "undefined";
  try {
    state.user.nickname = "小源的同学";
    state.user.nicknameAt = 0;
    // 草稿是“弋杨”,输入框里的值是重画后回填的旧值:保存必须用草稿。
    ui.nickDraft = "弋杨";
    globalThis.document = {
      getElementById: (id) => (id === "nick" ? { value: "小源的同学" } : null),
      querySelector: () => null,
    };
    await dispatch("save-nick", { dataset: {} });
    assert.equal(state.user.nickname, "弋杨");
    assert.equal(ui.nickDraft, null, "draft is cleared once saved");
    assert.ok(state.user.nicknameAt > 0, "the rename time is recorded for sync");
    // 没草稿时读输入框。
    ui.nickDraft = null;
    globalThis.document = {
      getElementById: (id) => (id === "nick" ? { value: "小杨" } : null),
      querySelector: () => null,
    };
    await dispatch("save-nick", { dataset: {} });
    assert.equal(state.user.nickname, "小杨");
    // 空输入框回落到默认名。
    globalThis.document = {
      getElementById: (id) => (id === "nick" ? { value: "   " } : null),
      querySelector: () => null,
    };
    await dispatch("save-nick", { dataset: {} });
    assert.equal(state.user.nickname, "小源的同学");
  } finally {
    if (hadDocument) globalThis.document = prevDocument;
    else delete globalThis.document;
    ui.nickDraft = null;
    importData(before);
  }
});

test("importData round-trips nicknameAt so a pull can compare rename times", () => {
  const before = exportData();
  try {
    const payload = JSON.parse(before);
    payload.user.nickname = "小源";
    payload.user.nicknameAt = 1234;
    importData(payload);
    assert.equal(state.user.nickname, "小源");
    assert.equal(state.user.nicknameAt, 1234);
  } finally {
    importData(before);
  }
});
