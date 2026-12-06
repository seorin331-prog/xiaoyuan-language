import assert from "node:assert/strict";
import test from "node:test";
import { render } from "../js/views.js";

// 文章库入口改成按钮样式(2026-12-06):导入页只留一句
// “想直接挑文章？去文章库”,“去文章库”是 secondary 按钮;文章库页每个来源卡片里的
// “打开网站自己挑”也是 secondary 按钮,不再是纯文本。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};

test("import page: the 文章库 link is a button, line is just the question + button", () => {
  const html = render(route("#/import"));
  // 按钮样式的链接,点它还是去 #/articles。
  assert.match(html, /<a class="secondary" href="#\/articles">去文章库<\/a>/);
  // 整行只剩一句问话 + 按钮,后面那段来源介绍删掉了。
  assert.match(html, /想直接挑文章？<a class="secondary" href="#\/articles">去文章库<\/a><\/p>/);
  assert.doesNotMatch(html, /VOA、BBC、TED、维基百科，打开网站自己挑，粘链接就抓正文。/);
});

test("articles page: each source has a button that opens its site in a new tab", () => {
  const html = render(route("#/articles"));
  const sources = [
    ["VOA Learning English", "https://learningenglish.voanews.com/"],
    ["BBC Learning English", "https://www.bbc.co.uk/learningenglish/"],
    ["TED", "https://www.ted.com/talks"],
    ["维基百科", "https://www.wikipedia.org/"],
  ];
  for (const [name, url] of sources) {
    // 卡片本身还是新标签打开原网站的链接。
    assert.ok(html.includes(`<a class="card article-card" href="${url}" target="_blank" rel="noopener">`), `${name} card link`);
    assert.ok(html.includes(`<b>${name}</b>`), `${name} name`);
  }
  // 四个来源各有一个 secondary 按钮,不是纯文本。
  const buttons = html.match(/<span class="secondary">打开网站自己挑 →<\/span>/g) || [];
  assert.equal(buttons.length, 4);
});
