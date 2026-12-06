import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { playerHtml } from "../js/bits.js";
import { catalog } from "../content/index.js";
import { lessonDone } from "../js/progress.js";
import { render } from "../js/views.js";
import { ui } from "../js/session.js";
import { exportData, importData, state } from "../js/store.js";

// 听点点式听力(2026-12-06):转录 / 练习 / 复述三页签,练习是每段四步
// (0 预习生词 1 盲听大意 2 双语精听 3 影子跟读)。旧链接
// #/listen/:id/:step 会跳进练习页,旧步数 +1。日记流程(6 步)不动。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};
const lessonId = catalog.lessons[0].id;

test("listen page has transcript / practice / retell tabs", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/transcript`));
    // Three tabs, transcript active.
    assert.match(html, /转录/);
    assert.match(html, /练习/);
    assert.match(html, /复述/);
    assert.match(html, /#\/listen\/[^/]+\/transcript/);
    assert.match(html, /#\/listen\/[^/]+\/practice\?seg=0&step=0/);
    assert.match(html, /#\/listen\/[^/]+\/retell/);
    // Segment chips + per-sentence toolbar + bottom player bar.
    assert.match(html, /分段 1/);
    assert.match(html, /重新分段/);
    assert.match(html, /复制/);
    assert.match(html, /编辑句子/);
    assert.match(html, /AI 讲解/);
    assert.match(html, /收藏/);
    assert.match(html, /上一句/);
    assert.match(html, /下一句/);
    assert.match(html, /倍速/);
    assert.match(html, /字幕/);
    assert.match(html, /回到当前句/);
    // 四步不是三步:侧边卡片(练习进度 0/4 步)2026-12-06 按她要求删了,
    // 四步模型改由练习页的四个步骤签断言(见下一个测试)。
    assert.doesNotMatch(html, /三步都点完成/);
    assert.doesNotMatch(html, /0 \/ 3/);
  } finally {
    importData(before);
  }
});

test("practice tab has four steps per segment with #N indicator", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    // Step 0 预习: no cached words yet, so the AI-picking state shows.
    const step0 = render(route(`#/listen/${lessonId}/practice?seg=0&step=0`));
    assert.match(step0, /#1/);
    assert.match(step0, /预习生词/);
    assert.match(step0, /盲听大意/);
    assert.match(step0, /双语精听/);
    assert.match(step0, /影子跟读/);
    assert.match(step0, /小源正在从这段里挑值得学的词/);
    assert.match(step0, /practice-next/);
    // Step 1 盲听:和转录一样的完整播放条(时间行 + 循环/上一句/▶/下一句/
    // 倍速/字幕,没有分段钮);字幕工具还是藏在“更多”后面;听不懂是悬浮钮;
    // 回到当前也露出来。
    const step1 = render(route(`#/listen/${lessonId}/practice?seg=0&step=1`));
    assert.match(step1, /下一步/);
    assert.match(step1, /更多/);
    assert.doesNotMatch(step1, /编辑字幕/);
    assert.match(step1, /正在听第 1 句，共/);
    assert.match(step1, /听不懂/);
    assert.match(step1, /listen-missed-fab/);
    assert.match(step1, /上一句/);
    assert.match(step1, /下一句/);
    assert.match(step1, /倍速/);
    assert.match(step1, /字幕/);
    assert.match(step1, /data-act="blind-play"/);
    assert.doesNotMatch(step1, /data-act="listen-seg-btn"/);
    assert.match(step1, /listen-back-fab/);
    // 盲听的文稿糊着也能看见:这段 8 句都以 blind-text 露出来(字是糊的,
    // 点了也不读),进度行还在;听不懂那句露出来,不糊了。
    assert.match(step1, /blind-lines/);
    assert.equal((step1.match(/class="blind-text"/g) || []).length, 8);
    assert.match(step1, /Good morning\. A cup of tea, please\./);
    assert.doesNotMatch(step1, /data-act="play-line"/);
    ui.blindReveal = 0;
    const revealed = render(route(`#/listen/${lessonId}/practice?seg=0&step=1`));
    assert.match(revealed, /class="blind-line revealed"/);
    ui.blindReveal = -1;
    // Step 2 精听: tapping a sentence opens the detail sheet, so the rows
    // carry sentence-detail instead of the old 讲解 button.
    const step2 = render(route(`#/listen/${lessonId}/practice?seg=0&step=2`));
    assert.match(step2, /点一句打开详细讲解/);
    assert.match(step2, /sentence-detail/);
    assert.doesNotMatch(step2, /data-act="explain"/);
    // Step 3 跟读: key lines with 跟读 + recording + 已听次数; last segment
    // goes to retell next.
    const step3 = render(route(`#/listen/${lessonId}/practice?seg=0&step=3`));
    assert.match(step3, /跟读/);
    assert.match(step3, /data-act="record-toggle"/);
    assert.match(step3, /已听 0 次/);
    assert.match(step3, /去复述/);
  } finally {
    ui.blindReveal = -1;
    importData(before);
  }
});

test("legacy #/listen/:id/:step URLs redirect into the practice tab", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    // Old 0 盲听 -> new step 1; old 1 精听 -> new step 2; old 2 跟读 -> new step 3.
    assert.match(render(route(`#/listen/${lessonId}/0`)), /盲听大意/);
    assert.match(render(route(`#/listen/${lessonId}/0`)), /正在听第 1 句，共/);
    assert.match(render(route(`#/listen/${lessonId}/1`)), /双语精听/);
    assert.match(render(route(`#/listen/${lessonId}/2`)), /影子跟读/);
    // An old step-3 URL clamps to the last step instead of breaking.
    assert.match(render(route(`#/listen/${lessonId}/3`)), /影子跟读/);
    assert.match(render(route(`#/listen/${lessonId}/3`)), /去复述/);
  } finally {
    importData(before);
  }
});

test("retell tab is voice-only and has the opening prompt", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/retell`));
    assert.doesNotMatch(html, /聊天模式/);
    assert.doesNotMatch(html, /retell-mode/);
    assert.match(html, /先说一件你还记得的/);
    assert.match(html, /retell-orb/);
    assert.match(html, /正在复述第 1 段/);
  } finally {
    importData(before);
  }
});

test("stored lesson steps migrate from 3-step to 4-step numbering", () => {
  const before = exportData();
  try {
    // Current live state: the 3-step migration already ran, the 4-step one
    // has not. Old steps shift up by one (0 盲听 -> 1, 1 精听 -> 2,
    // 2 跟读 -> 3); a lesson finished under the old flow keeps its done
    // status — the new 预习 step is credited for it, so finished lessons
    // do not drop back to 3/4. The preview cards stay openable any time.
    const incoming = JSON.parse(before);
    incoming.listenStepsV3 = true;
    delete incoming.listenFlowV1;
    incoming.lessons = {
      "old-blind-only": { steps: [0], replays: 0 },
      "old-complete": { steps: [0, 1, 2], replays: 0 },
      "old-shadow-only": { steps: [2], replays: 0 },
    };
    importData(JSON.stringify(incoming));
    assert.deepEqual(state.lessons["old-blind-only"].steps, [1]);
    assert.deepEqual(state.lessons["old-complete"].steps, [0, 1, 2, 3]);
    assert.deepEqual(state.lessons["old-shadow-only"].steps, [3]);
    // A lesson finished under the old flow stays done under the new one.
    assert.equal(lessonDone(state.lessons["old-complete"]), true);
    assert.equal(lessonDone({ steps: [0, 1, 2, 3] }), true);
    // Idempotent: importing the migrated state again must not shift again.
    importData(exportData());
    assert.deepEqual(state.lessons["old-complete"].steps, [0, 1, 2, 3]);
  } finally {
    importData(before);
  }
});

test("ancient stored steps run both migrations in order", () => {
  const before = exportData();
  try {
    // State predating both migrations: first the old 4->3 shift (old 预习
    // dropped, 1->0, 2->1, 3->2), then the 3->4 shift (+1).
    const incoming = JSON.parse(before);
    delete incoming.listenStepsV3;
    delete incoming.listenFlowV1;
    incoming.lessons = {
      "old-preview-only": { steps: [0], replays: 0 },
      "old-blind-bilingual": { steps: [0, 1, 2], replays: 0 },
      "old-complete": { steps: [0, 1, 2, 3], replays: 0 },
      "old-shadow-only": { steps: [3], replays: 0 },
    };
    importData(JSON.stringify(incoming));
    assert.deepEqual(state.lessons["old-preview-only"].steps, []);
    assert.deepEqual(state.lessons["old-blind-bilingual"].steps, [1, 2]);
    assert.deepEqual(state.lessons["old-complete"].steps, [0, 1, 2, 3]);
    assert.deepEqual(state.lessons["old-shadow-only"].steps, [3]);
    importData(exportData());
    assert.deepEqual(state.lessons["old-complete"].steps, [0, 1, 2, 3]);
  } finally {
    importData(before);
  }
});

test("dispatch imports openSheet (regression: #N progress sheet)", () => {
  // 2026-12-06 线上实测:点练习页左上角 #N 弹 "openSheet is not defined",
  // 练习进度打不开——dispatch.js 调了 sheets.js 的 openSheet 却没引进来。
  // 静态守住:凡是 dispatch.js 里调的 sheets.js 导出函数,都必须在 import 里。
  const dispatch = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
  const importLine = dispatch.match(/import \{([^}]*)\} from "\.\/sheets\.js"/)?.[1] || "";
  const imported = new Set(importLine.split(",").map((name) => name.trim()).filter(Boolean));
  for (const fn of ["openSheet", "closeSheet", "openListenSentence", "openWord", "playAudioUrl", "playSay", "saveFromSheet", "fillExplain", "fillGrammarExplain"]) {
    assert.ok(imported.has(fn), `dispatch.js must import ${fn} from sheets.js`);
  }
});

test("listen shadowing step has no pronunciation pills", () => {
  // 用户 2026-12-06 19:14:跟读页那一排粉色小标签(连音/紧音化/流音化…)不要了。
  // 2026-12-06 22:11 她又说“我不要发音提示”:底下那句“注意连读、弱读……”的
  // 一行小提示也删了,跟读页不再出现任何发音提示。
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/practice?seg=0&step=3`));
    assert.doesNotMatch(html, /link-pill/);
    assert.doesNotMatch(html, /shadow-tip/);
    assert.doesNotMatch(html, /注意连读|注意连音/);
    // 跟读本身还在:卡片、跟读按钮、录音按钮、已听次数。
    assert.match(html, /跟读/);
    assert.match(html, /data-act="record-toggle"/);
    assert.match(html, /已听/);
  } finally {
    importData(before);
  }
});

test("playerHtml has no pronunciation pills even with showLinks", () => {
  const html = playerHtml({
    id: "ko-test",
    lines: [{ text: "한국어를 공부해요。", zh: "我在学韩语。" }],
    lang: "ko",
    showLinks: true,
  });
  assert.doesNotMatch(html, /link-pill/);
  assert.match(html, /한국어를 공부해요/);
});

test("audio unlock: one persistent player, unlock in the gesture", () => {
  // 用户 2026-12-06 19:14:手机上点播放没反应——异步取回音频再 new Audio().play()
  // 会被手机浏览器拦掉,而且按钮从不变样。修法:只用一个 Audio 元素,点下去
  // 的那一下先在手势里放一段无声解锁,之后再播就不会被拦。
  const audio = readFileSync(new URL("../js/audio.js", import.meta.url), "utf8");
  assert.match(audio, /export function unlockAudio/);
  assert.match(audio, /export function isPlaying/);
  const playUrl = audio.slice(audio.indexOf("function playUrl"));
  assert.doesNotMatch(playUrl, /new Audio\(/);
  assert.match(playUrl, /getPlayer\(\)/);
  assert.match(audio, /syncMainButton\("⏸"\)/);
  assert.match(audio, /syncMainButton\("▶"\)/);
});
