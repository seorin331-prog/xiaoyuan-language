import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { linkify } from "../js/util.js";

// 听力里的单词不要灰底盒子(2026-12-06):单词就是正文的样子,点一下照样
// 开查词弹窗;重点词的粉线和卡拉 OK 正在读的词的粉底要留着。
test("word buttons have no grey box in CSS, highlights keep their colours", () => {
  const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
  assert.match(css, /\.word \{ background: none; padding: 0; font: inherit; color: inherit; cursor: pointer; \}/);
  // 重点词粉线、卡拉 OK 粉底还在。
  assert.match(css, /\.word\.key \{ text-decoration: underline; text-decoration-color: #f0a8b8;/);
  assert.match(css, /\.word-now \{ background: #ffe3ee;/);
});

test("linkify still renders words as tappable buttons (EN and KO)", () => {
  const en = linkify("Good morning.", "en");
  assert.match(en, /<button type="button" class="word" data-act="word" data-word="Good" data-lang="en"/);
  assert.match(en, /<button type="button" class="word" data-act="word" data-word="morning" data-lang="en"/);
  const ko = linkify("안녕하세요.", "ko");
  assert.match(ko, /<button type="button" class="word" data-act="word" data-word="안녕하세요" data-lang="ko"/);
  // 重点词还是 key 样式。
  const keyed = linkify("Good morning.", "en", { highlight: "morning" });
  assert.match(keyed, /<button type="button" class="word key" data-act="word" data-word="morning"/);
});
