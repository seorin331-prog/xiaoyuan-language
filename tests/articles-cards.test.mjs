import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { render } from "../js/views.js";
import { state } from "../js/store.js";

// 文章库卡片(2026-12-07):不再复用 .module(两栏图标+文字布局会把按钮
// 挤到说明文字上),改用自己的 article-card 上下排布;猫头鹰解词屋模块
// 整个删掉,学习模块列表里也没有了,讲解按钮旁边的解词屋链接也没了。

const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};

const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
const bitsSrc = readFileSync(new URL("../js/bits.js", import.meta.url), "utf8");
const sheetsSrc = readFileSync(new URL("../js/sheets.js", import.meta.url), "utf8");
const viewsSrc = readFileSync(new URL("../js/views.js", import.meta.url), "utf8");
const dispatchSrc = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
const utilSrc = readFileSync(new URL("../js/util.js", import.meta.url), "utf8");
const mainSrc = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");

test("articles page: source cards use article-card, not module", () => {
  const html = render(route("#/articles"));
  const cards = html.match(/<a class="card article-card" href="https:\/\/[^"]+" target="_blank" rel="noopener">/g) || [];
  assert.equal(cards.length, 4);
  assert.doesNotMatch(html, /<a class="card module" href="https:\/\/(learningenglish|www\.bbc|www\.ted|www\.wikipedia)/);
  // 每个来源还是新标签打开原网站,按钮还是四个。
  const buttons = html.match(/<span class="secondary">打开网站自己挑 →<\/span>/g) || [];
  assert.equal(buttons.length, 4);
  for (const name of ["VOA Learning English", "BBC Learning English", "TED", "维基百科"]) {
    assert.ok(html.includes(`<b>${name}</b>`), `${name} name`);
  }
});

test("articles css: article-card stacks vertically, button on its own line and never wraps", () => {
  assert.match(css, /\.article-card\s*\{\s*display:\s*block/);
  assert.match(css, /\.article-card small\s*\{[^}]*display:\s*block/);
  assert.match(css, /\.article-card \.secondary\s*\{[^}]*display:\s*inline-block[^}]*margin-top:\s*10px[^}]*white-space:\s*nowrap/);
});

test("owl module is gone: no entry in the learning-modules list, no #/owl route", () => {
  state.activeLang = "ko";
  const html = render(route("#/modules"));
  assert.doesNotMatch(html, /猫头鹰解词屋/);
  assert.doesNotMatch(html, /#\/owl/);
  // #/owl now falls back to the site's unknown-page screen, not the owl page.
  const owlHtml = render(route("#/owl"));
  assert.match(owlHtml, /没有这一页/);
  assert.doesNotMatch(owlHtml, /猫头鹰解词屋/);
  assert.doesNotMatch(owlHtml, /owl-text/);
  // Source: route, page, module entry, actions and helper are all gone.
  assert.doesNotMatch(viewsSrc, /name === "owl"/);
  assert.doesNotMatch(viewsSrc, /function owl\(/);
  assert.doesNotMatch(viewsSrc, /猫头鹰解词屋/);
  assert.doesNotMatch(viewsSrc, /解词屋/);
  assert.doesNotMatch(dispatchSrc, /runOwl|owl-fill|act === "owl"|owl-out|owl-text|localExplain/);
  assert.doesNotMatch(utilSrc, /localExplain/);
  assert.doesNotMatch(mainSrc, /猫头鹰解词屋/);
  assert.doesNotMatch(mainSrc, /"owl"/);
});

test("dialogue lines: 讲解 button stays, no 解词屋 link next to it", () => {
  assert.doesNotMatch(bitsSrc, /解词屋/);
  assert.doesNotMatch(bitsSrc, /#\/owl/);
  assert.match(bitsSrc, /data-act="explain"[^>]*>✦ 讲解<\/button>/);
});

test("explain sheet: 语气 section keeps its text, owl link is gone", () => {
  assert.doesNotMatch(sheetsSrc, /解词屋/);
  assert.doesNotMatch(sheetsSrc, /#\/owl/);
  // The tone section itself stays: label + level/to/note, from detectSpeech.
  assert.match(sheetsSrc, /explain-tone/);
  assert.match(sheetsSrc, /detectSpeech/);
  assert.match(sheetsSrc, /speech\.level/);
});
