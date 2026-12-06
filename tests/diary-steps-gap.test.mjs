import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// 日记页六步标签被白色内容框盖住一点点(2026-12-06,用户手机截图):
// 第 7 天语法步、第 6 天听力步,白色卡片贴着六步标签,标签下半行
// “✓ 已完成”底边被盖住一点点;第 6 天语法步是正常的。
// 真机 Chromium 390px 实测:当前代码下 .steps 底边到 .split>.card
// 顶边恒为 18px(第 0-5 步、日 1/6/7、顶部和滚到底都一样),布局
// 本身没有重合——这 18px 全靠 .steps 的 margin-bottom,而外边距
// 在个别手机浏览器内核里会被折叠/吃掉,卡片就会贴上标签。
// 所以这 18px 改成不会被折叠的内边距,标签行高也写死,换字体
// 加载时标签高度不变、卡片位置不动。
const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");

test("diary steps gap: the 18px gap is padding on .split, not a collapsible margin", () => {
  // .steps 下外边距归零,18px 间距改由 .split 的 padding-top 给:
  // padding 不参与外边距折叠,任何内核里卡片顶边都在标签底边 18px 之下。
  // 真机 390px 复测:改后 gap 仍是 18px,桌面端也一样(只改了间距的来源)。
  assert.match(css, /\.steps\{display:grid;grid-template-columns:repeat\(6,1fr\);gap:7px;margin:18px 0 0\}/);
  assert.match(css, /\.split \{ display: grid; grid-template-columns: minmax\(0, 1fr\) 240px; gap: 14px; align-items: start; padding-top: 18px; \}/);
  // .steps 和 .split 只在日记页成对出现(views.js diary() 是唯一调用
  // steps() 和唯一写 class="split" 的地方),改这里不影响别的页面。
});

test("diary steps gap: tab line-heights are pinned so a font swap cannot grow the tabs", () => {
  // 实测行高:标签 <b>(11px) 行盒 16px,“✓ 已完成”(10px)行盒 15px,
  // 两行钮 57px、一行钮 42px。写死这两个行高,字体加载/切换时标签
  // 高度不变,卡片位置也就不会动(改后复测:两行钮仍 57px,一行钮仍 42px)。
  assert.match(css, /\.steps a \{[^}]*line-height:15px;[^}]*\}/);
  assert.match(css, /\.steps a b \{[^}]*line-height:16px;[^}]*\}/);
});
