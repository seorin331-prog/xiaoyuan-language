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

  // With a plan, the 今天 tab shows the daily task card (no 去词书 button).
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.plans = { "topik-1": { bookId: "topik-1", lang: "ko", daily: 20, targetDate: "", nextIndex: 0, days: {} } };
    importData(JSON.stringify(incoming));
    assert.doesNotMatch(render(route("#/words")), /去词书/);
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
      ko: [{ id: "ko:가다", word: "가다", lang: "ko", meaning: "去", streak: 0, wrongCount: 0 }],
      en: [{ id: "en:abandon", word: "abandon", lang: "en", meaning: "放弃", streak: 0, wrongCount: 0 }],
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

test("review chooser: scope + count chips, live pool count, no 到期 anywhere", () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.activeLang = "ko";
    incoming.words = {
      ko: [
        { id: "ko:가다", word: "가다", lang: "ko", meaning: "去", streak: 0, wrongCount: 3, learnedDate: "2026-01-03", bookId: "topik-1" },
        { id: "ko:오다", word: "오다", lang: "ko", meaning: "来", streak: 2, wrongCount: 0, learnedDate: "2026-01-01", bookId: "topik-1" },
      ],
      en: [],
    };
    importData(JSON.stringify(incoming));
    const html = render(route("#/review"));
    assert.match(html, /想练哪些词/);
    assert.match(html, /全部已学的/);
    assert.match(html, /常错的/);
    assert.match(html, /还没掌握的/);
    assert.match(html, /今天新学的/);
    assert.match(html, /TOPIK 初级/);
    assert.match(html, /这次会练 2 个词/);
    assert.match(html, /开始复习/);
    assert.doesNotMatch(html, /到期/);
    assert.doesNotMatch(html, /间隔复习/);
  } finally {
    importData(before);
  }
});

test("review chooser with an empty vocab book asks the user to learn first", () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.words = { ko: [], en: [] };
    importData(JSON.stringify(incoming));
    assert.match(render(route("#/review")), /先去学点新词吧/);
  } finally {
    importData(before);
  }
});

test("today tab counts unmastered words and links to 复习, never 到期", () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.activeLang = "ko";
    incoming.plans = { "topik-1": { bookId: "topik-1", lang: "ko", daily: 20, targetDate: "", nextIndex: 0, days: {} } };
    incoming.words = {
      ko: [
        { id: "ko:가다", word: "가다", lang: "ko", meaning: "去", streak: 0, wrongCount: 0 },
        { id: "ko:오다", word: "오다", lang: "ko", meaning: "来", streak: 2, wrongCount: 0 },
      ],
      en: [],
    };
    importData(JSON.stringify(incoming));
    const html = render(route("#/words"));
    assert.match(html, /还有 1 个词没掌握/);
    assert.match(html, /去复习/);
    assert.doesNotMatch(html, /到期/);
    assert.doesNotMatch(html, /复习到期的/);
    const list = render(route("#/words/list"));
    assert.doesNotMatch(list, /到期/);
    assert.doesNotMatch(list, /下次 /);
  } finally {
    importData(before);
  }
});

test("stored due dates are dropped on load", () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.words = {
      ko: [{ id: "ko:가다", word: "가다", lang: "ko", meaning: "去", due: "2026-01-01", intervalIndex: 2, intervalDays: 2, streak: 0, wrongCount: 0 }],
      en: [],
    };
    importData(JSON.stringify(incoming));
    assert.equal(state.words.ko[0].due, undefined);
    assert.equal(state.words.ko[0].intervalIndex, undefined);
    assert.equal(state.words.ko[0].intervalDays, undefined);
    assert.equal(state.words.ko[0].streak, 0, "streak and wrongCount survive the purge");
  } finally {
    importData(before);
  }
});

test("diary map: locked day cards show just 🔒, no per-card text", () => {
  const html = render(route("#/diary"));
  assert.match(html, /<small>🔒<\/small>/);
  assert.doesNotMatch(html, /<small>完成第/);
});
