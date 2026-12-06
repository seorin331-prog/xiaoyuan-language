import assert from "node:assert/strict";
import test from "node:test";
import { render } from "../js/views.js";
import { exportData, importData, state } from "../js/store.js";

// Node smoke render: views.js imports cleanly in Node (blank state, no
// localStorage), so the hub's three tabs and the old-page redirects can be
// checked without a browser. Live click-through is still the parent's job.
const route = (hash) => ({ parts: hash.replace(/^#\/?/, "").split("/").filter(Boolean), query: new URLSearchParams() });

test("words hub: three tabs render, old pages redirect to hub tabs", () => {
  const today = render(route("#/words"));
  assert.match(today, /我的单词/);
  assert.match(today, /今天/);
  assert.match(today, /词库/);
  assert.match(today, /词书/);
  assert.match(today, /选一本词书开始/);
  assert.doesNotMatch(today, /错词榜/);
  assert.doesNotMatch(today, /#\/study/);
  assert.doesNotMatch(today, /#\/vocab/);

  // With a plan, the 今天 tab shows the daily task card with its 词书 link.
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.plans = { "topik-1": { bookId: "topik-1", lang: "ko", daily: 20, targetDate: "", nextIndex: 0, days: {} } };
    importData(JSON.stringify(incoming));
    assert.match(render(route("#/words")), /去词书/);
    assert.match(render(route("#/words")), /开始今天的学习/);
  } finally {
    importData(before);
  }

  const list = render(route("#/words/list"));
  assert.match(list, /搜索生词/);
  assert.match(list, /常错的/);
  assert.match(list, /导出 PDF/);
  assert.match(list, /句子/);
  assert.doesNotMatch(list, /#\/study/);
  assert.doesNotMatch(list, /#\/vocab/);

  const books = render(route("#/words/books"));
  assert.match(books, /韩语词书/);
  assert.match(books, /英语词书/);
  assert.match(books, /TOPIK 初级/);
  assert.match(books, /雅思/);
  assert.doesNotMatch(books, /错词榜/);
  assert.doesNotMatch(books, /本周学了新词/);

  assert.match(render(route("#/study")), /韩语词书/);
  assert.match(render(route("#/vocab")), /搜索生词/);
});

test("words hub is language-aware: English side shows English books and words", () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.activeLang = "en";
    incoming.words = {
      ko: [{ id: "ko:가다", word: "가다", lang: "ko", meaning: "去", due: "2026-01-01", streak: 0, wrongCount: 0 }],
      en: [{ id: "en:abandon", word: "abandon", lang: "en", meaning: "放弃", due: "2026-01-01", streak: 0, wrongCount: 0 }],
    };
    importData(JSON.stringify(incoming));
    const list = render(route("#/words/list"));
    assert.match(list, /abandon/);
    assert.doesNotMatch(list, /가다/);
    const books = render(route("#/words/books"));
    assert.match(books, /雅思/);
    assert.match(books, /考研/);
    assert.match(books, /牛津/);
    assert.match(books, /柯林斯/);
  } finally {
    importData(before);
  }
});

test("import page: no 订阅 section, no subscription records", () => {
  const html = render(route("#/import"));
  assert.doesNotMatch(html, /订阅/);
  assert.doesNotMatch(html, /import-sub/);
});

test("stored subscriptions are dropped on load", () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.subscriptions = [{ id: "sub1", title: "https://example.com/x", status: "not_connected" }];
    importData(JSON.stringify(incoming));
    assert.deepEqual(state.subscriptions, []);
  } finally {
    importData(before);
  }
});

test("books tab: a book with no plan shows 开始背这本, never 这本背完了", () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.plans = {};
    importData(JSON.stringify(incoming));
    const books = render(route("#/words/books"));
    assert.doesNotMatch(books, /这本背完了/);
    assert.match(books, /开始背这本/);
  } finally {
    importData(before);
  }
});
