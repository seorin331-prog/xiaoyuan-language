import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// 日记页手机适配(2026-12-06,用户手机截图):390px 宽的手机上,日记
// 第 1 步翻卡片页整页宽 501px,介绍文字从右边缘断开、卡片伸出屏幕、
// 加油卡的小源头像左半边被切掉、五个钮的“下一个”看不见。
// 根因是 .vocab-swipe-controls 一行五个钮的 min-content 有 453px,
// 经 .split 的 1fr 列(自动最小值 = 内容最小宽)一路撑大卡片和整页。
// 其余日记页(地图、0/2/3/5 步)在 390px 下实测都不溢出,只有第 1 步。
const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");

test("diary mobile: .split track may shrink below content min-content", () => {
  // 1fr 的自动最小值是 min-content,会把 453px 的钮行硬撑成卡片宽。
  // minmax(0, 1fr) 让列可以缩到容器宽,卡片不再撑出屏幕。
  // 2026-12-06:侧边卡删了,.split 只剩一列,全宽都是 minmax(0, 1fr),
  // 原来 ≤900px 才生效的媒体查询也就不需要了(和基础规则一样)。
  assert.match(css, /\.split \{ display: grid; grid-template-columns: minmax\(0, 1fr\);/);
  assert.doesNotMatch(css, /grid-template-columns: minmax\(0, 1fr\) 240px/);
});

test("diary mobile: flip-card buttons fit one row at 390px", () => {
  // 一行五个钮不折行(用户 2026-12-06 20:34 的要求),钮等宽分摊。
  assert.match(css, /\.vocab-swipe-controls\{flex-wrap:nowrap\}/);
  assert.match(css, /\.vocab-swipe-controls button\{flex:1 1 0;min-width:0;white-space:nowrap\}/);
  // 390px 下卡片内容宽 328px,五个钮各约 63px;11px 字时“加入生词本”
  // 要 89px 会从钮里溢出来,10px 字 + 1px 内边距 + 3px 间距才刚好塞下
  // (真机 390px 实测:五个钮 scrollWidth 全部 <= offsetWidth)。
  // 内边距要用 .primary/.secondary 的高特指选择器:文件后面的
  // button.primary/button.secondary 规则(padding 12px 20px)与
  // .vocab-swipe-controls button 特指度相同、位置更靠后,会盖掉它——
  // 只写 .vocab-swipe-controls button{padding:9px 1px} 是无效的,
  // 实测按钮仍是 20px 内边距,“加入生词本”会溢出 19px。
  assert.match(css, /\.vocab-swipe-controls\{gap:3px\}/);
  assert.match(css, /\.vocab-swipe-controls button\{font-size:10px\}/);
  assert.match(css, /\.vocab-swipe-controls button\.primary, \.vocab-swipe-controls button\.secondary\{padding:9px 1px\}/);
});

test("diary mobile: cheer portrait shrinks like the other portraits", () => {
  // 加油卡(“第 1 步完成了”)的小源头像桌面是 112px,手机上和其他头像
  // 一样收到 84px,免得在 390px 的卡片里把文字挤没。
  assert.match(css, /\.cheer \.xiaoyuan \{ width: 84px; \}/);
  assert.match(css, /\.diary-title \.xiaoyuan, \.me-head \.xiaoyuan, \.cheer \.xiaoyuan \{ width: 84px; \}/);
});
