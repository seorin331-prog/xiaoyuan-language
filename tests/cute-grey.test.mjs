import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { render } from "../js/views.js";
import { catalog } from "../content/index.js";
import { exportData, importData, state } from "../js/store.js";

// 全站灰底改可爱 (2026-12-06 22:21):用户说站上所有灰底文字都要改可爱,
// 不要灰底。灰米色底 (#f0efe9/#eeede6/#f7f6f1/#e8e7df) 的字换成
// 粉/薄荷/奶油底。做法是往 css/app.css 末尾追加覆盖规则,不动前面那行
// 很长的旧规则(同名选择器以后面的为准);功能状态和结构面不动。
// 同一天她又说徽章墙整个删掉 (不是改可爱):见下面最后一个测试。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};
const lessonId = catalog.lessons[0].id;
const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
const viewsSrc = readFileSync(new URL("../js/views.js", import.meta.url), "utf8");
const bitsSrc = readFileSync(new URL("../js/bits.js", import.meta.url), "utf8");
const dispatchSrc = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
const sheetsSrc = readFileSync(new URL("../js/sheets.js", import.meta.url), "utf8");
const marker = "全站灰底文字改可爱";
// 从这段注释的开头截起(标记在注释中间),这样去注释时第一段注释是完整的。
const override = css.slice(css.lastIndexOf("/*", css.indexOf(marker)));
// 注释里会提到旧灰色的色号,断言“覆盖段无灰底”之前先把注释去掉。
const overrideRules = override.replace(/\/\*[\s\S]*?\*\//g, "");

// 每处灰底的新样式:选择器 -> 新底色。
const restyled = [
  [".steps button, .steps a", "#FDE8EE"],
  [".sentence-tools button", "#FDE8EE"],
  [".edit-move button", "#FDE8EE"],
  [".practice-step .step-no", "#cdeeda"],
  [".shadow-count", "#cdeeda"],
  [".seg", "#FDE8EE"],
  [".langswitch", "#FDE8EE"],
  [".chunk-chip", "#FDE8EE"],
  [".chunk-card", "#fffdf8"],
  [".fav-sentence", "#fffdf8"],
  [".shadow-line", "#fffdf8"],
  [".word-example", "#fffdf8"],
  [".grammar-dialogue-line", "#fffdf8"],
  [".import-sub", "#fffdf8"],
  [".question", "#fffdf8"],
  [".vocab-card", "#fffdf8"],
  [".progress-dots .dot", "#F6C9D4"],
  [".side-foot", "#fff8ef"],
  [".chat", "#FDEEF0"],
  [".modal-x", "#FDE8EE"],
];

test("cute grey sweep: every grey text background has a cute override", () => {
  // 覆盖段确实存在,而且在旧规则之后 (同名选择器以后面的为准)。
  assert.notEqual(css.indexOf(marker), -1);
  assert.ok(css.indexOf(marker) > css.indexOf(".steps button{"));
  for (const [sel, bg] of restyled) {
    assert.ok(
      override.includes(`${sel} { background: ${bg};`),
      `${sel} should be restyled to ${bg}`,
    );
  }
  // 覆盖段的规则里一个灰底都不剩。
  assert.doesNotMatch(overrideRules, /#f0efe9|#eeede6|#f7f6f1|#e8e7df/i);
});

test("cute grey sweep: functional states and structural surfaces untouched", () => {
  // 步骤签的选中/完成还是绿底,圆点亮起还是绿色,答对/答错还是原来的色。
  assert.match(css, /\.steps button\.active\{background:var\(--green2\)/);
  assert.match(css, /\.practice-step\.done \.step-no \{ background: var\(--green\)/);
  assert.match(css, /\.progress-dots \.dot\.on \{ background: var\(--green\)/);
  assert.match(css, /\.choice\.correct\{[^}]*#e4f1e4/);
  assert.match(css, /\.choice\.wrong\{[^}]*#f7e8e4/);
  // .pill 早就是薄荷绿了,不用再改。
  assert.ok(css.indexOf(".pill { background: #e7f6ee;") !== -1);
  // 进度条轨道、锁定日、播放条容器、弹窗遮罩、toast 故意不动。
  assert.match(css, /\.progress\{[^}]*#eeeee8/);
  assert.match(css, /\.day\.locked\s*\{[^}]*#f4f3ee/);
  assert.match(css, /\.listen-playerbar\s*\{[^}]*background: var\(--white\)/);
  assert.match(css, /\.modal-bg\{[^}]*#14231c55/);
  assert.match(css, /\.toast\{[^}]*#283b30/);
  // 禁用的上移/下移还是看得出不能点。
  assert.match(override, /\.edit-move button:disabled \{ opacity: \.45; \}/);
});

// 没 class 的按钮只剩这些:它们都有专门的 CSS 规则管着底色
// (白底选项 / 播放条透明底 / 工具条粉底 / 下载更多白底 / 上移下移粉底),
// 不是浏览器默认灰底。其他文件里一个没 class 的按钮都不剩。
const coveredBare = new Set([
  "review-pick", "exam", "practice",
  "listen-loop", "listen-seg-btn", "listen-prev", "listen-next-line",
  "listen-rate", "subtitle-settings",
  "copy-line", "edit-line", "explain", "fav-line",
  "listen-download", "listen-more", "edit-move",
]);
const bareButtons = (src) =>
  [...src.matchAll(/<button[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => !tag.includes("class="));

test("cute grey sweep: no bare browser-grey buttons left", () => {
  for (const [name, src] of [["bits.js", bitsSrc], ["dispatch.js", dispatchSrc], ["sheets.js", sheetsSrc]]) {
    assert.deepEqual(bareButtons(src), [], `${name} should have no bare buttons`);
  }
  for (const tag of bareButtons(viewsSrc)) {
    const act = tag.match(/data-act="([^"]+)"/)?.[1];
    assert.ok(coveredBare.has(act), `bare button must be covered by a CSS rule: ${tag}`);
  }
});

test("cute grey sweep: practice page buttons are styled, not grey", () => {
  const before = exportData();
  try {
    state.diaryDays[1] = { steps: [] };
    const listen = render(route("#/practice?mode=listen"));
    assert.match(listen, /class="secondary"[^>]*data-act="say"[^>]*>播放词语</);
    const type = render(route("#/practice?mode=type"));
    assert.match(type, /class="secondary"[^>]*data-act="practice-type"[^>]*>核对</);
  } finally {
    importData(before);
  }
});

test("cute grey sweep: restyled hooks still render on transcript and shadow pages", () => {
  const before = exportData();
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const transcript = render(route(`#/listen/${lessonId}/transcript`));
    // 每句的工具条还在 (颜色由覆盖规则管),播放条按钮是透明底 (不是灰)。
    assert.match(transcript, /sentence-tools/);
    assert.match(transcript, /listen-playerbar/);
    assert.match(css, /\.listen-playerbar button\s*\{[^}]*background: transparent/);
    const shadow = render(route(`#/listen/${lessonId}/practice?seg=0&step=3`));
    assert.match(shadow, /shadow-count/);
    assert.match(shadow, /shadow-line/);
  } finally {
    importData(before);
  }
});

test("badge wall deleted: no 徽章墙 anywhere, my-learning section stays", () => {
  const before = exportData();
  try {
    const html = render(route("#/me"));
    assert.doesNotMatch(html, /徽章墙/);
    assert.doesNotMatch(html, /badge-wall/);
    assert.doesNotMatch(html, /徽章/);
    // 我的学习那一节、打卡脉搏、进度备份都还在。
    assert.match(html, /我的学习/);
    assert.match(html, /进度备份/);
    // 源码和样式里也不剩徽章墙;但别的名字带 badge 的不相干
    // (level-badge 词书等级、missed-badge 没听懂、lock-badge 日记锁) 都留着。
    assert.doesNotMatch(viewsSrc, /badge-wall|徽章墙/);
    assert.doesNotMatch(css, /\.badge-wall/);
    assert.doesNotMatch(css, /\.badge \{/);
    assert.doesNotMatch(css, /\.badge \.scene/);
    assert.match(css, /\.level-badge/);
    assert.match(css, /\.missed-badge/);
    assert.match(css, /\.lock-badge/);
    // 完成第 1 天的祝贺语也不再提“徽章在我的”。
    assert.doesNotMatch(dispatchSrc, /徽章在「我的」/);
  } finally {
    importData(before);
  }
});
