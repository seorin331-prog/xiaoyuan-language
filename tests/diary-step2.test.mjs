import assert from "node:assert/strict";
import test from "node:test";
import { diary } from "../content/diary.js";
import { playerHtml } from "../js/bits.js";
import { render } from "../js/views.js";
import { dispatch } from "../js/dispatch.js";
import { ui } from "../js/session.js";
import { exportData, importData, state } from "../js/store.js";

// Diary step 2 (blind listening) rework: core controls only while blind,
// subtitle tools behind 更多, listening progress instead of blank rows,
// and the advance button renamed to 下一步 on all diary steps 0–4.
// Step 5's finish button ("完成今天，打卡并打开下一天") is unchanged,
// and the shared player defaults (imported materials) are unchanged.
const route = (hash) => ({ parts: hash.replace(/^#\/?/, "").split("/").filter(Boolean), query: new URLSearchParams() });
const day1Lines = diary[0].lines.length;

function seed(revealed) {
  const before = exportData();
  const uiBefore = { playerMore: ui.playerMore, editing: ui.editing, index: ui.index, piece: ui.piece };
  state.diaryDays[1] = { steps: [], revealed };
  ui.playerMore = false;
  ui.editing = false;
  ui.index = 0;
  return { before, uiBefore };
}

function restore({ before, uiBefore }) {
  ui.playerMore = uiBefore.playerMore;
  ui.editing = uiBefore.editing;
  ui.index = uiBefore.index;
  ui.piece = uiBefore.piece;
  importData(before);
}

test("step 2 blind: 更多 shown, four tools hidden, slim controls, progress not blank rows", () => {
  const saved = seed(false);
  try {
    const html = render(route("#/diary/1/2"));
    assert.match(html, /先不看字，听完再打开文稿。/);
    assert.match(html, /data-act="player-more"[^>]*>更多</);
    assert.doesNotMatch(html, /编辑字幕/);
    assert.doesNotMatch(html, /导出 SRT/);
    assert.doesNotMatch(html, /导出 TXT/);
    assert.doesNotMatch(html, /AI 重新分句/);
    // Slim control bar while blind: no 停止， no 字幕 select.
    assert.doesNotMatch(html, /data-act="stop"/);
    assert.doesNotMatch(html, /字幕<select/);
    assert.match(html, /data-act="play-all"[^>]*>播放</);
    assert.match(html, /循环本句/);
    // Compact progress instead of empty line rows.
    assert.match(html, new RegExp(`正在听第 1 句，共 ${day1Lines} 句`));
    assert.doesNotMatch(html, /<article class="line/);
    // Advance button says 下一步 and is dimmed until the transcript opens.
    assert.match(html, /data-act="diary-next" data-day="1" data-step="2" disabled>下一步</);
    assert.match(html, /盲听完成，打开文稿/);
  } finally {
    restore(saved);
  }
});

test("step 2 blind: tapping 更多 reveals the four tools", async () => {
  const saved = seed(false);
  try {
    await dispatch("player-more", {});
    assert.equal(ui.playerMore, true);
    const html = render(route("#/diary/1/2"));
    assert.match(html, /data-act="player-more"[^>]*>收起</);
    assert.match(html, /编辑字幕/);
    assert.match(html, /导出 SRT/);
    assert.match(html, /导出 TXT/);
    assert.match(html, /AI 重新分句/);
    await dispatch("player-more", {});
    assert.equal(ui.playerMore, false);
    assert.doesNotMatch(render(route("#/diary/1/2")), /导出 SRT/);
  } finally {
    restore(saved);
  }
});

test("step 2 revealed: full controls and lines return, tools still behind 更多", () => {
  const saved = seed(true);
  try {
    const html = render(route("#/diary/1/2"));
    assert.match(html, /data-act="stop"/);
    assert.match(html, /字幕<select/);
    assert.match(html, /<article class="line/);
    assert.match(html, /data-act="player-more"[^>]*>更多</);
    assert.doesNotMatch(html, /导出 SRT/);
    assert.doesNotMatch(html, /正在听第/);
    assert.match(html, /data-act="diary-next" data-day="1" data-step="2">下一步</);
    assert.doesNotMatch(html, /盲听完成，打开文稿/);
  } finally {
    restore(saved);
  }
});

test("diary steps 0–4 advance with 下一步; step 5 finish button unchanged", () => {
  const saved = seed(false);
  try {
    for (const step of [0, 1, 3, 4]) {
      const html = render(route(`#/diary/1/${step}`));
      assert.match(html, new RegExp(`data-act="diary-next" data-day="1" data-step="${step}">下一步<`));
      assert.doesNotMatch(html, /这一步完成/);
    }
    const recap = render(route("#/diary/1/5"));
    assert.match(recap, /完成今天，打卡并打开下一天/);
    assert.doesNotMatch(recap, /下一步/);
  } finally {
    restore(saved);
  }
});

test("shared player defaults unchanged: no collapseTools, full player with lines", () => {
  const uiBefore = { playerMore: ui.playerMore, editing: ui.editing, index: ui.index, piece: ui.piece };
  try {
    ui.playerMore = false;
    ui.editing = false;
    ui.index = 0;
    const lines = diary[0].lines.slice(0, 3);
    const blind = playerHtml({ id: "piece-x", lines, lang: "ko", hideText: true });
    assert.doesNotMatch(blind, /player-more/);
    assert.doesNotMatch(blind, /listen-progress/);
    assert.match(blind, /data-act="stop"/);
    assert.match(blind, /字幕<select/);
    assert.match(blind, /编辑字幕/);
    assert.match(blind, /导出 SRT/);
    assert.match(blind, /<article class="line/);
  } finally {
    ui.playerMore = uiBefore.playerMore;
    ui.editing = uiBefore.editing;
    ui.index = uiBefore.index;
    ui.piece = uiBefore.piece;
  }
});
