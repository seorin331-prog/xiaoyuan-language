import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { render } from "../js/views.js";
import { dispatch, onChange } from "../js/dispatch.js";
import { ui } from "../js/session.js";
import { exportData, importData, state } from "../js/store.js";
import { loadWordbook } from "../content/wordbooks/index.js";
import { dayKey } from "../js/util.js";

// Node smoke render: views.js imports cleanly in Node (blank state, no
// localStorage), so the hub's three tabs and the old-page redirects can be
// checked without a browser. Live click-through is still the parent's job.
const route = (hash) => ({ parts: hash.replace(/^#\/?/, "").split("/").filter(Boolean), query: new URLSearchParams() });

test("words hub: three tabs render, old pages redirect to hub tabs", () => {
  const today = render(route("#/words"));
  assert.match(today, /我的单词/);
  assert.match(today, /今天/);
  assert.match(today, /生词本/);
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
  assert.match(list, /导出 PDF/);
  assert.doesNotMatch(list, /常错的/);
  assert.doesNotMatch(list, /按熟悉程度筛选/);
  assert.doesNotMatch(list, /句子/);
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

test("books tab: two-column grid of compact cards, plan lives in the sheet", () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.plans = {};
    importData(JSON.stringify(incoming));
    // Closed: cards show the book only — no inline settings or start buttons.
    const books = render(route("#/words/books"));
    assert.match(books, /books-grid/);
    assert.match(books, /book-card/);
    assert.match(books, /open-book-plan/);
    assert.doesNotMatch(books, /data-act="plan-daily"/);
    assert.doesNotMatch(books, /data-plan-date/);
    assert.doesNotMatch(books, /开始背这本/);
    assert.doesNotMatch(books, /这本背完了/);
    // Open the sheet: no plan yet, so it offers 开始背这本 and never 这本背完了.
    ui.bookPlan = "topik-1";
    const sheet = render(route("#/words/books"));
    assert.match(sheet, /book-sheet-bg/);
    assert.match(sheet, /role="dialog"/);
    assert.match(sheet, /每天新词/);
    assert.match(sheet, /目标日期/);
    assert.match(sheet, /开始背这本/);
    assert.match(sheet, /看词书/);
    assert.doesNotMatch(sheet, /这本背完了/);
  } finally {
    ui.bookPlan = null;
    importData(before);
  }
});

test("book plan sheet: action button follows the book state", () => {
  const before = exportData();
  const today = dayKey();
  const openSheet = (plans) => {
    const incoming = JSON.parse(exportData());
    incoming.plans = plans;
    importData(JSON.stringify(incoming));
    ui.bookPlan = "topik-1";
    return render(route("#/words/books"));
  };
  try {
    // No plan: 开始背这本, never 这本背完了.
    let html = openSheet({});
    assert.match(html, /开始背这本/);
    assert.doesNotMatch(html, /这本背完了/);
    // Plan, today's batch not done: 继续今天的学习.
    html = openSheet({ "topik-1": { bookId: "topik-1", lang: "ko", daily: 20, targetDate: "", nextIndex: 0, days: {} } });
    assert.match(html, /继续今天的学习/);
    // Today's batch done: 今天的新词背完了 + 去复习.
    html = openSheet({ "topik-1": { bookId: "topik-1", lang: "ko", daily: 20, targetDate: "", nextIndex: 20, days: { [today]: { learned: true, learnedCount: 20, reviewed: false, reviewedCount: 0 } } } });
    assert.match(html, /今天的新词背完了/);
    assert.match(html, /去复习/);
    // Whole book done (nextIndex past the book's 894 words): 这本背完了.
    html = openSheet({ "topik-1": { bookId: "topik-1", lang: "ko", daily: 20, targetDate: "", nextIndex: 894, days: {} } });
    assert.match(html, /这本背完了/);
    // 看词书 is always in the sheet.
    assert.match(html, /看词书/);
  } finally {
    ui.bookPlan = null;
    importData(before);
  }
});

test("book plan sheet: changing 每天新词 saves the plan and keeps the sheet open; closing clears it", async () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.plans = {};
    importData(JSON.stringify(incoming));
    ui.bookPlan = "topik-1";
    await dispatch("plan-daily", { dataset: { id: "topik-1", daily: "30" } });
    assert.equal(state.plans["topik-1"]?.daily, 30);
    assert.equal(ui.bookPlan, "topik-1");
    let html = render(route("#/words/books"));
    assert.match(html, /book-sheet-bg/);
    assert.match(html, /class="on" data-act="plan-daily" data-id="topik-1" data-daily="30"/);
    // Changing the target date also saves and keeps the sheet open.
    onChange({ dataset: { planDate: "topik-1" }, value: "2027-03-01" });
    assert.equal(state.plans["topik-1"]?.targetDate, "2027-03-01");
    assert.equal(ui.bookPlan, "topik-1");
    html = render(route("#/words/books"));
    assert.match(html, /book-sheet-bg/);
    assert.match(html, /value="2027-03-01"/);
    // Close the sheet.
    await dispatch("close-book-plan", { dataset: {} });
    assert.equal(ui.bookPlan, null);
    assert.doesNotMatch(render(route("#/words/books")), /book-sheet-bg/);
  } finally {
    ui.bookPlan = null;
    importData(before);
  }
});

test("book plan sheet: same markup on desktop and mobile — CSS switches the presentation", () => {
  const before = exportData();
  try {
    ui.bookPlan = "topik-1";
    // One markup for both viewports: backdrop + dialog + settings + actions.
    const html = render(route("#/words/books"));
    assert.match(html, /book-sheet-bg/);
    assert.match(html, /role="dialog"/);
    assert.match(html, /每天新词/);
    assert.match(html, /目标日期/);
    assert.match(html, /开始背这本/);
    // Narrow screens: bottom sheet; wide screens: centered dialog.
    const css = readFileSync(new URL("../css/app.css", import.meta.url), "utf8");
    assert.match(css, /\.book-sheet-bg\s*\{[^}]*place-items:\s*end center/);
    const wide = css.indexOf("@media (min-width: 621px)");
    assert.ok(wide >= 0, "wide-screen media query exists");
    assert.match(css.slice(wide, wide + 200), /\.book-sheet-bg\s*\{\s*place-items:\s*center;\s*\}/);
  } finally {
    ui.bookPlan = null;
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

test("diary map: locked day cards show just a cute 🔒 badge, no per-card text", () => {
  const html = render(route("#/diary"));
  assert.match(html, /<small><span class="lock-badge">🔒<\/span><\/small>/);
  assert.doesNotMatch(html, /<small>完成第/);
  // No numeric N/6 progress pill anywhere on the map.
  assert.doesNotMatch(html, /day-progress">\d\/6</);
});

test("diary map: a finished day still shows ✓, an unfinished open day shows no progress text", () => {
  const before = exportData();
  try {
    const incoming = JSON.parse(before);
    incoming.diaryDays = { 1: { steps: [0, 1, 2, 3, 4, 5], completedAt: "2026-12-05T10:00:00.000Z" }, 2: { steps: [0] } };
    importData(JSON.stringify(incoming));
    const html = render(route("#/diary"));
    assert.match(html, /<small class="day-progress">✓<\/small>/);
    assert.doesNotMatch(html, /day-progress">\d\/6</);
  } finally {
    importData(before);
  }
});

test("diary page: the side card is gone entirely", () => {
  const html = render(route("#/diary/1/0"));
  assert.doesNotMatch(html, /<aside/);
  assert.doesNotMatch(html, /分钟左右/);
  assert.doesNotMatch(html, /六步都完成/);
  assert.match(html, /01 · 走进剧情/);
});

test("home today-diary card: no N/6 progress, button says 开始今天的旅程", () => {
  const html = render(route("#/"));
  assert.match(html, /今日日记/);
  assert.match(html, /开始今天的旅程/);
  assert.doesNotMatch(html, /开始今天的六步/);
  assert.doesNotMatch(html, /已完成 \d\/6 步/);
  assert.match(html, /TOPIK/);
});

test("wordbook detail: a book opens even when its language is not the active one", async () => {
  // The books tab lists both languages, so 看词书 must not reject a book
  // just because the learner is currently on the other side.
  await loadWordbook("topik-1");
  const before = state.activeLang;
  try {
    state.activeLang = "en";
    const html = render(route("#/wordbook/topik-1"));
    assert.match(html, /TOPIK 初级/);
    assert.doesNotMatch(html, /没有这本词书/);
  } finally {
    state.activeLang = before;
  }
});
