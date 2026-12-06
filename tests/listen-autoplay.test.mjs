import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { catalog } from "../content/index.js";
import { render } from "../js/views.js";
import { exportData, importData, state } from "../js/store.js";

// 连播(2026-12-06):转录页点一句,要接着往下读到全文末尾才停,暂停由她
// 自己按;练习页只连到当前段末尾。p2 的侧边进度卡片(练习进度/盲听重播/
// 资料页)整个删掉,#N 进度底页不受影响。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};
const lessonId = catalog.lessons[0].id;
const dispatchSrc = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
const mainSrc = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");

test("playIndex chains TTS lines from the tapped one to the segment/piece end", () => {
  assert.match(dispatchSrc, /async function playIndex\(index, \{ chain = true \} = \{\}\)/);
  // 连播到哪里:转录是整段最后一句,练习是当前段最后一句。
  assert.match(dispatchSrc, /const endIndex = clampListenIndex\(piece\.lines\.length - 1\);/);
  assert.match(dispatchSrc, /speakSequence\(\s*piece\.lines\.slice\(index, endIndex \+ 1\)\.map\(\(l\) => l\.text\),/);
  // 每读完一句就亮下一句、计一次已听(第 0 句前面已经计过,不重复计)。
  assert.match(dispatchSrc, /\(local\) => \{\s*const idx = index \+ local;\s*highlight\(idx\);\s*if \(local > 0 && piece\?\.id\) countListen\(piece\.id, idx\);/);
});

test("playIndex chains real audio too: line end advances, piece/segment end stops", () => {
  assert.match(dispatchSrc, /function chainMedia\(mediaEl, piece, from, endIndex, chain\)/);
  // 循环优先:循环开着还是只重读这一句。
  assert.match(dispatchSrc, /if \(ui\.loop\) \{ mediaEl\.currentTime = Number\(curLine\.start \?\? 0\); return; \}/);
  // 不循环:没到末尾就跳下一句开头,到了才停。
  assert.match(dispatchSrc, /if \(!chain \|\| cur >= endIndex\) \{ mediaEl\.pause\(\); updateKaraoke\(\); return; \}/);
  assert.match(dispatchSrc, /cur \+= 1;\s*ui\.index = cur;\s*highlight\(cur\);/);
  assert.match(dispatchSrc, /chainMedia\(imported, piece, index, endIndex, chain\);/);
  assert.match(dispatchSrc, /chainMedia\(media, piece, index, endIndex, chain\);/);
});

test("replaySlow still reads one line only (no chaining)", () => {
  assert.match(dispatchSrc, /return playIndex\(ui\.index, \{ chain: false \}\);/);
});

test("navigating away stops the chain and closes the sheet", () => {
  assert.match(mainSrc, /addEventListener\("hashchange", \(\) => \{ clearTranslationFailures\(\); stopAudio\(\); closeSheet\(\); draw\(\); \}\);/);
});

test("listen tabs render without the sidebar progress card, #N button stays", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    for (const hash of [
      `#/listen/${lessonId}/transcript`,
      `#/listen/${lessonId}/practice?seg=0&step=2`,
      `#/listen/${lessonId}/retell`,
    ]) {
      const html = render(route(hash));
      assert.doesNotMatch(html, /listen-side/, `${hash}: no sidebar card`);
      assert.doesNotMatch(html, /盲听重播/, `${hash}: no replays line`);
      assert.doesNotMatch(html, /资料页/, `${hash}: no source-page link`);
    }
    // 转录页本身还在:句子、播放条、分段按钮都在;#N 进度钮在练习页。
    const transcript = render(route(`#/listen/${lessonId}/transcript`));
    assert.match(transcript, /Good morning/);
    assert.match(transcript, /listen-playerbar/);
    assert.match(transcript, /data-act="listen-seg-btn"/);
    const practice = render(route(`#/listen/${lessonId}/practice?seg=0&step=2`));
    assert.match(practice, /data-act="listen-progress"/);
  } finally {
    importData(before);
  }
});
