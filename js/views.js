import { catalog, pieceById, sceneById } from "../content/index.js";
import { getWordbookWords, loadWordbook, loadedWordbooks, resetWordbookLoad, wordbookById, wordbookLoadFailed, wordbookMeta } from "../content/wordbooks/index.js";
import { GRAMMAR_CATEGORIES, GRAMMAR_TOTAL, filterGrammar, getGrammar, grammarLoadFailed, levelBand, loadAllGrammar } from "../content/grammar/index.js";
import { indexWordbook } from "./lexicon.js";
import { dayScene, scene, xiaoyuan } from "./art.js";
import { bar, page, playerHtml, steps, subHidden } from "./bits.js";
import { t } from "./i18n.js";
import { dayDone, dayUnlocked, familiarity, lessonDone, masteredCount, recommendLesson, streakFrom, weekCount } from "./progress.js";
import { ui } from "./session.js";
import { DAILY_OPTIONS, buildChoices, ensurePlan, learnBatch, meaningPool, pickReviewPool, planDay, planProgress, quizableWords, remainingNewToday, reviewQuizKind, studyStreak, todayTasks, weekReport } from "./study-plan.js";
import { findStoredWord, hasWord, lessonProgress, state } from "./store.js";
import { syncStatusText } from "./cloud.js";
import { mapStoryLevel, storyLevels } from "./story.js";
import { fetchNews, formatEtymology, getNewsArticle, newsDetail, newsGrammarDetail, newsLearn, newsPiece } from "./news.js";
import { renderGrammarGuide } from "./api.js";
import { linkify, longestWord } from "./util.js";
import { highlightEnding, matchDialogueLines } from "./grammar-match.js";
import { dayKey, esc, highlightStory } from "./util.js";
import { VOICES } from "./voices.js";
import { PRACTICE_STEP_LABELS, RETELL_OPENER, getPhrases, getPreviewWords, getSegments, lineKey, segKey, segStepsOf, segmentDone, translationStatus } from "./listen-flow.js";

const KO_STEPS = ["走进剧情", "遇见新词", "听懂对话", "拆解语法", "自己表达", "回顾收获"];

export function render(route) {
  const [name, a, b] = route.parts;
  if (!name) return home();
  if (name === "words") return wordsHub(a);
  if (name === "study") return wordsHub("books");
  if (name === "modules") return study();
  if (name === "favorites") return favorites();
  if (name === "learn") return learnPage(a);
  if (name === "story") return storyPage();
  if (name === "news") return a ? newsArticle(a) : newsList();
  if (name === "hangul") return hangul();
  if (name === "diary") return diary(a, b);
  if (name === "wordbook") return a ? wordbookDetail(a) : wordbookList();
  if (name === "vocab") return wordsHub("list");
  if (name === "review") return review();
  if (name === "shop") return shop();
  if (name === "grammar") return grammar();
  if (name === "cafe") return cafe(a);
  if (name === "radio") return radio();
  if (name === "reading") return reading();
  if (name === "practice") return practice(route.query);
  if (name === "library") return library(route.query);
  if (name === "listen") return listen(route);
  if (name === "import") return importer();
  if (name === "articles") return articles();
  if (name === "drama") return drama();
  if (name === "podcast") return podcast();
  if (name === "passive") return passive();
  if (name === "me") return me();
  if (name === "stats") return stats();
  if (name === "source") return source(a);
  return page("小源语言", "没有这一页", `<p><a href="#/">回首页</a></p>`);
}

function lang() { return state.activeLang; }
function uiLang() { return state.settings.uiLang || "zh"; }
function words() { return state.words[lang()] || []; }
function findPiece(id) { return pieceById(id) || state.imports.find((item) => item.id === id) || null; }
function linesOf(piece) { return state.edits[piece.id] || piece.lines || []; }

function weekKeys() {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - 6 + index);
    return dayKey(date);
  });
}

function home() {
  const ko = lang() === "ko";
  const dayNo = Math.min(Math.max(nextOpenDay(), 1), 90);
  const day = catalog.diary[dayNo - 1];
  const lesson = recommendLesson(catalog.lessons, state.lessons);
  const doneDays = catalog.diary.filter((item) => dayDone(state, item.day)).length;
  const englishDone = catalog.lessons.filter((item) => lessonDone(state.lessons[item.id])).length;
  const dates = new Set(state.checkins.map((item) => item.date));
  const pulse = studyPulse();
  const weekDone = pulse.week;
  const preview = words().slice(0, 5);
  const href = ko ? `#/diary/${dayNo}/0` : `#/listen/${lesson.id}/transcript`;
  const action = ko ? "从地图开始今天 →" : "开始今天的听力 →";
  const face = ui.mood === "celebrate" ? "celebrate" : "happy";
  return `<header class="greet"><div><div class="eyebrow">${ko ? `A LITTLE KOREAN · DAY ${String(dayNo).padStart(2, "0")}` : "REAL ENGLISH · LISTEN & LEARN"}</div>
    <h1 class="title">${ko ? "早上好，小源" : "今天想听点什么？"}</h1>
    <p class="sub">${ko ? "跟着小源在澄桥生活 90 天，每天学会一句能用的话。" : "从你感兴趣的内容出发，听懂一句，再把它练会。"}</p></div><div class="greet-avatar">${xiaoyuan(face)}</div></header>
    ${ko ? `<section class="card today-diary"><div class="today-diary-copy"><span class="pill">今日日记 · 第 ${dayNo} 天 · 约 ${day.minutes} 分钟</span><h2>${esc(day.title)}</h2><p>${esc(day.scene)}</p><p class="muted">TOPIK ${day.level} 级</p></div><a class="primary" href="#/diary/${dayNo}/0">开始今天的旅程 →</a></section>` : `<section class="hero"><div class="hero-copy"><span class="pill">今日精听 · LS100 四步</span><h2>${lesson.title} · ${lesson.cefr}</h2><p>先看转录，再分段练习，最后用自己的话复述出来。使用原创示例，或导入自己的真实材料。</p><a class="primary hero-cta" href="${href}">${action}</a></div><div class="hero-art">${scene("cup", dayNo)}</div></section>`}
    ${ko ? newsHomeSection() : ""}
    ${todayTaskCard()}
    <div class="section-head"><h3>学习进度</h3><span class="pill">${ko ? `${doneDays}/90 天已完成` : `${englishDone}/${catalog.lessons.length} 段已完成`}</span></div>
    <div class="stats grid"><div class="stat"><div class="stat-icon">◷</div><div><small>学习分钟</small><b>${Math.round(state.stats.studyMs / 60000)}</b></div></div><div class="stat"><div class="stat-icon">✦</div><div><small>已收词句</small><b>${words().length + state.sentences.filter((item) => item.lang === lang()).length}</b></div></div><div class="stat"><div class="stat-icon">♧</div><div><small>连续打卡 · 本周</small><b>${pulse.streak} 天 · ${pulse.week}/7</b></div></div></div>
    ${ko ? "" : `<div class="section-head"><h3>精选 ${catalog.lessons.length} 段 · A1—B1</h3><button type="button" class="ghost" data-go="#/library">全部内容 →</button></div><div class="modules">${catalog.lessons.map((item, index) => `<a class="card module" href="#/listen/${item.id}/transcript">${artCopy("cup", index, item.title, `${item.cefr} · ${item.theme} · 约 ${item.minutes} 分钟`, lessonDone(state.lessons[item.id]) ? "四步完成" : `${(state.lessons[item.id]?.steps || []).length}/4`)}</a>`).join("")}</div><div class="card"><div class="progress-top"><span>本周打卡</span><b>${weekDone}/7 天</b></div><div class="weekDays">${weekKeys().map((date) => `<span class="pill">${date.slice(8)} ${dates.has(date) ? "✓" : ""}</span>`).join(" ")}</div></div>`}
    <div class="section-head"><h3>我的单词</h3><button type="button" class="ghost" data-go="#/words/list">查看全部 →</button></div>
    <div class="card">${preview.length ? preview.map((word) => `<button type="button" class="pill" data-act="word" data-word="${esc(word.word)}" data-lang="${lang()}">${esc(word.word)} · ${esc(word.meaning || "")}</button>`).join("　") : emptyState("vocab", "生词本还是空的。去日记或听力里点一个词，小源会帮你收好。")}</div>`;
}

function studyPulse() {
  const dates = state.checkins.map((item) => item.date);
  const today = dayKey();
  return { streak: streakFrom(dates, today), week: weekCount(dates, today) };
}

function todayTaskCard(place = "home") {
  const today = dayKey();
  const tasks = todayTasks(state, today);
  const plans = tasks.plans.filter((plan) => plan.lang === lang());
  const streak = studyStreak(state, today);
  const unmastered = lang() === "ko" ? tasks.unmasteredKo : tasks.unmasteredEn;
  if (!plans.length) {
    return `<section class="card task-card"><div><h3>📖 我的单词</h3><p class="sub">选一本词书，每天背 20 个新词，翻卡片记意思。全部免费，不限量。</p></div><a class="primary" href="#/words/books">选一本词书开始 →</a></section>`;
  }
  const remaining = plans.reduce((sum, plan) => sum + (plan.days?.[today]?.learned ? 0 : remainingNewToday(plan, wordbookById(plan.bookId)?.count || 0)), 0);
  const firstOpen = plans.find((plan) => !(plan.days?.[today]?.learned));
  const sub = remaining > 0
    ? `还剩 ${remaining} 个新词${unmastered > 0 ? ` · 还有 ${unmastered} 个词没掌握` : ""}`
    : unmastered > 0 ? `今天的新词都背完了，还有 ${unmastered} 个词没掌握` : "今天的新词都背完了，小源给你点赞 ✦";
  return `<section class="card task-card"><div><h3>📖 今天的单词任务 ${streak ? `<span class="pill">🔥 已连续 ${streak} 天</span>` : ""}</h3><p class="sub">${sub}</p></div><div class="bar">${firstOpen ? `<a class="primary" href="#/learn/${esc(firstOpen.bookId)}">开始今天的学习 →</a>` : ""}<a class="secondary" href="#/review">去复习</a>${place === "hub" ? "" : `<a class="ghost" href="#/words">我的单词</a>`}</div></section>`;
}

function koreanToday() {
  const day = nextOpenDay();
  const item = catalog.diary[day - 1];
  return { title: `第 ${day} 天 · ${item.title}`, copy: item.scene, href: `#/diary/${day}/0`, action: dayDone(state, day) ? "再看一遍" : "开始今天的旅程" };
}

function englishToday() {
  const item = recommendLesson(catalog.lessons, state.lessons);
  const done = Object.values(state.lessons).filter(lessonDone).length;
  return { title: `${item.cefr} · ${item.title}`, copy: `${item.summary} 已完成 ${done} / ${catalog.lessons.length} 段。`, href: `#/listen/${item.id}/transcript`, action: "开始精听" };
}

function nextOpenDay() {
  const open = catalog.diary.find((day) => dayUnlocked(state, day.day) && !dayDone(state, day.day));
  return open?.day || catalog.diary.filter((day) => dayDone(state, day.day)).length || 1;
}

function artCopy(kind, seed, title, copy, status) {
  return `<span class="module-art">${scene(kind, seed)}</span><span class="module-copy"><b>${esc(title)}</b><small>${esc(copy)}</small><em>${esc(status)}</em></span>`;
}

function emptyState(kind, line, expression = "cheer") {
  const picture = kind === "face" ? xiaoyuan(expression) : scene(kind);
  return `<div class="empty-state">${picture}<p>${esc(line)}</p></div>`;
}

function takeCheer() {
  const cheer = ui.cheer;
  ui.cheer = null;
  if (!cheer) return "";
  return `<aside class="cheer" id="step-feedback">${xiaoyuan(cheer.mood)}<p>${esc(cheer.text)}</p></aside>`;
}

function study() {
  const ko = lang() === "ko";
  const doneDays = catalog.diary.filter((item) => dayDone(state, item.day)).length;
  const favCount = Object.keys(state.listenFavs || {}).filter((k) => state.listenFavs[k]).length;
  const favStatus = favCount ? `已收藏 ${favCount} 句` : "还没有收藏";
  const items = ko
    ? [["plan", "我的单词", "#/words/books", "选词书、定每天新词量，翻卡片背词", "随时复习"], ["review", "我的收藏", "#/favorites", "精听和日记里收藏的句子", favStatus], ["hangul", "40音", "#/hangul", "21 个元音、19 个辅音", "认读 · 听辨"], ["diary", "日记地图", "#/diary", "90 天六步，按顺序解锁", `${doneDays}/90 天`], ["news", "今日热点", "#/news", "每天 4 篇 Naver 热点新闻，精读 + TOPIK 背词", "每天更新"], ["shop", "词汇商店", "#/shop", "教材、场景词包", "按天解锁"], ["grammar", "语法库", "#/grammar", "基础句型、例句、练习", "跟着日记打开"], ["cafe", "咖啡馆", "#/cafe", "原创生活情境", `${catalog.scenes.length} 个场景`], ["story", "自选词汇生成文章", "#/story", "选类型，朗读，目标词高亮", "免费生成"], ["radio", "小源电台", "#/radio", "原创访谈，逐句精听", `${catalog.radios.length} 段`], ["reading", "书店阅读", "#/reading", "短文和样题", "TOPIK 入门"], ["practice", "综合练习", "#/practice", "听、说、写、打字", "今天的词"], ["wordbook", "单词本", "#/wordbook", "TOPIK 初级 · 中级 · 高级", "5,708 词 · 3 本"], ["import", "导入资料", "#/import", "本地文件，生成练习", "留在这台设备"], ["articles", "文章库", "#/articles", "VOA、BBC、TED、维基百科，自己挑文章来学", "粘链接抓正文"]]
    : [["plan", "我的单词", "#/words/books", "选词书、定每天新词量，翻卡片背词", "随时复习"], ["review", "我的收藏", "#/favorites", "精听和日记里收藏的句子", favStatus], ["library", "听力内容库", "#/library", "原创 A1—B1 材料", `${catalog.lessons.length} 段`], ["import", "导入资料", "#/import", "音频、视频、文本", "留在这台设备"], ["articles", "文章库", "#/articles", "VOA、BBC、TED、维基百科，自己挑文章来学", "粘链接抓正文"], ["cup", "LS100 练习", "#/library", "盲听、精听、跟读", "从一段开始"], ["story", "自选词汇生成文章", "#/story", "选类型，朗读，目标词高亮", "免费生成"], ["passive", "熏听单", "#/passive", "连续播放", "单独计时"], ["drama", "剧集精听", "#/drama", "情景喜剧到职场", `${catalog.dramas.filter((item) => item.lang === "en").length} 段`], ["podcast", "播客精听", "#/podcast", "只练一小段", "短材料"], ["wordbook", "单词本", "#/wordbook", "雅思 / 考研 / 牛津 / 柯林斯", "14,941 词 · 4 本"]];
  return `<div class="eyebrow">LEARNING MODULES</div><h1 class="page-title">学习模块</h1><p class="page-desc">先把第一版闭环学扎实，更多内容从这里进入。</p><div class="modules">${items.map(([kind, title, href, copy, status]) => `<a class="card module" href="${href}">${artCopy(kind, 0, title, copy, status)}</a>`).join("")}</div>`;
}

// 我的收藏:把所有地方收藏过的句子(精听、日记;韩语、英语)收在一页,
// 按材料分组,点一句打开它的讲解底页。解不出来的收藏(材料或句子
// 没了)直接跳过,不报错也不留空行。
function favPiece(id) {
  const found = pieceById(id) || state.imports.find((item) => item.id === id);
  if (found) return { ...found, lang: found.lang || "en", lines: state.edits[id] || found.lines || [] };
  const newsMatch = /^news-(.+)$/.exec(id || "");
  if (newsMatch) {
    const art = getNewsArticle(newsMatch[1]);
    if (art) return newsPiece(art);
  }
  const dayMatch = /^day-(\d+)$/.exec(id || "");
  if (dayMatch) {
    const day = catalog.diary[Number(dayMatch[1]) - 1];
    if (day) return { id: `day-${day.day}`, title: `第 ${day.day} 天 · ${day.title}`, lang: "ko", lines: state.edits[`day-${day.day}`] || day.lines };
  }
  return null;
}

export function favoriteGroups() {
  const favs = state.listenFavs || {};
  const groups = new Map();
  for (const [key, value] of Object.entries(favs)) {
    if (!value) continue;
    const sep = key.lastIndexOf(":");
    if (sep < 0) continue;
    const pieceId = key.slice(0, sep);
    const lineIdx = Number(key.slice(sep + 1));
    if (!Number.isInteger(lineIdx)) continue;
    const piece = favPiece(pieceId);
    if (!piece) continue;
    const line = (state.edits[piece.id] || piece.lines || [])[lineIdx];
    if (!line) continue;
    if (!groups.has(piece.id)) groups.set(piece.id, { piece, items: [], latest: 0 });
    const group = groups.get(piece.id);
    group.items.push({ lineIdx, line });
    group.latest = Math.max(group.latest, value.at || 0);
  }
  const list = [...groups.values()];
  for (const group of list) group.items.sort((a, b) => a.lineIdx - b.lineIdx);
  list.sort((a, b) => b.latest - a.latest);
  return list;
}

function favorites() {
  const groups = favoriteGroups();
  const total = groups.reduce((n, group) => n + group.items.length, 0);
  if (!groups.length) {
    return page("学习模块", "我的收藏", `<p class="page-desc">精听和日记里点 ☆ 收藏的句子，都会出现在这里，韩语和英语放在一起。</p>${emptyState("face", "还没有收藏的句子，去精听或日记里点 ☆ 收藏吧。", "cheer")}`);
  }
  return page("学习模块", "我的收藏", `<p class="page-desc">一共收藏了 ${total} 句，点一句就能打开它的讲解底页，听一听、看一看。</p>${groups.map((group) => `<section class="card fav-group"><header class="fav-group-head"><b>${esc(group.piece.title)}</b><span class="pill">${group.piece.lang === "ko" ? "韩语" : "英语"}</span><span class="muted">${group.items.length} 句</span></header><div class="fav-sentences">${group.items.map(({ lineIdx, line }) => `<div class="fav-row"><button type="button" class="fav-sentence" data-act="fav-open" data-id="${esc(group.piece.id)}" data-line="${lineIdx}"><span class="fav-text">${esc(line.text || "")}</span>${line.zh ? `<span class="fav-zh">${esc(line.zh)}</span>` : ""}</button><button type="button" class="secondary fav-unfav" data-act="fav-line" data-id="${esc(group.piece.id)}" data-line="${lineIdx}" aria-label="取消收藏">★ 已收藏</button></div>`).join("")}</div></section>`).join("")}`);
}

function daysUntil(target, today) {
  if (!target) return null;
  const [y, m, d] = target.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  if (!y || !m || !d) return null;
  return Math.round((new Date(y, m - 1, d) - new Date(ty, tm - 1, td)) / 86400000);
}

// Books tab: the card shows the book only (title, word count, progress).
// The plan (daily count, target date, start button) lives in the bottom
// sheet that opens when the card is tapped.
function planBookCard(book) {
  const progress = planProgress(state, book.id, book.count);
  const pct = book.count ? Math.round((progress.learned / book.count) * 100) : 0;
  return `<article class="card book-card" data-act="open-book-plan" data-id="${esc(book.id)}"><div class="plan-head"><b>${esc(book.title)}</b><span class="pill">${book.count} 个词</span></div>
    <div class="progress"><span style="width:${pct}%"></span></div>
    <p class="progress-top"><span>已学 ${progress.learned} · 掌握 ${progress.mastered}</span><b>${pct}%</b></p></article>`;
}

// Book-plan sheet on #/words/books. Rendered in the page (not the global
// #sheet) so a settings change re-renders it still open on the same book:
// plan-daily / plan-date save and call render(), and ui.bookPlan is still
// set. Narrow screens get a bottom sheet; wide screens a centered dialog —
// the markup is identical, only the CSS presentation switches.
function bookPlanSheet() {
  const book = wordbookById(ui.bookPlan || "");
  if (!book) return "";
  const today = dayKey();
  const plan = state.plans?.[book.id];
  const doneToday = plan?.days?.[today]?.learned;
  // No plan yet means nothing is done: remainingNewToday returns 0 without
  // one, so an unstarted book must never show "这本背完了 ✓".
  const left = plan ? remainingNewToday(plan, book.count) : Infinity;
  const until = daysUntil(plan?.targetDate, today);
  const action = left <= 0
    ? `<span class="pill">这本背完了 ✓</span>`
    : doneToday
      ? `<span class="pill">今天的新词背完了 ✓</span><a class="secondary" href="#/review">去复习</a>`
      : `<a class="primary" href="#/learn/${esc(book.id)}">${plan ? "继续今天的学习 →" : "开始背这本 →"}</a>`;
  return `<div class="book-sheet-bg"><div class="modal book-sheet" role="dialog" aria-modal="true" aria-label="${esc(book.title)} · 背词计划"><button type="button" class="modal-x" data-act="close-book-plan" aria-label="关闭">×</button>
    <header class="book-sheet-head"><h2>${esc(book.title)}</h2><span class="pill">${book.count} 个词</span></header>
    <p class="sub">${esc(book.desc)}</p>
    <div class="book-plan-box">
      <div class="bar"><span class="book-plan-label">每天新词</span><div class="seg" role="group" aria-label="每天新词">${DAILY_OPTIONS.map((n) => `<button type="button" class="${(plan?.daily || 20) === n ? "on" : ""}" data-act="plan-daily" data-id="${esc(book.id)}" data-daily="${n}">${n}</button>`).join("")}</div></div>
      <div class="bar"><label>目标日期 <input type="date" data-plan-date="${esc(book.id)}" value="${esc(plan?.targetDate || "")}"></label>${until !== null ? `<span class="pill">${until < 0 ? "已过目标日期" : until === 0 ? "就是今天" : `还有 ${until} 天`}</span>` : ""}</div>
    </div>
    <div class="bar">${action}<a class="ghost" href="#/wordbook/${esc(book.id)}">看词书</a></div></div></div>`;
}

// 我的单词 hub: one page, three tabs. #/words = 今天， #/words/list = 词库，
// #/words/books = 词书. #/study and #/vocab render the hub on the matching
// tab instead of their old separate pages. Learning (#/learn) and review
// (#/review) stay separate session pages. Language-aware: words() and
// wordbookMeta are already per-language, so the English side shows the
// English books and saved words with no extra branching.
function wordsHub(tab) {
  const current = tab === "list" || tab === "books" ? tab : "today";
  const tabs = [["today", "今天", "#/words"], ["list", "生词本", "#/words/list"], ["books", "词书", "#/words/books"]];
  const bar = `<div class="tabs words-tabs">${tabs.map(([id, label, href]) => `<a class="${current === id ? "primary" : "secondary"}" href="${href}">${label}</a>`).join("")}</div>`;
  if (current === "list") return wordsListTab(bar);
  if (current === "books") return wordsBooksTab(bar);
  return wordsTodayTab(bar);
}

function wordsTodayTab(bar) {
  const today = dayKey();
  const report = weekReport(state, today);
  const streak = studyStreak(state, today);
  return page("MY WORDS", "我的单词", `${bar}
    <div class="stats grid"><div class="stat"><div class="stat-icon">🔥</div><div><small>连续打卡</small><b>${streak} 天</b></div></div><div class="stat"><div class="stat-icon">✦</div><div><small>本周学了新词</small><b>${report.learnedWeek} 个</b></div></div><div class="stat"><div class="stat-icon">↻</div><div><small>本周复习了</small><b>${report.reviewedWeek} 个</b></div></div></div>
    ${todayTaskCard("hub")}`);
}

function wordSourceLabel(word) {
  if (word.bookId) return wordbookById(word.bookId)?.title || "词书";
  return word.sourceLesson || "";
}

function wordListHtml(list) {
  if (!list.length) return emptyState("vocab", "生词本还是空的。去日记或听力里点一个词，小源会帮你收好。");
  return list.map((word) => `<article class="card" data-text="${esc(`${word.word} ${word.meaning}`)}" data-fam="${esc(familiarity(word))}" data-wrong="${word.wrongCount || 0}" data-word="${esc(word.word)}" data-lang="${esc(word.lang)}"><button type="button" class="word" data-act="word" data-word="${esc(word.word)}" data-lang="${word.lang}" data-sentence="${esc(word.sourceSentence || "")}"><b>${esc(word.word)}</b></button><p>${esc(word.meaning)}</p><small>${esc(wordSourceLabel(word))} · ${esc(familiarity(word))}</small></article>`).join("");
}

function wordsListTab(bar) {
  const list = words();
  return page(lang() === "ko" ? "韩语" : "英语", "我的单词", `${bar}<div class="page-hero">${scene("vocab")}<p>把课文里想记住的词收在这里，随时都可以复习。</p></div><div class="bar vocab-bar"><input id="word-search" class="pill-input" placeholder="🔍 搜索生词…" data-act="filter-words"><button type="button" class="secondary" data-act="print-vocab">导出 PDF</button><span id="pdf-status" class="sub"></span><a class="secondary" href="#/review">去复习</a></div>
  <div class="cards" id="word-list">${wordListHtml(list)}</div>`);
}

function wordsBooksTab(bar) {
  const koBooks = wordbookMeta.filter((book) => book.lang === "ko");
  const enBooks = wordbookMeta.filter((book) => book.lang === "en");
  return page("MY WORDS", "我的单词", `${bar}<p class="page-desc">选一本词书，定好每天新词量。每天翻卡片记意思，不认识和模糊的会再来一轮，直到全部认识；想复习了，随时去复习。全部免费，不限量。</p>
    <div class="section-head"><h3>韩语词书</h3></div><div class="books-grid">${koBooks.map(planBookCard).join("")}</div>
    <div class="section-head"><h3>英语词书</h3></div><div class="books-grid">${enBooks.map(planBookCard).join("")}</div>${bookPlanSheet()}`);
}

function learnPage(bookId) {
  const book = wordbookById(bookId);
  if (!book) return page("背词", "没有这本词书", `<a href="#/words/books">回我的单词</a>`);
  const words = getWordbookWords(bookId);
  if (!words) {
    if (wordbookLoadFailed(bookId)) {
      return page(book.lang === "ko" ? "한국어" : "ENGLISH", book.title, `<p class="page-desc">${esc(book.desc)}</p><p class="warn">词书没有打开，可能是网络问题。</p><div class="bar"><button type="button" class="primary" data-act="wordbook-retry" data-id="${esc(bookId)}">再试一次</button><a class="secondary" href="#/words/books">回我的单词</a></div>`);
    }
    loadWordbook(bookId).then((loaded) => {
      if (loaded) indexWordbook(loaded, book.lang, book.title);
      if ((location.hash || "").startsWith(`#/learn/${bookId}`)) window.dispatchEvent(new Event("hashchange"));
    });
    return page(book.lang === "ko" ? "한국어" : "ENGLISH", book.title, `<p class="page-desc">${esc(book.desc)}</p><p class="sub">正在打开词书（${book.count} 个词）…</p>`);
  }
  indexWordbook(words, book.lang, book.title);
  const today = dayKey();
  const plan = ensurePlan(state, bookId, book.lang);
  const day = planDay(plan, today);
  if (day.learned) {
    return page(book.lang === "ko" ? "한국어" : "ENGLISH", `${book.title} · 今天完成`, `<p>今天的 ${day.learnedCount || plan.daily} 个新词都认识了 ✓</p><p class="sub">不认识和模糊的词都记在生词本里了，复习的时候再练一遍。</p><div class="bar"><a class="primary" href="#/review">去复习 →</a><a class="secondary" href="#/words/books">回我的单词</a></div>`);
  }
  let session = ui.learn;
  if (!session || session.bookId !== bookId || session.done) {
    const batch = learnBatch(words, plan);
    if (!batch.length) return page(book.lang === "ko" ? "한국어" : "ENGLISH", book.title, `<p>这本词书已经背完了 ✓</p><p class="sub">想再来一遍，可以去词书里随便翻，或者换一本开始。</p><div class="bar"><a class="primary" href="#/words/books">回我的单词</a><a class="secondary" href="#/wordbook/${esc(bookId)}">回词书</a></div>`);
    session = ui.learn = { bookId, lang: book.lang, items: batch, i: 0, flipped: false, round: 1, grades: {}, done: false, total: batch.length };
  }
  const item = session.items[session.i];
  const known = session.items.filter((entry) => session.grades[entry.word] === 2).length;
  const stored = findStoredWord(book.lang, item.word);
  const fam = stored ? familiarity(stored) : "新词";
  const pron = item.ipa || item.rom || "";
  const front = `<div class="vocab-card-front"><small>先在心里想一遍意思</small><b>${esc(item.word)}</b><button type="button" class="secondary" data-act="say-word" data-text="${esc(item.word)}" data-lang="${book.lang}">🔊 听发音</button><small>轻触卡片，翻看词义</small></div>`;
  const back = `<div class="vocab-card-back"><b>${esc(item.word)}</b><p>${esc(item.zh)}</p><small>${esc([pron, item.pos].filter(Boolean).join(" · "))} · ${fam}</small>${item.example ? `<small>“${esc(item.example)}”${item.exampleZh ? ` · ${esc(item.exampleZh)}` : ""}</small>` : ""}<button type="button" class="secondary" data-act="word" data-book="1" data-word="${esc(item.word)}" data-lang="${book.lang}" data-sentence="${esc(item.example || "")}" data-zh="${esc(item.exampleZh || "")}">✦ 让小源再讲细一点</button></div>`;
  return `<div class="eyebrow">${book.lang === "ko" ? "한국어" : "ENGLISH"} · ${esc(book.title)}</div><h1 class="page-title">今天的新词</h1>
    <div class="vocab-swipe" data-learn-swipe><div class="vocab-swipe-top"><span class="pill">第 ${session.i + 1} / ${session.total} 张 · 第 ${session.round} 轮</span><span>已认识 ${known} / ${session.total}</span></div>
    <article class="vocab-study-card" data-act="learn-flip">${session.flipped ? back : front}</article>
    <div class="vocab-swipe-controls learn-controls"><button type="button" class="secondary" data-act="learn-move" data-dir="-1" ${session.i === 0 ? "disabled" : ""}>← 上一个</button>
    ${session.flipped ? `<button type="button" class="primary" data-act="learn-grade" data-grade="2">认识</button><button type="button" class="secondary" data-act="learn-grade" data-grade="1">模糊</button><button type="button" class="secondary" data-act="learn-grade" data-grade="0">不认识</button>` : `<button type="button" class="primary" data-act="learn-flip">翻面看意思</button>`}
    <button type="button" class="secondary" data-act="learn-move" data-dir="1" ${session.i === session.items.length - 1 ? "disabled" : ""}>下一个 →</button></div>
    <p class="vocab-swipe-hint">不认识和模糊的会再来一轮，直到全部认识。今天的新词背完，才算完成。</p></div>`;
}

function storyPage() {
  const story = ui.story;
  const storyLang = story.lang || lang();
  const level = mapStoryLevel(story.level || (storyLang === "ko" ? "TOPIK 1" : "A1 入门"), storyLang);
  const typed = story.words.join(", ") || words().map((word) => word.word).join(", ");
  const types = ["日常故事", "旅行日记", "职场对话", "面试场景", "新闻短文", "校园生活"];
  const status = story.status || "文章由共享豆包服务生成。韩语按 TOPIK 1–6 严格控制难度，英语按 CEFR 等级生成。点击朗读可听语音。";
  return `<div class="eyebrow">VOCABULARY → STORY</div><h1 class="page-title">用自己的词汇生成文章</h1><p class="page-desc">选语言、文章类型和难度。韩语按 TOPIK 1–6 判定水平，英语按 CEFR 等级。目标词会在文中高亮，也可以直接朗读。</p><div class="card"><div class="grid two"><label>学习语言<select id="storyLang" data-act="story-lang" style="display:block;width:100%;margin-top:6px"><option value="ko" ${storyLang === "ko" ? "selected" : ""}>韩语</option><option value="en" ${storyLang === "en" ? "selected" : ""}>英语</option></select></label><label>文章类型<select id="storyType" style="display:block;width:100%;margin-top:6px">${types.map((type) => `<option ${type === story.type ? "selected" : ""}>${type}</option>`).join("")}</select></label><label>难度<select id="storyLevel" style="display:block;width:100%;margin-top:6px">${storyLevels(storyLang).map(([value, label]) => `<option value="${value}" ${value === level ? "selected" : ""}>${label}</option>`).join("")}</select></label><label>要练习的词汇</label></div><textarea id="storyWords" rows="3" style="width:100%;margin-top:12px" placeholder="输入单词，用逗号或空格分开；也可从我的单词带入">${esc(typed)}</textarea><div class="bar"><button type="button" class="primary" data-act="generate-story">✦ 生成文章</button><button type="button" class="secondary" data-act="read-story" ${story.text ? "" : "disabled"}>🔊 朗读</button><button type="button" class="secondary" data-act="stop">■ 停止</button></div><p id="storyStatus" class="sub">${esc(status)}</p>${story.text ? `<article class="card bodycopy" id="storyResult">${highlightStory(story.text, story.words).html}</article>${storyExtras(story)}` : `<div id="storyResult"></div>`}</div>`;
}

// 生成文章的附加块,顺序固定:整篇中文翻译在文章下面,韩语再加本文语法。
// 英语只有翻译,没有语法。内容都存在 ui.story 里,重画也不会丢。
function storyExtras(story) {
  const zhLines = (story.zh || "").split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const zh = story.zhState === "failed"
    ? `<p><button type="button" class="secondary" data-act="story-retry-zh">翻译没取到，点一下重试</button></p>`
    : zhLines.length
      ? zhLines.map((line, i) => (i === 0 ? `<p><b>${esc(line)}</b></p>` : `<p>${esc(line)}</p>`)).join("")
      : `<p class="muted">正在翻译…</p>`;
  const zhBlock = `<article class="card story-zh" id="storyZh"><h2>中文翻译</h2>${zh}</article>`;
  if (story.lang !== "ko") return zhBlock;
  const points = story.grammar || [];
  const grammar = story.grammarState === "failed"
    ? `<p><button type="button" class="secondary" data-act="story-retry-grammar">语法没取到，点一下重试</button></p>`
    : points.length
      ? points.map((point) => `<div class="story-grammar-point"><b>${esc(point.pattern)}</b><p>${esc(point.note)}</p></div>`).join("")
      : `<p class="muted">正在整理语法…</p>`;
  return `${zhBlock}<article class="card story-grammar" id="storyGrammar"><h2>本文语法</h2>${grammar}</article>`;
}

// ---- 今日热点 ------------------------------------------------------------
// 新闻取好后重画一次(只在还在同一页时)。Node 测试里没有 location
// 和 window,直接跳过,不报错。
function redrawNews(hash) {
  if (typeof location === "undefined" || typeof window === "undefined") return;
  const current = location.hash || "";
  if (current === hash || (hash === "#/" && current === "")) window.dispatchEvent(new Event("hashchange"));
}

// 首页(韩语):在今日日记下面加一栏,只加不改,首页原来的内容一字不动。
// 第一次打开首页就去取新闻,取好后重画一次,这一栏就出来了。
function newsHomeSection() {
  const data = ui.news;
  if (!data) {
    fetchNews().then(() => redrawNews("#/"));
    return `<div class="section-head"><h3>今日热点</h3><span class="pill">Naver 热点新闻</span></div><div class="card"><p class="muted">正在打开今天的热点新闻…</p></div>`;
  }
  const articles = data.articles || [];
  if (!articles.length) return "";
  return `<div class="section-head"><h3>今日热点</h3><span class="pill">${esc(data.date || "")} · Naver</span></div><div class="modules">${articles.map((art) => `<a class="card module" href="#/news/${esc(art.id)}">${artCopy("news", 0, art.title, `${art.level || ""} · ${art.date || ""}`, art.source || "Naver")}</a>`).join("")}</div>`;
}

function newsList() {
  const data = ui.news;
  if (!data) {
    fetchNews().then(() => redrawNews("#/news"));
    return page("学习模块", "今日热点", `<p class="page-desc">每天 4 篇 Naver 热点新闻：读真新闻，背 TOPIK 词。</p><p class="muted">正在打开今天的热点新闻…</p>`);
  }
  const articles = data.articles || [];
  const note = data.source === "fallback" ? "今天还没拉到新新闻，先看这几篇（Naver 真实文章）。" : "来自 Naver，今天的热点。";
  return page("学习模块", "今日热点", `<p class="page-desc">${esc(note)}点一篇进去精读：点词查意思，整篇有中文翻译和语法讲解，最后翻卡片背今天的 TOPIK 词。</p><div class="modules">${articles.map((art) => `<a class="card module" href="#/news/${esc(art.id)}">${artCopy("news", 0, art.title, `${art.level || ""} · ${art.date || ""}`, art.source || "Naver")}</a>`).join("")}</div>`);
}

// 文章页,顺序固定:韩文正文(点词查词、点句朗读、收藏句子)→整篇
// 中文翻译在文章下面→本文语法→TOPIK 翻卡片。翻译和语法是现场生成
// 的,先占位,后台补好重画(见 dispatch.js 的 fillNewsZh/fillNewsGrammar)。
function newsArticle(id) {
  const art = getNewsArticle(id);
  if (!art) {
    if (!ui.news) {
      fetchNews().then(() => redrawNews(`#/news/${id}`));
      return page("学习模块", "今日热点", `<p class="muted">正在打开这篇新闻…</p>`);
    }
    return page("学习模块", "没有这篇新闻", `<p>可能已经被新文章换掉了。</p><p><a href="#/news">回今日热点</a></p>`);
  }
  const detail = newsDetail(art);
  const piece = newsPiece(art);
  const lines = art.lines || [];
  const favs = state.listenFavs || {};
  const intro = detail.intro
    ? `<p class="news-intro">✦ ${esc(detail.intro)}</p>`
    : detail.introState === "working"
      ? `<p class="news-intro muted">正在想想这篇讲什么…</p>`
      : "";
  return `<div class="eyebrow">今日热点 · NAVER · ${esc(art.date || "")}</div><h1 class="page-title">${esc(art.title)}</h1>
  <p class="page-desc"><span class="pill">${esc(art.level || "TOPIK 3")}</span> <a href="${esc(art.url)}" target="_blank" rel="noreferrer">在 Naver 上看原文 ↗</a></p>
  ${intro}
  ${art.bodyMissing ? `<p class="warn">正文没取到，先看摘要，全文去 Naver 看。</p>` : ""}
  <div class="bar"><button type="button" class="primary" data-act="news-read">🔊 朗读全文</button><button type="button" class="secondary" data-act="stop">■ 停止</button><a class="ghost" href="#/news">← 回今日热点</a></div>
  <section class="card news-body">${lines.map((line, index) => {
    const fav = favs[lineKey(piece.id, index)];
    const open = !!detail.lineZhOpen[index];
    const lineZh = detail.lineZh[index] || "";
    const zhHtml = open
      ? detail.lineZhState === "done" && lineZh
        ? `<p class="line-zh">${esc(lineZh)}</p>`
        : detail.lineZhState === "failed"
          ? `<p class="line-zh"><button type="button" class="news-btn" data-act="news-retry-line-zh">这句翻译没取到，点一下重试</button></p>`
          : `<p class="line-zh muted">正在翻译这句…</p>`
      : "";
    return `<article class="line ${ui.index === index ? "on" : ""}" data-i="${index}" data-act="play-line" title="点一下就读这句"><p class="src">${linkify(line.text || "", "ko", { sentence: line.text || "", zh: line.zh || "" })}</p>${zhHtml}<div class="bar"><button type="button" class="news-btn${open ? " on" : ""}" data-act="news-line-zh" data-i="${index}">${open ? "收起翻译" : "翻译"}</button><button type="button" class="news-btn" data-act="explain" data-i="${index}">✦ 讲解</button><button type="button" class="news-btn${fav ? " on" : ""}" data-act="fav-line" data-id="${esc(piece.id)}" data-line="${index}" aria-pressed="${fav ? "true" : "false"}">${fav ? "★ 已收藏" : "☆ 收藏"}</button></div></article>`;
  }).join("")}</section>
  ${newsExtras(art, detail)}
  ${newsFlipCard(art, detail)}`;
}

// 新闻的附加块,和生成文章那套一个顺序:整篇中文翻译在文章下面,
// 再加本文语法。语法只列清单(最多 8 个语法形式),点开一个才看
// 详情:AI 讲解的文章内用法、带高光的文中原句、其他例句。
function newsExtras(art, detail) {
  const zhLines = (detail.zh || "").split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const zh = detail.zhState === "failed"
    ? `<p><button type="button" class="secondary" data-act="news-retry-zh">翻译没取到，点一下重试</button></p>`
    : zhLines.length
      ? zhLines.map((line, i) => (i === 0 ? `<p><b>${esc(line)}</b></p>` : `<p>${esc(line)}</p>`)).join("")
      : `<p class="muted">正在翻译…</p>`;
  const zhBlock = `<article class="card story-zh" id="newsZh"><h2>中文翻译</h2>${zh}</article>`;
  const points = detail.grammar || [];
  const grammar = detail.grammarState === "failed"
    ? `<p><button type="button" class="secondary" data-act="news-retry-grammar">语法没取到，点一下重试</button></p>`
    : points.length
      ? `<div class="news-grammar-list">${points.map((point, i) => {
        const open = detail.grammarOpen === i;
        const d = open ? newsGrammarDetail(point, art, detail) : null;
        return `<div class="news-grammar-item${open ? " open" : ""}"><button type="button" class="news-grammar-head" data-act="news-grammar-open" data-i="${i}" aria-expanded="${open ? "true" : "false"}"><b>${esc(point.pattern)}</b><span class="news-grammar-arrow">${open ? "▴" : "▾"}</span></button>${open && d ? newsGrammarDetailHtml(d) : ""}</div>`;
      }).join("")}</div>`
      : `<p class="muted">正在整理语法…</p>`;
  return `${zhBlock}<article class="card story-grammar" id="newsGrammar"><h2>本文语法</h2>${grammar}</article>`;
}

// 语法详情:讲解(这语法在文章里怎么用)+带高光的文中原句+其他例句。
// 原句定位不到高亮时只显示原句,不硬标。
function newsGrammarDetailHtml(d) {
  const articleHtml = d.articleEx
    ? `<h3>✦ 文章里就是这么用的</h3><div class="news-grammar-article"><p>${d.articleEx.at >= 0 && d.articleEx.length > 0 ? highlightEnding(d.articleEx.text, d.articleEx) : esc(d.articleEx.text)}</p>${d.articleEx.zh ? `<p class="muted">${esc(d.articleEx.zh)}</p>` : ""}</div>`
    : "";
  const examplesHtml = d.examples.length
    ? `<h3>✦ 再多看几个例子</h3>${d.examples.map((ex) => `<p class="story-grammar-ex">“${esc(ex.text)}”${ex.zh ? ` · ${esc(ex.zh)}` : ""}</p>`).join("")}`
    : "";
  return `<div class="news-grammar-detail"><p>${esc(d.note)}</p>${articleHtml}${examplesHtml}</div>`;
}

// 新闻的 TOPIK 翻卡片:和我的单词的翻卡片一个模型(认识/模糊/
// 不认识 三档打分,不熟的再来一轮),只是不走背词计划、不打卡。
// 卡片背面多一行词源:外来语标英语,汉字词标汉字,固有词标固有词。
function newsFlipCard(art, detail) {
  const session = newsLearn(art);
  if (!session.total) return "";
  if (session.done) {
    return `<section class="card"><h2>今天的词</h2><p>这篇文章的 ${session.total} 个重点词都认识了 ✓</p><p class="sub">不认识和模糊的词都记在生词本里了，复习的时候再练一遍。</p><div class="bar"><button type="button" class="primary" data-act="news-learn-again">再背一轮</button><a class="secondary" href="#/review">去复习 →</a></div></section>`;
  }
  const item = session.items[session.i];
  const known = Object.values(session.grades).filter((grade) => grade === 2).length;
  const ety = formatEtymology(item.ety || state.newsEtymology[item.word]);
  const front = `<div class="vocab-card-front"><small>先在心里想一遍意思</small><b>${esc(item.word)}</b><button type="button" class="secondary" data-act="say-word" data-text="${esc(item.word)}" data-lang="ko">🔊 听发音</button><small>轻触卡片，翻看词义</small></div>`;
  const back = `<div class="vocab-card-back"><b>${esc(item.word)}</b><p>${esc(item.zh)}</p>${ety ? `<small>${esc(ety)}</small>` : ""}${item.example ? `<small>“${esc(item.example)}”${item.exampleZh ? ` · ${esc(item.exampleZh)}` : ""}</small>` : ""}<button type="button" class="secondary" data-act="word" data-word="${esc(item.word)}" data-lang="ko" data-sentence="${esc(item.example || "")}" data-zh="${esc(item.exampleZh || "")}">✦ 让小源再讲细一点</button></div>`;
  return `<section class="card"><h2>今天的词 · TOPIK 翻卡片</h2><div class="vocab-swipe" data-learn-swipe><div class="vocab-swipe-top"><span class="pill">第 ${session.i + 1} / ${session.total} 张 · 第 ${session.round} 轮</span><span>已认识 ${known} / ${session.total}</span></div>
    <article class="vocab-study-card" data-act="news-flip">${session.flipped ? back : front}</article>
    <div class="vocab-swipe-controls learn-controls"><button type="button" class="secondary" data-act="news-move" data-dir="-1" ${session.i === 0 ? "disabled" : ""}>← 上一个</button>
    ${session.flipped ? `<button type="button" class="primary" data-act="news-grade" data-grade="2">认识</button><button type="button" class="secondary" data-act="news-grade" data-grade="1">模糊</button><button type="button" class="secondary" data-act="news-grade" data-grade="0">不认识</button>` : `<button type="button" class="primary" data-act="news-flip">翻面看意思</button>`}
    <button type="button" class="secondary" data-act="news-move" data-dir="1" ${session.i === session.items.length - 1 ? "disabled" : ""}>下一个 →</button></div>
    <p class="vocab-swipe-hint">不认识和模糊的会再来一轮，直到全部认识。背完的词会进生词本。</p></div></section>`;
}

function hangul() {
  const tab = ui.hangulTab;
  return page("한국어", "40音", `<div class="page-hero">${scene("hangul")}<div><p>21 个元音、19 个辅音，加上收音的七个代表音。点一个字母就能听发音。</p></div></div>
    <div class="tabs">${[["read", "认读"], ["listen", "听辨"]].map(([id, label]) => `<button type="button" class="${tab === id ? "primary" : "secondary"}" data-act="hangul-tab" data-tab="${id}">${label}</button>`).join("")}</div>
    ${tab === "read" ? gridLetters("read") : ""}
    ${tab === "listen" ? `<div class="cards">${[...catalog.vowels, ...catalog.consonants].map((item) => `<article class="card"><button type="button" class="secondary" data-act="say" data-text="${esc(item.syl)}" data-lang="ko">播放 ${esc(item.syl)}</button><b>${esc(item.g)}</b></article>`).join("")}</div>` : ""}
    <section class="block"><h2>收音的七个代表音</h2><div class="cards">${catalog.batchim.map((item) => `<article class="card"><b>${esc(item.sound)}</b><p>${esc(item.note)}</p><small>${item.examples.map(esc).join(" · ")}</small></article>`).join("")}</div></section>
`);
}

function gridLetters(mode) {
  const items = [...catalog.vowels, ...catalog.consonants];
  return `<div class="sound-grid">${items.map((item) => `<article class="sound"><button type="button" class="secondary" data-act="say" data-text="${esc(item.syl || item.g)}" data-lang="ko"><b>${esc(item.g)}</b></button><small>${esc(item.rom)}</small><small>${esc(item.name || item.syl)}</small></article>`).join("")}</div>`;
}

function diary(dayRaw, stepRaw) {
  if (!dayRaw) return diaryMap();
  const dayNo = Number(dayRaw);
  const title = catalog.dayTitles[dayNo];
  if (!title) return page("日记", "没有这一天", `<a href="#/diary">回地图</a>`);
  if (!dayUnlocked(state, dayNo)) {
    return page(`第 ${dayNo} 天`, title, `<p>完成第 ${dayNo - 1} 天的六步后，这一天才可以开始。</p><a class="primary" href="#/diary/${dayNo - 1}/0">回到第 ${dayNo - 1} 天</a>`);
  }
  const day = catalog.diary[dayNo - 1];
  const step = Math.max(0, Math.min(5, Number(stepRaw || 0)));
  const prog = state.diaryDays[dayNo] || { steps: [] };
  const done = new Set(prog.steps || []);
  const face = ui.cheer?.mood || (dayDone(state, dayNo) ? "celebrate" : "think");
  const feedback = takeCheer();
  return `<div class="diary-title">${xiaoyuan(face)}<div><p class="eyebrow">第 ${dayNo} 天 · 澄桥</p><h1><span class="title-sticker" aria-hidden="true">⛵</span>${esc(day.title)}</h1><p class="scene-bubble">${esc(day.scene)}</p></div></div>${feedback}${steps(KO_STEPS, step, done, `#/diary/${dayNo}`)}<div class="split"><div class="card">${diaryStep(day, step, prog)}</div></div>`;
}

function diaryStep(day, step, prog) {
  if (step === 0) return `<figure class="story-scene">${dayScene(day.day)}<figcaption>✦ 今天的场景 · ${esc(day.title)}</figcaption></figure><p class="story">${esc(day.story)}</p><div class="bar"><button type="button" class="primary diary-next" data-act="diary-next" data-day="${day.day}" data-step="0">下一步</button></div>`;
  if (step === 1) {
    const index = Math.max(0, Math.min(ui.vocabIndex, day.words.length - 1));
    const word = day.words[index];
    const saved = hasWord("ko", word.word);
    const marked = (prog.missed || []).includes(word.word);
    return `<p class="sub">逐张学习今天的重点词。点卡片翻看词义，也可以左右用按钮切换。</p>${ui.notice ? `<p class="pill" id="vocab-status">${esc(ui.notice)}</p>` : ""}<div class="vocab-swipe" data-vocab-swipe><div class="vocab-swipe-top"><span class="pill">今日韩语词汇</span><span>${index + 1} / ${day.words.length}</span></div><article class="vocab-study-card" data-act="flip-vocab"><div class="vocab-card-front ${ui.flipped ? "hidden" : ""}"><small>轻触翻看词义</small><b>${esc(word.word)}</b><span>${esc(word.rom)}</span><small>${esc(word.pos)}</small></div><div class="vocab-card-back ${ui.flipped ? "" : "hidden"}"><b>${esc(word.word)}</b><p>${esc(word.zh)}</p><small>${esc(word.example)} · ${esc(word.exampleZh)}</small></div></article><div class="vocab-swipe-controls"><button type="button" class="secondary" data-act="vocab-move" data-dir="-1" ${index === 0 ? "disabled" : ""}>← 上一个</button><button type="button" class="secondary" data-act="say" data-text="${esc(word.word)}" data-lang="ko">🔊 发音</button><button type="button" class="${saved ? "secondary" : "primary"}" data-act="${saved ? "remove-word" : "save-known"}" data-word="${esc(word.word)}" data-lang="ko" data-day="${day.day}">${saved ? "已收藏 · 移除" : "＋ 加入生词本"}</button><button type="button" class="secondary" data-act="miss-word" data-word="${esc(word.word)}" data-day="${day.day}" ${marked ? "disabled" : ""}>${marked ? "已标记复习" : "还不熟"}</button><button type="button" class="primary" data-act="vocab-move" data-dir="1" ${index === day.words.length - 1 ? "disabled" : ""}>下一个 →</button></div></div><button type="button" class="primary diary-next" data-act="diary-next" data-day="${day.day}" data-step="1">下一步</button>`;
  }
  if (step === 2) return `${prog.revealed ? "" : `<p>先不看字，听完再打开文稿。</p>`}${playerHtml({ id: `day-${day.day}`, lines: day.lines, lang: "ko", hideText: !prog.revealed, collapseTools: true })}${prog.revealed ? "" : `<button type="button" class="secondary" data-act="reveal-diary" data-day="${day.day}">盲听完成，打开文稿</button>`}<div class="bar"><button type="button" class="primary diary-next" data-act="diary-next" data-day="${day.day}" data-step="2"${prog.revealed ? "" : " disabled"}>下一步</button></div>`;
  if (step === 3) return day.grammar.map((item) => grammarCard(item, day.day, day.lines)).join("") + `<button type="button" class="primary diary-next" data-act="diary-next" data-day="${day.day}" data-step="3">下一步</button>`;
  if (step === 4) return `<p>可以跟读今天的关键句，也可以去咖啡馆把同一场景说完。两条路完成一条即可。</p>${day.keyLines.map((index) => `<article class="card key-line"><p class="key-line-ko">${esc(day.lines[index].text)}</p><p class="muted">${esc(day.lines[index].zh)}</p><button type="button" class="shadow-btn" data-act="shadow-start" data-text="${esc(day.lines[index].text)}" data-lang="ko" data-day="${day.day}">🎙 跟读这句</button></article>`).join("")}<div id="shadow-box">${ui.shadow.html || ""}</div><p><a class="primary" href="#/cafe/${day.cafe}">去咖啡馆：${esc(sceneById(day.cafe)?.title || "")}</a></p>${state.cafeDone[day.cafe] ? `<p class="pill">这个场景已经走完</p>` : ""}<button type="button" class="primary diary-next" data-act="diary-next" data-day="${day.day}" data-step="4">下一步</button>`;
  const missed = prog.missed || [];
  return `<p>${esc(day.recap)}</p><h2>今天的词</h2><div class="pills">${day.words.map((word) => `<span class="pill">${esc(word.word)} ${esc(word.zh)}</span>`).join("")}</div><h2>今天的句型</h2>${day.grammar.map((item) => `<p><b>${esc(item.title)}</b> ${esc(item.attach)}</p>`).join("")}<h2>还不熟的</h2>${missed.length ? `<div class="pills">${missed.map((word) => `<span class="pill">${esc(word)}</span>`).join("")}</div>` : `<p class="muted">这一天没有标出不熟的词。完成时，跟读里读错的词也会自动进生词本。</p>`}<button type="button" class="primary" data-act="finish-day" data-day="${day.day}">完成今天，打卡并打开下一天</button>`;
}

function grammarCard(item, day, lines = null) {
  const id = item.id || item.title;
  // Diary context only: quote the day's dialogue lines that use the pattern.
  const dialogue = lines ? matchDialogueLines(item.title, lines) : [];
  const shownDialogue = dialogue.map((hit) => hit.text);
  // An example is a duplicate when it equals a shown line, or when it is
  // the leading sentence of one (e.g. example "담요를 드릴까요?" vs line
  // "담요를 드릴까요? 조금 추우세요?").
  const isShown = (ko) =>
    shownDialogue.some(
      (text) =>
        text === ko ||
        (text.startsWith(ko) && (text[ko.length] === " " || /[?？.!。]/.test(text[ko.length] || ""))),
    );
  const others = (item.examples || []).filter((example) => !isShown(example.ko));
  // The usage guide is AI-generated once per item and cached in state; while
  // it generates, the slot shows a placeholder that ensureGrammarGuides()
  // fills after render. The entry travels on the slot so no lookup is needed.
  const guide = state.grammarGuides?.[id] || null;
  const guideEntry = JSON.stringify({
    id,
    title: item.title,
    meaning: item.meaning || "",
    structure: item.structure,
    attach: item.attach,
    examples: (item.examples || []).slice(0, 2),
  });
  const guideHtml = guide
    ? renderGrammarGuide(guide)
    : `<p class="muted">小源正在准备用法小抄…</p>`;
  const exampleHtml = (example) => `<p><button type="button" class="word" data-act="word" data-word="${esc(example.ko.split(" ")[0])}" data-lang="ko" data-sentence="${esc(example.ko)}" data-zh="${esc(example.zh)}">${esc(example.ko)}</button><br><small>${esc(example.zh)}</small> <button type="button" class="secondary" data-act="say" data-text="${esc(example.ko)}" data-lang="ko">听</button></p>`;
  return `<article class="card grammar-card"><span class="pill">${day ? `第 ${day} 天` : "语法库"}</span><h2>${esc(item.title)}</h2><p>${esc(item.structure)}</p><p>${esc(item.attach)}</p><div class="grammar-two-col">${dialogue.length ? `<section><h3>✦ 对话里就是这么用的</h3>${dialogue.map((hit) => `<div class="grammar-dialogue-line"><span class="grammar-line-meta">${esc(hit.speaker)} · 第 ${hit.index + 1} 句</span><p>${highlightEnding(hit.text, hit)}</p><p class="muted">${esc(hit.zh)}</p><button type="button" class="secondary" data-act="say" data-text="${esc(hit.text)}" data-lang="ko">听</button></div>`).join("")}</section>` : ""}<section><h3>✦ 用法小抄</h3><div class="grammar-guide-box" data-guide-for="${esc(id)}" data-guide-entry="${esc(guideEntry)}">${guideHtml}</div></section></div>${others.length ? `<h3>✦ 再多看几个例子</h3>${others.map(exampleHtml).join("")}` : ""}<button type="button" class="primary" data-act="grammar-ai" data-id="${esc(id)}">✦ 让小源讲讲这个语法</button><div class="grammar-ai-out"></div></article>`;
}

function mapRange(index, total) {
  const start = index * 7 + 1;
  const end = Math.min(total, start + 6);
  return { start, end, label: start === end ? `第 ${start} 天` : `第 ${start}-${end} 天` };
}

function dayCard(day, title) {
  const open = dayUnlocked(state, day);
  const done = dayDone(state, day);
  const current = open && !done && day === nextOpenDay();
  const number = `<b class="day-no"><span class="day-affix">第</span><span class="day-num">${day}</span><span class="day-affix">天</span></b>`;
  const name = `<span class="day-title">${esc(title || "")}</span>`;
  if (!open) {
    const note = `<span class="lock-badge">🔒</span>`;
    return `<article class="day locked">${number}${name}<small>${note}</small></article>`;
  }
  return `<a class="day ${done ? "done" : ""} ${current ? "current" : ""}" href="#/diary/${day}/0">${number}${name}${done ? `<small class="day-progress">✓</small>` : ""}</a>`;
}

function mapCells() {
  const titles = catalog.dayTitles.slice(1);
  const total = titles.length;
  const pages = Math.ceil(total / 7);
  const focus = Math.min(total, Math.max(1, nextOpenDay()));
  const initial = Number.isInteger(ui.mapPage) ? ui.mapPage : Math.floor((focus - 1) / 7);
  const safe = Math.max(0, Math.min(pages - 1, initial));
  const heading = mapRange(safe, total);
  const slides = Array.from({ length: pages }, (_, index) => {
    const range = mapRange(index, total);
    const cards = titles.slice(range.start - 1, range.end).map((title, offset) => dayCard(range.start + offset, title)).join("");
    return `<div class="map-page" data-start="${range.start}" data-end="${range.end}">${cards}</div>`;
  }).join("");
  return `<section class="map-slider" aria-label="学习地图"><div class="map-head"><button type="button" class="map-arrow" data-act="map-page" data-dir="-1" aria-label="前 7 天" ${safe === 0 ? "disabled" : ""}>‹</button><h3 id="map-range">${heading.label}</h3><button type="button" class="map-arrow" data-act="map-page" data-dir="1" aria-label="后 7 天" ${safe === pages - 1 ? "disabled" : ""}>›</button></div><div class="map-viewport" id="map-viewport" data-total="${total}" data-initial="${safe}">${slides}</div><p id="map-total" class="map-total" ${heading.end === total ? "" : "hidden"}>第 ${total} 天 / 共 ${total} 天</p></section>`;
}

function diaryMap() {
  const pulse = studyPulse();
  const earned = catalog.diary.some((item) => dayDone(state, item.day));
  const face = ui.cheer?.mood || (earned ? "celebrate" : "happy");
  const feedback = takeCheer();
  return `<div class="diary-title">${xiaoyuan(face)}<div><div class="eyebrow">90 天 · 每天一句能用的话</div><h1 class="page-title">小源的韩语日记</h1><p>按顺序打开，学完一天才能进下一天。</p></div></div>${feedback}${pulseHtml(pulse)}${mapCells()}`;
}

function wordbookList() {
  const ko = lang() === "ko";
  const books = wordbookMeta.filter((book) => book.lang === lang());
  return page(ko ? "한국어" : "ENGLISH", "单词本", `<div class="page-hero">${scene("wordbook")}<p>完整的词书，点一个词可以看详细解释、听发音，喜欢就收进我的单词。全部免费，不限量。</p>${ko ? `<p class="sub">TOPIK 官方不公布词表，这里按国立国语院的等级分初级 / 中级 / 高级。</p>` : ""}</div><div class="modules">${books.map((book) => {
    const progress = planProgress(state, book.id, book.count);
    const status = progress.learned ? `已学 ${progress.learned} · 已掌握 ${progress.mastered} / 共 ${book.count} 个词` : `${book.count} 个词`;
    return `<a class="card module" href="#/wordbook/${book.id}">${artCopy("wordbook", 0, book.title, book.desc, status)}</a>`;
  }).join("")}</div>`);
}

function wordbookCard(word, langName) {
  const saved = hasWord(langName, word.word);
  const stored = findStoredWord(langName, word.word);
  const mastered = stored && familiarity(stored) === "掌握";
  return `<article class="card wordbook-card" data-act="word" data-book="1" title="点一下听发音" data-word="${esc(word.word)}" data-lang="${langName}" data-sentence="${esc(word.example || "")}" data-zh="${esc(word.exampleZh || "")}" data-text="${esc(`${word.word} ${word.zh}`)}"><button type="button" class="word" data-act="word" data-book="1" title="点一下听发音" data-word="${esc(word.word)}" data-lang="${langName}" data-sentence="${esc(word.example || "")}" data-zh="${esc(word.exampleZh || "")}"><b>${esc(word.word)}</b></button>${mastered ? `<span class="pill">已掌握 ✓</span>` : ""}${word.ipa || word.rom ? `<small>${esc(word.ipa || word.rom)}${word.pos ? ` · ${esc(word.pos)}` : ""}</small>` : word.pos ? `<small>${esc(word.pos)}</small>` : ""}<p>${esc(word.zh)}</p>${word.example ? `<small>“${esc(word.example)}”${word.exampleZh ? ` · ${esc(word.exampleZh)}` : ""}</small>` : ""}<button type="button" class="${saved ? "secondary" : "primary"}" data-act="${saved ? "remove-word" : "save-known"}" data-word="${esc(word.word)}" data-lang="${langName}" data-meaning="${esc(word.zh)}">${saved ? "已收藏 · 移除" : "＋ 收入生词本"}</button></article>`;
}

function wordbookDetail(id) {
  const book = wordbookById(id);
  if (!book) return page("单词本", "没有这本词书", `<a href="#/wordbook">回单词本</a>`);
  const words = getWordbookWords(id);
  if (!words) {
    if (wordbookLoadFailed(id)) {
      return page(book.lang === "ko" ? "한국어" : "ENGLISH", book.title, `<p class="page-desc">${esc(book.desc)}</p><p class="warn">词书没有打开，可能是网络问题。</p><div class="bar"><button type="button" class="primary" data-act="wordbook-retry" data-id="${esc(id)}">再试一次</button><a class="secondary" href="#/wordbook">回单词本</a></div>`);
    }
    loadWordbook(id).then((loaded) => {
      if (loaded) indexWordbook(loaded, book.lang, book.title);
      if ((location.hash || "").startsWith(`#/wordbook/${id}`)) window.dispatchEvent(new Event("hashchange"));
    });
    return page(book.lang === "ko" ? "한국어" : "ENGLISH", book.title, `<p class="page-desc">${esc(book.desc)}</p><p class="sub">正在打开词书（${book.count} 个词）…</p>`);
  }
  indexWordbook(words, book.lang, book.title);
  const plan = state.plans?.[id];
  const progress = planProgress(state, id, book.count);
  return page(book.lang === "ko" ? "한국어" : "ENGLISH", book.title, `<p class="page-desc">${esc(book.desc)}</p><p class="sub">来源：${esc(book.source)}</p><div class="bar"><a class="primary" href="#/learn/${esc(id)}">${plan ? "继续今天的学习 →" : "开始背这本 →"}</a>${progress.learned ? `<span class="pill">已学 ${progress.learned} · 已掌握 ${progress.mastered} / 共 ${book.count} 词</span>` : ""}<a class="ghost" href="#/words/books">我的单词</a></div><div class="bar vocab-bar"><input id="word-search" class="pill-input" placeholder="🔍 搜单词或中文意思…" data-act="filter-words"></div><div class="cards" id="word-list">${words.map((word) => wordbookCard(word, book.lang)).join("")}</div>`);
}

// 复习 is user-chosen, never scheduled: pick a scope and a count, then
// run the 4-choice quiz session. Repeatable, never locked — finishing a
// round just offers another one.
function reviewChooser(langName, today) {
  const choice = ui.reviewChoice;
  const list = words();
  if (!quizableWords(list).length) {
    return page("复习", "先去学点新词吧", `${emptyState("face", "生词本还是空的。先去词书背点新词，或者在日记、听力里点一个词收进来，再来复习。", "happy")}<a class="primary" href="#/words/books">去选一本词书</a>`);
  }
  const books = wordbookMeta.filter((book) => book.lang === langName);
  const pool = pickReviewPool(list, choice.scope, choice.count, today, { bookId: choice.bookId });
  const scopeChips = [["all", "全部已学的"], ["wrong", "常错的"], ["unmastered", "还没掌握的"], ["today", "今天新学的"]];
  const countChips = [[10, "10 个"], [20, "20 个"], [30, "30 个"], ["all", "全部"]];
  return page("复习", "想练哪些词？", `<p class="page-desc">先选好范围和数量，再开始。随时可以来练，练完还能再来一轮。</p>
  <h3>选哪些词</h3><div class="chips" role="group" aria-label="选复习范围">${scopeChips.map(([value, label]) => `<button type="button" class="chip${choice.scope === value ? " on" : ""}" data-act="review-scope" data-scope="${value}">${label}</button>`).join("")}</div>
  <h3>或者只练一本词书</h3><div class="chips" role="group" aria-label="选一本词书">${books.map((book) => `<button type="button" class="chip${choice.scope === "book" && choice.bookId === book.id ? " on" : ""}" data-act="review-book" data-id="${esc(book.id)}">${esc(book.title)}</button>`).join("")}</div>
  <h3>练多少个</h3><div class="chips" role="group" aria-label="选复习数量">${countChips.map(([value, label]) => `<button type="button" class="chip${String(choice.count) === String(value) ? " on" : ""}" data-act="review-count" data-count="${value}">${label}</button>`).join("")}</div>
  ${pool.length ? `<p class="sub">这次会练 ${pool.length} 个词</p><div class="bar"><button type="button" class="primary" data-act="review-start">开始复习 →</button></div>` : `<p class="sub">这个范围里还没有词，换个范围试试。</p>`}`);
}

function review() {
  const today = dayKey();
  const langName = lang();
  const session = ui.reviewSession;
  if (session && session.lang === langName && !session.done) {
    const item = session.items[session.i];
    const head = `<p>${session.i + 1} / ${session.items.length} 个 · ${item.kind === "listen" ? "听音选义" : "看词认义"}</p>`;
    if (item.picked === null) {
      const quiz = item.kind === "listen"
        ? `<button type="button" class="huge" data-act="say-word" data-text="${esc(item.word)}" data-lang="${item.lang}">🔊 听发音</button><p class="sub">听发音，选出中文意思</p>`
        : `<p class="huge">${esc(item.word)}</p><p class="sub">选出中文意思</p>`;
      return page(langName === "ko" ? "韩语" : "英语", "先想一想，再选", `<article class="flash">${head}${quiz}<div class="choices">${item.choices.map((choice) => `<button type="button" data-act="review-pick" data-choice="${esc(choice)}">${esc(choice)}</button>`).join("")}</div></article>`);
    }
    return page(langName === "ko" ? "韩语" : "英语", item.correct ? "答对了 ✓" : "答错了，再记一次", `<article class="flash">${head}<p class="huge">${esc(item.word)}</p><h2>${esc(item.meaning)}</h2>${item.example ? `<p>${esc(item.example)}</p>` : ""}<p class="sub">这个词你认识吗？认识就离掌握近一步，模糊和不认识都会再练。</p><div class="bar"><button type="button" class="secondary" data-act="review-grade" data-grade="0">不认识</button><button type="button" class="secondary" data-act="review-grade" data-grade="1">模糊</button><button type="button" class="primary" data-act="review-grade" data-grade="2">认识</button></div><button type="button" class="secondary" data-act="say-word" data-text="${esc(item.word)}" data-lang="${item.lang}">再听一遍</button></article>`);
  }
  if (session && session.lang === langName && session.done) {
    return page("复习", "这次复习完成了", `<p>共 ${session.total} 个词，答对 ${session.correct} 个，答错 ${session.wrong} 个。</p><p class="sub">答错的词已经记下来了，下次复习会先练它们。</p><div class="bar"><button type="button" class="primary" data-act="review-again">再练一轮</button><a class="secondary" href="#/words">回我的单词</a></div>`);
  }
  return reviewChooser(langName, today);
}

function packCard(pack) {
  if (pack.day && !dayUnlocked(state, pack.day)) {
    return `<article class="card locked-teaser"><h2>${esc(pack.title)}</h2><p class="pill">完成第 ${pack.day - 1} 天后开放</p><p>这一包有 ${pack.words.length} 个词。先学完上一天，再看释义和例句。</p></article>`;
  }
  return `<article class="card"><h2>${esc(pack.title)}</h2>${pack.words.map((word) => `<p><button type="button" class="word" data-act="word" data-word="${esc(word.word)}" data-lang="ko" data-sentence="${esc(word.example || "")}" data-zh="${esc(word.exampleZh || "")}">${esc(word.word)}</button> ${esc(word.zh)} <button type="button" class="secondary" data-act="${hasWord("ko", word.word) ? "remove-word" : "save-known"}" data-word="${esc(word.word)}" data-lang="ko">${hasWord("ko", word.word) ? "已收藏 · 移除" : "收入"}</button></p>`).join("")}</article>`;
}

function shop() {
  return page("韩语", "词汇商店", `<div class="page-hero">${scene("shop")}<p>还没学到的日子只显示词包名称。完整词表要等那一天解锁。</p></div><div class="cards">${catalog.packs.map(packCard).join("")}</div>`);
}

// Grammar library: 393 entries (TOPIK 1-6), lazy-loaded per level.
// The list itself lives in #grammar-list so typing in the search pill can
// refresh just the list (see refreshGrammarList) without losing input focus.
function grammar() {
  const list = getGrammar();
  if (!list) {
    if ([1, 2, 3, 4, 5, 6].some((level) => grammarLoadFailed(level))) {
      return page("韩语", "语法库", `<p class="warn">语法库没有打开，可能是网络问题。</p><div class="bar"><button type="button" class="primary" data-act="grammar-retry">再试一次</button></div>`);
    }
    loadAllGrammar().then((loaded) => {
      if (loaded && (location.hash || "").startsWith("#/grammar")) window.dispatchEvent(new Event("hashchange"));
    });
    return page("韩语", "语法库", `<div class="page-hero">${scene("grammar")}<p>正在打开语法库（${GRAMMAR_TOTAL} 条，TOPIK 1–6）…</p></div>`);
  }
  const g = ui.grammar;
  return page("韩语", "语法库", `<div class="page-hero">${scene("grammar")}<p>全部 ${GRAMMAR_TOTAL} 条语法，按 TOPIK 1–6 分级。点一条展开，看结构、例句和练习，还能让小源再讲细一点。日记里的句型也在这里，跟着日记打开。</p></div>
  <div class="bar"><input id="grammar-search" class="pill-input" placeholder="🔍 搜语法或中文意思…（比如 -아서、原因、如果）" value="${esc(g.q)}" data-act="grammar-search"></div>
  <div class="chips" role="group" aria-label="按含义分类">${["全部", ...GRAMMAR_CATEGORIES].map((cat) => `<button type="button" class="chip${g.cat === cat ? " on" : ""}" data-act="grammar-cat" data-cat="${esc(cat)}">${esc(cat)}</button>`).join("")}</div>
  <div class="bar grammar-filters"><span class="filter-group" role="group" aria-label="按级别">${[["all", "全部级别"], ["1-2", "初级 1–2"], ["3-4", "中级 3–4"], ["5-6", "高级 5–6"]].map(([value, label]) => `<button type="button" class="chip${g.level === value ? " on" : ""}" data-act="grammar-level" data-level="${value}">${label}</button>`).join("")}</span><span class="filter-group" role="group" aria-label="排序">${[["cat", "按分类"], ["level", "按难度"], ["freq", "按常用度"]].map(([value, label]) => `<button type="button" class="chip${g.sort === value ? " on" : ""}" data-act="grammar-sort" data-sort="${value}">${label}</button>`).join("")}</span></div>
  <div id="grammar-list">${grammarListHtml(list)}</div>`);
}

// The filtered list (count + grouped rows). Exported so dispatch can
// refresh just this block while the user is typing in the search pill.
export function grammarListHtml(list) {
  const g = ui.grammar;
  const all = list || getGrammar() || [];
  const shown = filterGrammar(all, g);
  const head = `<p class="sub">共 ${GRAMMAR_TOTAL} 条 · 正在看 ${shown.length} 条${g.q ? ` · 搜“${esc(g.q)}”` : ""}</p>`;
  if (!shown.length) {
    return `${head}<div class="card"><p>换个词试试 ✦ 语法库里没有找到“${esc(g.q)}”。</p><p class="muted">可以搜韩语（比如 -아서、이에요），也可以搜中文意思（比如 原因、如果、比……更）。</p><div class="bar"><button type="button" class="secondary" data-act="grammar-clear">清除筛选</button></div></div>`;
  }
  const row = (entry) => {
    if (entry.day && !dayUnlocked(state, entry.day)) {
      return `<article class="card locked-teaser"><span class="pill">第 ${entry.day} 天</span><h2>${esc(entry.title)}</h2><p>完成第 ${entry.day - 1} 天后才能看这一天的句型和例句。</p></article>`;
    }
    const open = g.open === entry.id;
    const stars = "★".repeat(entry.freq) + "☆".repeat(5 - entry.freq);
    return `<article class="card grammar-row${open ? " open" : ""}"><button type="button" class="grammar-head" data-act="grammar-open" data-id="${esc(entry.id)}"><span class="grammar-title">${esc(entry.title)}</span><span class="grammar-meta"><span class="pill level-badge">TOPIK ${entry.level} · ${levelBand(entry.level)}</span><span class="freq" title="常用度 ${entry.freq}/5">${stars}</span></span><span class="grammar-meaning">${esc(entry.meaning)}</span>${entry.day ? `<span class="pill">第 ${entry.day} 天 · ${esc(entry.scene || "")}</span>` : ""}</button>${open ? `<div class="grammar-detail">${grammarCard(entry, entry.day || null)}</div>` : ""}</article>`;
  };
  if (g.sort === "cat" && g.cat === "全部") {
    return head + GRAMMAR_CATEGORIES.map((cat) => {
      const group = shown.filter((entry) => entry.category === cat);
      if (!group.length) return "";
      return `<h2 class="grammar-group">${esc(cat)} · ${group.length} 条</h2>${group.map(row).join("")}`;
    }).join("");
  }
  return head + shown.map(row).join("");
}

function cafe(id) {
  if (!id) return page("韩语", "咖啡馆", `<div class="page-hero">${scene("cafe")}<p>90 天每天都有一个对应场景，另外还有一批能直接开口的日常情景。AI 扮演对方，结束时给纠正、更自然的说法，并可以收词。</p></div><div class="modules">${catalog.scenes.map((item, index) => `<a class="card module" href="#/cafe/${item.id}">${artCopy("cafe", index, item.title, `${item.role} · ${item.level}${item.day ? ` · 第 ${item.day} 天` : ""}`, item.goal)}</a>`).join("")}</div>`);
  const item = sceneById(id);
  if (!item) return page("咖啡馆", "没有这个场景", `<a href="#/cafe">返回</a>`);
  if (ui.chatScene !== id) {
    ui.chatScene = id;
    ui.chat = [{ role: "bot", text: item.opener, zh: item.openerZh }];
  }
  return page(item.level, item.title, `<p>你在和${esc(item.role)}说话。目标：${esc(item.goal)}</p><div class="chat" id="chat">${ui.chat.map((bubble) => `<div class="bubble ${bubble.role}"><p>${esc(bubble.text)}</p>${bubble.zh ? `<small>${esc(bubble.zh)}</small>` : ""}${bubble.words ? `<div class="bar">${bubble.words.map((word) => `<button type="button" class="secondary" data-act="save-known" data-word="${esc(word.word)}" data-meaning="${esc(word.meaning || "")}">收「${esc(word.word)}」</button>`).join("")}</div>` : ""}</div>`).join("")}</div><div class="bar"><button type="button" class="secondary" data-act="mic" data-scene="${esc(item.id)}">语音</button><input id="chat-input" placeholder="用韩语接一句"><button type="button" class="primary" data-act="send-chat" data-scene="${esc(item.id)}">发送</button><button type="button" class="secondary" data-act="end-chat" data-scene="${esc(item.id)}">结束并批改</button></div><p id="chat-status" class="muted">${ui.chatBusy ? "正在等回复…" : ""}</p><p>可以说：${item.hints.map(esc).join(" / ")}</p>`);
}

function radio() {
  return page("韩语", "电台逐句精听", `<div class="page-hero">${scene("radio")}<p>一段一段听。点进去就是逐句精听。</p></div><div class="modules">${catalog.radios.map((item, index) => `<a class="card module" href="#/source/${item.id}">${artCopy("radio", index, item.title, `${item.show} · ${item.level}`, item.summary)}</a>`).join("")}</div>`);
}

function reading() {
  return page("韩语", "书店与 TOPIK", `<p>${esc(catalog.examBank.topik.note)}</p>${catalog.readings.map((item) => `<article class="card"><span class="pill">${esc(item.level)}</span><h2>${esc(item.title)}</h2><p class="story">${esc(item.text)}</p><p>${esc(item.zh)}</p><button type="button" class="secondary" data-act="say" data-text="${esc(item.text)}" data-lang="ko">听短文</button></article>`).join("")}<h2>样题</h2>${catalog.examBank.topik.questions.map((question) => `<article class="card"><p>${esc(question.prompt)}</p><div class="choices">${question.choices.map((choice) => `<button type="button" data-act="exam" data-id="${esc(question.id)}" data-choice="${esc(choice)}">${esc(choice)}</button>`).join("")}</div><p id="exam-${esc(question.id)}"></p></article>`).join("")}`);
}

function practice(query) {
  const mode = query.get("mode") || ui.practice.mode || "listen";
  const bank = practiceBank();
  const item = bank[ui.practice.index % Math.max(bank.length, 1)];
  if (!item) return page("练习", "还没有可练的词", `<a href="#/modules">去学习模块</a>`);
  const choices = practiceChoices(item, bank);
  return page(lang() === "ko" ? "今天的日记词" : "今天的听力词", "综合练习", `<div class="tabs">${[["listen", "听"], ["speak", "说"], ["write", "写"], ["type", "打"]].map(([id, label]) => `<a class="${mode === id ? "primary" : "secondary"}" href="#/practice?mode=${id}">${label}</a>`).join("")}</div>
    ${mode === "listen" ? `<button type="button" class="secondary" data-act="say" data-text="${esc(item.word)}" data-lang="${lang()}">播放词语</button><div class="choices">${choices.map((choice) => `<button type="button" data-act="practice" data-mode="listen" data-word="${esc(item.word)}" data-choice="${esc(choice)}" data-right="${choice === (item.zh || item.meaning)}">${esc(choice)}</button>`).join("")}</div>` : ""}
    ${mode === "write" ? `<p>${esc(item.zh || item.meaning)}</p><div class="choices">${bank.slice(0, 4).map((choice) => `<button type="button" data-act="practice" data-mode="write" data-word="${esc(item.word)}" data-choice="${esc(choice.word)}" data-right="${choice.word === item.word}">${esc(choice.word)}</button>`).join("")}</div>` : ""}
    ${mode === "type" ? `<p>${esc(item.zh || item.meaning)}</p><input id="type-answer" placeholder="输入词语"><button type="button" class="secondary" data-act="practice-type" data-word="${esc(item.word)}">核对</button>` : ""}
    ${mode === "speak" ? `<p>${esc(item.word)}</p><button type="button" class="shadow-btn" data-act="shadow-start" data-text="${esc(item.word)}" data-lang="${lang()}">🎙 跟读</button><div id="shadow-box">${ui.shadow.html || ""}</div>` : ""}
    <p id="practice-out"></p>`);
}

function practiceBank() {
  if (lang() === "ko") return catalog.diary[Math.max(0, nextOpenDay() - 1)].words;
  return recommendLesson(catalog.lessons, state.lessons)?.words || [];
}

function practiceChoices(item, bank) {
  const right = item.zh || item.meaning;
  const others = bank.map((word) => word.zh || word.meaning).filter((meaning) => meaning && meaning !== right);
  return [right, others[0] || "水", others[1] || "朋友"].slice(0, 3);
}

function library(query) {
  const q = (query.get("q") || "").toLowerCase();
  const theme = query.get("theme") || "全部";
  const themes = ["全部", "daily", "travel", "work", "interview", "podcast"];
  const graded = query.get("graded") === "1";
  const items = catalog.lessons.filter((item) => (theme === "全部" || item.theme === theme) && `${item.title} ${item.summary}`.toLowerCase().includes(q));
  return page("英语", graded ? "按 CEFR 选 i+1" : "听力库", `<div class="page-hero">${scene("library")}<p>学完一段后，首页会推荐高一小级的材料。韩语不使用 CEFR。</p></div><div class="bar">${themes.map((item) => `<a class="${item === theme ? "primary" : "secondary"}" href="#/library?theme=${encodeURIComponent(item)}">${esc(item === "全部" ? "全部" : item)}</a>`).join("")}<a class="${state.settings.view === "grid" ? "primary" : "secondary"}" href="#" data-act="toggle-view">${state.settings.view === "grid" ? "网格" : "列表"}</a></div><form class="bar" data-act="search-library"><input name="q" class="pill-input" value="${esc(q)}" placeholder="🔍 搜索听力内容…"></form><div class="${state.settings.view === "grid" ? "modules" : "modules list-modules"}">${items.length ? items.map((item, index) => `<a class="card module" href="#/source/${item.id}">${artCopy("cup", index, item.title, `${item.cefr} · ${item.minutes} 分钟`, lessonDone(state.lessons[item.id]) ? "四步完成" : `${(state.lessons[item.id]?.steps || []).length}/4`)}</a>`).join("") : emptyState("library", "没有找到这段材料。换个词再搜一次。")}</div>`);
}

// 听力:转录 / 练习 / 复述三页签(听点点式)。
// 旧链接 #/listen/:id/:step(0 盲听 1 精听 2 跟读)会跳进练习页,旧步数 +1。
function listen(route) {
  const parts = route.parts;
  const id = parts[1];
  const piece = findPiece(id);
  if (!piece) return page("精听", "没有这段材料", `<a href="#/library">回内容库</a>`);
  const lines = linesOf(piece);
  const prog = lessonProgress(id);
  const segments = getSegments(id, lines);
  const segTotal = Math.max(1, segments.length);
  let tab = parts[2] || "transcript";
  let seg = Math.max(0, Math.min(segTotal - 1, Number(route.query.get("seg") || 0)));
  let step = Math.max(0, Math.min(3, Number(route.query.get("step") || 0)));
  if (tab !== "transcript" && tab !== "practice" && tab !== "retell" && tab !== "edit") {
    const oldStep = Number(tab);
    tab = "practice";
    step = Number.isNaN(oldStep) ? 0 : Math.min(3, oldStep + 1);
    seg = 0;
    // 旧地址只认一次:把地址栏改写成新地址,下次打开直接走新路由。
    // (Node 测试里没有 history,先判断再改写。)
    if (typeof history !== "undefined") history.replaceState(null, "", `#/listen/${id}/practice?seg=0&step=${step}`);
  }
  // 练习进度、句子详情这类临时状态,切了材料就清掉。
  if (ui.listenPiece !== id) {
    ui.listenPiece = id;
    ui.previewIdx = 0;
    ui.previewKey = "";
    ui.sentenceSheet = null;
    ui.blindReveal = -1;
    ui.editLine = -1;
  }
  // 听力页不用旧的内联编辑(ui.editing 是日记那边的);编辑走专门的编辑页。
  ui.editing = false;
  ui.listenSeg = seg;
  const level = piece.lang === "ko" ? (piece.level || "TOPIK") : `${piece.cefr || "未分级"} · ${piece.minutes || "?"} 分钟`;
  const face = ui.cheer?.mood || "think";
  const feedback = takeCheer();
  const body =
    tab === "transcript" ? listenTranscript(piece, lines, segments, prog)
    : tab === "retell" ? listenRetell(piece, lines, segments, prog)
    : tab === "edit" ? listenEdit(piece, lines)
    : listenPractice(piece, lines, segments, seg, step, prog);
  return `<div class="listen-page${ui.hideZh ? " hide-zh" : ""}" data-piece="${esc(id)}">
    <div class="diary-title">${xiaoyuan(face)}<div><p class="eyebrow">${esc(level)}</p><h1>${esc(piece.title)}</h1><p>先看转录，再分段练习，最后用自己的话复述出来。</p></div></div>${feedback}
    ${tab === "edit" ? "" : `<nav class="listen-tabs" role="tablist" aria-label="听力页签">
      <a role="tab" aria-selected="${tab === "transcript"}" class="${tab === "transcript" ? "active" : ""}" href="#/listen/${esc(id)}/transcript">转录</a>
      <a role="tab" aria-selected="${tab === "practice"}" class="${tab === "practice" ? "active" : ""}" href="#/listen/${esc(id)}/practice?seg=${seg}&step=0">练习</a>
      <a role="tab" aria-selected="${tab === "retell"}" class="${tab === "retell" ? "active" : ""}" href="#/listen/${esc(id)}/retell">复述</a>
    </nav>`}
    ${body}
  </div>`;
}

// 转录和盲听共用的两行播放条:上行时间/进度,下行控制钮,下面再跟一个“回到
// 当前”悬浮按钮。转录有分段钮(主按钮走 listen-play),盲听没有(主按钮走
// blind-play,从当前句续播)。base 是这段在整段里的起始句,盲听按段里算
// 第 X 句;转录 base 是 0。
function listenPlayerbar(piece, lines, { segBtn = false, playAct = "listen-play", base = 0 } = {}) {
  const at = Math.max(0, Math.min((ui.index || 0) - base, lines.length - 1));
  return `<div class="listen-playerbar" role="region" aria-label="播放器">
      <div class="listen-timerow">
        <span class="listen-time" id="listen-time-cur">${piece.mediaKey ? "0:00" : `第 ${at + 1} 句`}</span>
        <input id="listen-seek" type="range" min="0" max="${piece.mediaKey ? 100 : Math.max(0, lines.length - 1)}" value="${piece.mediaKey ? 0 : at}" data-act="listen-seek" aria-label="播放进度">
        <span class="listen-time" id="listen-time-total">${piece.mediaKey ? "--:--" : `共 ${lines.length} 句`}</span>
      </div>
      <div class="listen-controls">
        <button type="button" data-act="listen-loop" aria-label="循环本句">${ui.loop ? "循环中" : "循环"}</button>
        ${segBtn ? `<button type="button" data-act="listen-seg-btn" aria-label="分段">分段</button>` : ""}
        <button type="button" data-act="listen-prev" aria-label="上一句">上一句</button>
        <button type="button" class="player-main" data-act="${playAct}" aria-label="播放当前句">▶</button>
        <button type="button" data-act="listen-next-line" aria-label="下一句">下一句</button>
        <button type="button" data-act="listen-rate" aria-label="倍速">${ui.rate || 1}×</button>
        <button type="button" data-act="subtitle-settings" aria-label="字幕设置">字幕</button>
      </div>
    </div>
    <button type="button" class="listen-back-fab fab-hidden" data-act="listen-back" aria-label="回到当前句">回到当前</button>`;
}

// 转录页的翻译状态:缺中文时先露一句“正在翻译中，已翻译 X/Y 句”,补失败了换成重试按钮。
function translationNote(piece, lines) {
  const status = translationStatus(piece.id, lines);
  if (!status.missing) return "";
  if (status.failed && !status.working) return `<p class="translate-note" data-id="${esc(piece.id)}"><button type="button" class="secondary" data-act="retry-translations" data-id="${esc(piece.id)}">翻译没取到，点一下重试</button></p>`;
  return `<p class="muted translate-note" data-id="${esc(piece.id)}">正在翻译中，已翻译 ${status.translated}/${status.total} 句</p>`;
}

// ---- 转录 ----
function listenTranscript(piece, lines, segments, prog) {
  const langName = piece.lang === "ko" ? "ko" : "en";
  const seg = ui.listenSeg || 0;
  const chips = segments.map((group, i) => {
    const done = segmentDone(prog, i);
    return `<button type="button" class="seg-chip${i === seg ? " current" : ""}${done ? " done" : ""}" data-act="goto-segment" data-seg="${i}" data-id="${esc(piece.id)}">分段 ${i + 1}${done ? " ✓" : ""}</button>`;
  }).join("");
  const rows = lines.map((line, index) => {
    const fav = !!state.listenFavs?.[lineKey(piece.id, index)];
    const missed = !!state.listenMissed?.[lineKey(piece.id, index)];
    return `<article class="transcript-line${ui.index === index ? " on" : ""}" id="line-${index}" data-line="${index}">
      <div class="transcript-text" data-act="play-line" data-i="${index}" role="button" tabindex="0" title="点一下就读这句">
        <span class="line-no">${index + 1}</span>
        <span class="line-body"><span class="line-text${subHidden("captions", piece.id, index) ? " hidden" : ""}">${linkify(line.text || "", langName, { sentence: line.text || "", zh: line.zh || "", phrases: getPhrases(piece.id, index) })}</span>${line.zh ? `<span class="line-zh${subHidden("captionsZh", piece.id, index) ? " hidden" : ""}">${esc(line.zh)}</span>` : ""}</span>
      </div>
      <div class="sentence-tools" role="group" aria-label="这句的操作">
        <button type="button" data-act="copy-line" data-text="${esc(line.text || "")}">复制</button>
        <button type="button" data-act="edit-line" data-line="${index}">编辑句子</button>
        <button type="button" data-act="explain" data-i="${index}">AI 讲解</button>
        <button type="button" data-act="fav-line" data-id="${esc(piece.id)}" data-line="${index}" aria-pressed="${fav}">${fav ? "★ 已收藏" : "☆ 收藏"}</button>
      </div>
      ${missed ? `<p class="line-missed">⚠ 上次盲听没听懂，精听时重点看这句。</p>` : ""}
    </article>`;
  }).join("");
  return `<section class="transcript">
    <div class="transcript-top">
      <div class="seg-chips" aria-label="分段">${chips}<button type="button" class="seg-chip reseg" data-act="resegment-listen" data-id="${esc(piece.id)}">重新分段</button></div>
      <div class="transcript-actions">
        <button type="button" data-act="listen-download" aria-label="下载">↓</button>
        <button type="button" data-act="listen-more" aria-label="更多">•••</button>
      </div>
    </div>
    <p class="muted">点一句就从这句开始连着读，读到全文末尾才停；想停就按暂停。点分段就滚到那一段。分段是小源按意思切的，不满意可以点「重新分段」。</p>
    ${translationNote(piece, lines)}
    <div class="transcript-lines">${rows}</div>
    ${piece.mediaKey ? `<audio id="media" class="media" data-media="${esc(piece.mediaKey)}" hidden></audio>` : ""}
    ${listenPlayerbar(piece, lines, { segBtn: true })}
    <p class="muted player-hint">字幕按钮可以调原文和翻译是显示、点一下再显示，还是不显示。</p>
  </section>`;
}

// 秒数 -> mm:ss(编辑页的时间戳用)。
function mmss(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

// ---- 编辑句子(单独一页,照着听点点的编辑页排版,粉粉的可爱风) ----
// 从转录的“编辑句子”或播放器工具的“编辑字幕”进来,顶上有返回,改完点保存回转录。
function listenEdit(piece, lines) {
  const focus = ui.editLine;
  const rows = lines.map((line, index) => {
    const time = line.start != null && line.end != null ? `${mmss(line.start)} - ${mmss(line.end)}` : "";
    return `<article class="card edit-card${focus === index ? " edit-focus" : ""}" id="edit-row-${index}">
      <div class="edit-card-head">
        <span class="edit-no">${index + 1}</span>
        ${time ? `<span class="edit-time">${esc(time)}</span>` : ""}
        <span class="edit-move">
          <button type="button" data-act="edit-move" data-i="${index}" data-dir="-1" ${index === 0 ? "disabled" : ""} aria-label="上移">↑</button>
          <button type="button" data-act="edit-move" data-i="${index}" data-dir="1" ${index === lines.length - 1 ? "disabled" : ""} aria-label="下移">↓</button>
        </span>
        <button type="button" class="secondary edit-split" data-act="split" data-i="${index}">拆句</button>
      </div>
      <input class="edit-src" data-act="edit-src" data-i="${index}" value="${esc(line.text || "")}" placeholder="原文" aria-label="原文">
      <input class="edit-zh" data-act="edit-zh" data-i="${index}" value="${esc(line.zh || "")}" placeholder="中文翻译" aria-label="中文翻译">
      <div class="bar edit-card-actions">
        <button type="button" class="secondary" data-act="merge" data-i="${index}" ${index === lines.length - 1 ? "disabled" : ""}>合并</button>
        <button type="button" class="secondary" data-act="edit-add" data-i="${index}">+ 新增句子</button>
      </div>
    </article>`;
  }).join("");
  return `<section class="edit-page">
    <div class="edit-head"><a class="edit-back" href="#/listen/${esc(piece.id)}/transcript" aria-label="返回转录">‹</a><h2>编辑句子</h2></div>
    <div class="bar"><button type="button" class="primary" data-act="edit-add" data-i="-1">+ 新增句子</button></div>
    <div class="edit-list">${rows || `<p class="empty">还没有句子，点上面加一句。</p>`}</div>
    <div class="edit-bottombar" role="region" aria-label="编辑操作">
      <button type="button" class="secondary" data-act="resegment">AI 拆分</button>
      <button type="button" class="secondary" data-act="edit-reset">重置</button>
      <button type="button" class="primary" data-act="edit-save">保存</button>
    </div>
  </section>`;
}

// ---- 练习 ----
function listenPractice(piece, lines, segments, seg, step, prog) {
  const langName = piece.lang === "ko" ? "ko" : "en";
  const group = segments[seg] || [];
  const base = group[0] ?? 0;
  const segLines = group.map((i) => lines[i]).filter(Boolean);
  ui.segBase = base;
  ui.segTotal = segLines.length;
  const done = segStepsOf(prog, seg);
  const head = `<div class="practice-head">
    <button type="button" class="seg-no" data-act="listen-progress" data-id="${esc(piece.id)}" aria-label="练习进度">#${seg + 1}</button>
    <div class="practice-steps" role="tablist" aria-label="练习步骤">
      ${PRACTICE_STEP_LABELS.map((label, i) => `<a role="tab" aria-selected="${step === i}" class="practice-step${step === i ? " current" : ""}${done.has(i) ? " done" : ""}" href="#/listen/${esc(piece.id)}/practice?seg=${seg}&step=${i}"><span class="step-no">${i + 1}</span>${label}</a>`).join("")}
    </div>
  </div>`;
  const body =
    step === 0 ? practicePreview(piece, seg, langName)
    : step === 1 ? practiceBlind(piece, segLines, base, langName)
    : step === 2 ? practiceIntensive(piece, segLines, base, langName)
    : practiceShadow(piece, seg, segLines, base, langName, prog);
  const missedCount = group.filter((i) => state.listenMissed?.[lineKey(piece.id, i)]).length;
  const nextLabel = step < 3 ? "下一步" : seg < segments.length - 1 ? "练下一段 →" : "去复述 →";
  return `<section class="practice">
    ${head}
    <p class="muted">第 ${seg + 1} 段 · ${segLines.length} 句${missedCount ? ` · 上次有 ${missedCount} 句没听懂` : ""} · 已完成 ${done.size}/4 步</p>
    ${body}
    <button type="button" class="primary practice-next" data-act="practice-done" data-id="${esc(piece.id)}" data-seg="${seg}" data-step="${step}">${nextLabel}</button>
  </section>`;
}

// 练习第 0 步:预习。词是小源从这段里挑的,第一次打开要等几秒 AI 挑词。
function practicePreview(piece, seg, langName) {
  const key = segKey(piece.id, seg);
  const cached = getPreviewWords(piece.id, seg);
  if (ui.previewKey !== key) { ui.previewKey = key; ui.previewIdx = 0; }
  if (!cached) {
    return `<div class="card"><p><b>小源正在从这段里挑值得学的词……</b></p><p class="muted">第一次打开要等几秒，挑好就存下来，下次直接看。只挑这段里出现、学了就能用的实词，不挑虚词和太简单的词。</p></div>`;
  }
  const idx = Math.max(0, Math.min(ui.previewIdx, cached.length - 1));
  const word = cached[idx];
  const ipa = langName === "ko" ? "" : [word.ipa ? `美 /${word.ipa}/` : "", word.ipaUk ? `英 /${word.ipaUk}/` : ""].filter(Boolean).join(" · ");
  return `<div class="word-card card">
    <div class="word-card-top"><span class="pill">${esc(word.pos || (langName === "ko" ? "单词" : "word"))}</span><button type="button" class="secondary" data-act="say" data-text="${esc(word.word)}" data-lang="${langName}">🔊 听发音</button></div>
    <h3>${esc(word.word)}</h3>
    ${ipa ? `<p class="muted">${esc(ipa)}</p>` : `<p class="muted">${langName === "ko" ? "点右上角听发音" : ""}</p>`}
    <p><b>${esc(word.meaning)}</b></p>
    ${word.def ? `<p>${esc(word.def)}</p>` : ""}
    ${word.example ? `<p class="word-example">${esc(word.example)}<br><span class="muted">${esc(word.exampleZh || "")}</span></p>` : ""}
    <div class="bar"><button type="button" class="secondary" data-act="save-known" data-word="${esc(word.word)}" data-lang="${langName}" data-meaning="${esc(word.meaning)}">加入生词本</button></div>
  </div>
  <div class="word-nav">
    <button type="button" class="secondary" data-act="preview-prev" ${idx === 0 ? "disabled" : ""}>← 上一个</button>
    <span>第 ${idx + 1} / ${cached.length} 个</span>
    <button type="button" class="secondary" data-act="preview-next" ${idx >= cached.length - 1 ? "disabled" : ""}>下一个 →</button>
  </div>
  ${bar(idx + 1, cached.length)}`;
}

// 练习第 1 步:盲听。只播这一段,不看字幕;哪句没听懂就点「听不懂」。
function practiceBlind(piece, segLines, base, langName) {
  const reveal = ui.blindReveal;
  const allLines = linesOf(piece);
  const revealedLine = reveal >= 0 ? allLines[reveal] : null;
  // 盲听也用和转录一样的完整播放条(时间行 + 循环/上一句/▶/下一句/倍速/
  // 字幕,没有分段钮);字幕工具还是藏在“更多”后面。playerHtml 只留文稿
  // 进度行和工具行,原来的瘦控制条不画了。文稿糊着也能看见(blurText),
  // 点了不读,听不懂那句才露出来。
  return `${listenPlayerbar(piece, segLines, { playAct: "blind-play", base })}
  ${playerHtml({ id: piece.id, lines: segLines, lang: langName, hideText: true, collapseTools: true, hideControls: true, blurText: true, mediaKey: piece.mediaKey, mediaKind: piece.mediaKind, base, segPlay: true })}
  <button type="button" class="listen-missed-fab" data-act="listen-missed" data-id="${esc(piece.id)}" aria-label="听不懂">👂 听不懂</button>
  <div class="bar blind-actions">
    ${reveal >= 0 && revealedLine ? `<span class="pill">第 ${reveal - base + 1} 句：${esc(revealedLine.text || "")}</span>` : `<span class="muted">正在播哪句没听懂，就点「听不懂」，那句会露出来，精听时也会标出来。</span>`}
  </div>`;
}

// 练习第 2 步:精听。点一句打开详情底页:意群、重点表达、举一反三、笔记。
function practiceIntensive(piece, segLines, base, langName) {
  const missed = new Set(Object.keys(state.listenMissed || {}).filter((k) => k.startsWith(`${piece.id}:`)).map((k) => Number(k.split(":")[1])));
  const hasMissed = segLines.some((_, i) => missed.has(base + i));
  return `${playerHtml({ id: piece.id, lines: segLines, lang: langName, collapseTools: true, mediaKey: piece.mediaKey, mediaKind: piece.mediaKind, base, segPlay: true, detailMode: true, missed })}
  ${hasMissed ? `<p class="muted">⚠ 上次盲听没听懂的句子已经标出来了，先看那几句。</p>` : ""}
  <p class="muted">点一句打开详细讲解：意群、重点表达、举一反三，还有你自己的笔记。</p>`;
}

// 练习第 3 步:跟读。一次只练一句卡片:原文(重点词画粉线)+中文、已听次数,
// 下面一行控制钮(循环/播放/录音/听录音/倍速/字幕),再下面是这段其余的句子,
// 点哪句就练哪句。底下是这段的统计。
function practiceShadow(piece, seg, segLines, base, langName, prog) {
  const allLines = linesOf(piece);
  const keyIdx = (piece.keyLines || []).map(Number).filter((i) => i >= base && i < base + segLines.length);
  const targets = keyIdx.length ? keyIdx : segLines.map((_, i) => base + i);
  if (!targets.length) return `<p class="empty">这一段没有句子。</p>`;
  // 下面那排是这段全部的句子(不只是关键句),点哪句就练哪句。
  const segIdx = segLines.map((_, i) => base + i);
  const current = segIdx.includes(ui.shadowLine) ? ui.shadowLine : targets[0];
  const line = allLines[current];
  if (!line) return `<p class="empty">这一段没有句子。</p>`;
  // 重点词:这句的重点短语(讲解里的重点表达优先,没看过讲解就用 AI 挑
  // 的画线短语),再没有就标这句里最长的词,卡片上总有一个词亮着。
  const expr = getPhrases(piece.id, current)?.[0]?.text || longestWord(line.text, langName);
  const count = prog.lineListens?.[current] || 0;
  const recKey = `${piece.id}:${current}`;
  const recording = ui.recording?.key === recKey;
  const listened = Object.values(prog.lineListens || {}).reduce((n, c) => n + (c || 0), 0);
  const recorded = Object.keys(ui.recordings || {}).filter((k) => k.startsWith(`${piece.id}:`)).length;
  const favCount = Object.keys(state.listenFavs || {}).filter((k) => k.startsWith(`${piece.id}:`)).length;
  const others = segIdx.filter((i) => i !== current);
  return `<article class="card shadow-card-now">
    <div class="shadow-card-head"><span class="shadow-count">已听 ${count} 次</span></div>
    <p class="shadow-text" data-i="${current}">${linkify(line.text, langName, { sentence: line.text, zh: line.zh || "", highlight: expr })}</p>
    ${line.zh ? `<p class="muted shadow-zh">${esc(line.zh)}</p>` : ""}
    <div class="bar shadow-controls">
      <button type="button" class="${ui.loop ? "primary" : "secondary"}" data-act="loop" aria-label="循环本句">循环</button>
      <button type="button" class="secondary" data-act="shadow-start" data-text="${esc(line.text)}" data-lang="${langName}" data-piece="${esc(piece.id)}" data-line="${current}">▶ 播放</button>
      <button type="button" class="shadow-mic${recording ? " recording" : ""}" data-act="record-toggle" data-id="${esc(piece.id)}" data-line="${current}" aria-label="录音">${recording ? "■ 停止" : "🎙"}</button>
      <button type="button" class="secondary" data-act="record-play" data-id="${esc(piece.id)}" data-line="${current}" aria-label="听我的录音">👂 听录音</button>
      <button type="button" class="secondary" data-act="listen-rate" aria-label="倍速">${ui.rate || 1}×</button>
      <button type="button" class="${ui.hideZh ? "secondary" : "primary"}" data-act="listen-sub" aria-label="字幕开关">字幕</button>
    </div>
  </article>
  ${others.length ? `<div class="shadow-list">${others.map((i) => `<button type="button" class="shadow-line" data-act="shadow-pick" data-i="${i}">${esc(allLines[i]?.text || "")}</button>`).join("")}</div>` : ""}
  <p class="muted shadow-stats">🎧 已听 ${listened} 次 · 🎙 录了 ${recorded} 句 · ⭐ 收藏 ${favCount} 句</p>
  <div id="shadow-box">${ui.shadow.html || ""}</div>`;
}

// 复述只有语音一种:点圆圈说,小源听完接话。下面是这次对话的记录。
const RETELL_MIC_SVG = `<svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true"><g fill="#fff"><rect x="24" y="8" width="16" height="30" rx="8"/><path d="M18 30a14 14 0 0 0 28 0" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><rect x="30" y="44" width="4" height="8" rx="2"/><rect x="22" y="52" width="20" height="4" rx="2"/></g><circle cx="28.5" cy="21" r="2.2" fill="#f2a0b5"/><circle cx="35.5" cy="21" r="2.2" fill="#f2a0b5"/><path d="M28.5 26.5q3.5 3 7 0" fill="none" stroke="#f2a0b5" stroke-width="2" stroke-linecap="round"/></svg>`;

function listenRetell(piece, lines, segments, prog) {
  const langName = piece.lang === "ko" ? "ko" : "en";
  const seg = ui.listenSeg || 0;
  const saved = state.listenRetell?.[piece.id];
  if (ui.retell.piece !== piece.id) {
    ui.retell = {
      messages: saved?.messages?.length ? saved.messages : [{ role: "ai", text: RETELL_OPENER }],
      busy: false, listening: false, transcribing: false, recording: null, recordTimer: null, menuOpen: false, piece: piece.id,
    };
  }
  const rt = ui.retell;
  const chatList = `<div class="chat-list">${rt.messages.map((m) => `<p class="${m.role === "user" ? "chat-user" : "chat-ai"}">${linkify(m.text, langName, { sentence: m.text })}</p>`).join("")}</div>`;
  return `<section class="retell">
    <p class="muted">正在复述第 ${seg + 1} 段 · <a href="#/listen/${esc(piece.id)}/practice?seg=${seg}&step=0">换一段</a></p>
    <div class="retell-orb-wrap">
      <button type="button" class="retell-orb${rt.listening ? " listening" : ""}" data-act="retell-talk" data-id="${esc(piece.id)}" ${rt.busy || rt.transcribing ? "disabled" : ""} aria-label="点一下开始说">${rt.listening ? "正在听…" : rt.transcribing ? "正在转文字…" : rt.busy ? "小源正在想…" : RETELL_MIC_SVG}</button>
      <p class="retell-prompt">${rt.listening ? "我在听，说完点一下圆圈停下来，小源就接话。" : "点一下圆圈开始说，说完再点一下停下来，小源就接话。"}</p>
    </div>${chatList}
    <p class="muted">小源只会顺着这段的内容跟你聊，不会跑题，也不会考你。想不起来就说「不记得了」。</p>
  </section>`;
}

const ARTICLE_SOURCES = [
  { id: "voa", name: "VOA Learning English", url: "https://learningenglish.voanews.com/", desc: "美国之音慢速英语，新闻和故事都分了难度，适合从 Level 1 开始听。", note: "内容属于美国政府公有领域。" },
  { id: "bbc", name: "BBC Learning English", url: "https://www.bbc.co.uk/learningenglish/", desc: "BBC 的 6 Minute English 和新闻回顾，每集六分钟，带文字稿。", note: "文字稿来自 BBC，学习时请保留出处。" },
  { id: "ted", name: "TED", url: "https://www.ted.com/talks", desc: "TED 演讲大多带英文文字稿，话题广，适合进阶听力。", note: "TED 有时会拒绝服务器抓取，抓不到就直接打开原文看，或找同名 YouTube 视频抓字幕。" },
  { id: "wikipedia", name: "维基百科", url: "https://www.wikipedia.org/", desc: "英文和韩文词条都有，感兴趣的话题直接读全文。", note: "文字采用 CC BY-SA 协议，学习时请保留出处。" },
];

function articles() {
  const preview = ui.articlePreview;
  return page(lang() === "ko" ? "한국어" : "ENGLISH", "文章库", `<div class="page-hero">${scene("library")}<p>先去原网站挑一篇你喜欢的文章，再把链接粘回来，小源帮你抓正文、翻中文，变成逐句精听。正文来自原网站，仅供自己学习。</p></div>
    <div class="modules">${ARTICLE_SOURCES.map((source) => `<a class="card article-card" href="${source.url}" target="_blank" rel="noopener"><b>${esc(source.name)}</b><p>${esc(source.desc)}</p><small>${esc(source.note)}</small><span class="secondary">打开网站自己挑 →</span></a>`).join("")}</div>
    <section class="card import-card"><h3>🔗 粘贴文章链接抓正文</h3>
    <p class="sub">支持 VOA Learning English、BBC Learning English、TED 和维基百科（英文、韩文）的文章链接。</p>
    <label class="field-label" for="article-url">文章链接</label>
    <input id="article-url" placeholder="粘贴你挑好的文章链接">
    <div class="bar"><button type="button" class="primary" data-act="fetch-article">抓正文</button></div>
    <p id="article-status" class="import-status"></p>
    ${preview ? `<div class="article-preview"><h3>${esc(preview.title || "")}</h3><p class="sub">来自 ${esc(preview.provider || preview.source || "")} · <a href="${esc(preview.url || "")}" target="_blank" rel="noopener">看原文</a></p><p class="reading">${esc(String(preview.text || "").slice(0, 600))}${String(preview.text || "").length > 600 ? "……" : ""}</p><div class="bar"><button type="button" class="primary" data-act="article-listen">开始精听</button><button type="button" class="secondary" data-act="article-save">只收藏</button></div></div>` : ""}
    </section>`);
}

// One short line per file in 我的文件: sentence count + Chinese-translation
// progress, or what kind of file it is when there are no sentences yet.
// Only successfully fetched files (status "ready") are shown at all.
function importSummary(item) {
  const lines = item.lines || [];
  if (lines.length) {
    const zh = lines.filter((line) => line.zh).length;
    return `共 ${lines.length} 句 · 中文 ${zh}/${lines.length}`;
  }
  if (item.mediaKind === "video") return "视频已保存";
  if (item.mediaKind === "audio") return "音频已保存";
  return "已保存";
}

function importer() {
  const ko = lang() === "ko";
  const chips = ["YouTube", "Apple Podcasts", "RSS", "Bilibili", "抖音", "小红书"].map((name) => `<span class="platform-chip">${esc(name)}<em>${name === "YouTube" ? "有字幕可转写" : "尚未连接"}</em></span>`).join("");
  return page(ko ? "韩语转写" : "英语转写", "导入", `<div class="import-hero"><span class="import-face">${xiaoyuan("happy")}</span><div><p class="import-tagline">把你喜欢的内容拿来学，听起来才不累 ⛵</p><p class="sub">最重要的不是替你挑教材，而是让你把本来就关心的内容拿来学。内容有吸引力，才更容易反复听、反复练。</p><p class="import-flow"><span>导入之后</span><b>转录完成</b><i>→</i><b>看字幕和翻译</b><i>→</i><b>按句重听</b><i>→</i><b>拆成小段练习</b></p></div></div>
    <p class="sub">想直接挑文章？<a class="secondary" href="#/articles">去文章库</a></p>
    <form id="import-form">
      <div class="import-grid">
        <section class="card import-card">
          <h3>🔗 链接导入</h3>
          <p class="sub">单条内容可以直接学；频道、播客和播放列表现在还抓不到。</p>
          <div class="platform-chips">${chips}</div>
          <p class="sub">YouTube 有字幕的视频可以直接抓英语和韩语字幕转写，一个视频可能只有其中一种；其他平台还没有单独的数据接口，现在还抓不到内容。想马上学，就用右边的本地文件或下面的自己定制。</p>
          <label class="field-label" for="import-url">粘贴链接</label>
          <input id="import-url" placeholder="YouTube / Apple Podcasts / RSS / Bilibili / 抖音 / 小红书">
          <small class="field-hint">粘贴 YouTube 链接，点下面的按钮会同时试着抓它的英语和韩语字幕来转写，一个视频可能只有其中一种字幕；两种都有的话会各建一个精听材料。没有字幕的视频抓不到。其他平台的链接现在还抓不到。想转写自己的音频，请上传音频（MP3 / WAV / AAC / M4A，2.5 MB 以内）再点“转写”。</small>
          <div class="bar"><button type="button" class="primary" data-act="save-import">抓字幕并学习</button></div>
        </section>
        <section class="card import-card">
          <h3>📂 上传自己的素材</h3>
          <p class="sub">本地文件都留在这台设备上，不会上传到别处。</p>
          <label class="dropzone" id="import-dropzone" for="media-file"><span class="dropzone-icon">🎧</span><b>把音频或视频拖到这里，或点一下选择文件</b><small id="dropzone-hint">MP3 / WAV / AAC / M4A 可自动转写（2.5 MB 以内）· 视频可播放</small><input id="media-file" type="file" accept="audio/*,video/*"></label>
          <label class="field-label" for="text-file">文本、字幕或 EPUB</label>
          <label class="file-pill" for="text-file">📄 选择文件<input id="text-file" type="file" accept=".txt,.srt,.vtt,.epub,text/plain" data-act="file-picked" data-name="text-file-name"></label>
          <span class="file-name" id="text-file-name">还没有选文件 ✦</span>
          <small class="field-hint">TXT / SRT / VTT / EPUB，EPUB 会自动抽出章节文字。</small>
          <label class="field-label" for="image-file">图片</label>
          <label class="file-pill" for="image-file">🖼️ 选择图片<input id="image-file" type="file" accept="image/*" data-act="file-picked" data-name="image-file-name"></label>
          <span class="file-name" id="image-file-name">还没有选图片 ✦</span>
          <small class="field-hint">图片先存在这台设备上。</small>
          <p class="field-hint">百度网盘文件：先把文件下载到这台设备，再从上面上传。网盘直连尚未连接。</p>
          <label class="field-label" for="import-text">直接粘贴文字稿</label>
          <textarea id="import-text" rows="4" placeholder="粘贴原文，保存后会自动按句拆开，逐句精听"></textarea>
          <div class="bar import-actions"><button type="button" class="primary" data-act="save-import">保存到资料库</button><button type="button" class="secondary" data-act="transcribe">转写</button></div>
          <p id="import-status" class="import-status"></p>
        </section>
      </div>
      <section class="card import-card">
        <h3>✦ 自己定制</h3>
        <p class="sub">没有现成材料？写一段文字，或者让 AI 按场景生成一段原创练习。只做英语和韩语，免费、无限用。</p>
        <div class="grid-3"><label class="field-label" for="gen-scene">场景<input id="gen-scene" placeholder="场景，例如问路"></label><label class="field-label" for="gen-topic">话题<input id="gen-topic" placeholder="话题"></label><label class="field-label" for="gen-level">难度<select id="gen-level">${(ko ? ["TOPIK 1", "TOPIK 2", "TOPIK 3", "TOPIK 4", "TOPIK 5", "TOPIK 6"] : ["A1", "A2", "B1", "B2", "C1", "C2"]).map((level) => `<option>${level}</option>`).join("")}</select></label></div>
        <div class="bar"><button type="button" class="primary" data-act="generate">按场景生成</button></div>
      </section>
    </form>
    <h2>我的文件</h2><div class="cards">${state.imports.filter((item) => item.status === "ready").map((item) => `<a class="card" href="#/source/${item.id}"><b>${esc(item.title)}</b><small>${esc(importSummary(item))}</small></a>`).join("") || "<p class='muted'>还没有成功抓到的文件。贴一个 YouTube 链接、传一段音频，或者粘贴文字试试。</p>"}</div>`);
}

function drama() {
  const items = catalog.dramas.filter((item) => (item.lang || "en") === lang());
  return page(lang() === "ko" ? "韩语剧集" : "英语剧集", "从情景喜剧到职场", `<div class="page-hero">${scene("drama")}<p>每一段都是一两分钟的精听，另有一个只计时的泛看。顺序是情景喜剧、生活，然后职场。</p></div><div class="modules">${items.map((item, index) => `<a class="card module" href="#/source/${item.id}">${artCopy("drama", index, item.title, `${item.grade} · ${item.cefr || item.level}`, item.summary)}</a>`).join("")}</div>`);
}

function podcast() {
  const items = catalog.podcasts.filter((item) => item.lang === lang());
  return page(lang() === "ko" ? "韩语播客" : "英语播客", "只练一小段", `<div class="page-hero">${scene("podcast")}<p>只练一小段，听完就可以离开。</p></div><div class="modules">${items.map((item, index) => `<a class="card module" href="#/source/${item.id}">${artCopy("podcast", index, item.title, item.appleNote, "打开这一小段")}</a>`).join("")}</div>`);
}

function passive() {
  const pieces = [...catalog.lessons, ...catalog.radios, ...catalog.podcasts, ...state.imports].filter((item) => (item.lang || "en") === lang() || (!item.lang && lang() === "en"));
  const list = state.playlists[0];
  return page("熏听", "连续播放", `<p>熏听单独计时，不会把日记或四步精听标成完成。</p><label>睡眠定时<select data-act="sleep"><option value="0">不关闭</option><option value="15">15 分钟</option><option value="30">30 分钟</option><option value="45">45 分钟</option></select></label><div class="cards">${pieces.map((item) => `<article class="card"><b>${esc(item.title)}</b><button type="button" class="secondary" data-act="queue" data-id="${esc(item.id)}">${list.itemIds.includes(item.id) ? "移出" : "加入"}</button></article>`).join("")}</div><button type="button" class="primary" data-act="passive-play">连续播放</button><p class="muted">已熏听 ${Math.round(state.stats.passiveMs / 60000)} 分钟</p>`);
}

function me() {
  const voices = VOICES;
  const earned = catalog.diary.filter((item) => dayDone(state, item.day));
  const face = earned.length ? "celebrate" : "happy";
  return `<div class="me-head">${xiaoyuan(face)}<div><div class="eyebrow">账号</div><h1 class="page-title">${esc(state.user.nickname || "我的")}</h1><p>学习记录保存在这台设备；登录后还会同步到云端，换设备也能接着学。</p></div></div>
    <section class="me-section"><h2>账号</h2><div class="card nick-row"><label>怎么称呼你<input id="nick" class="pill-input" value="${esc(ui.nickDraft ?? state.user.nickname)}"></label><button type="button" class="primary" data-act="save-nick">保存</button></div>
    <h3 class="me-sub">登录账号</h3>${cloudHtml()}</section>
    <section class="me-section"><h2>我的学习</h2>${pulseHtml(studyPulse())}
    <h3 class="me-sub">进度备份</h3><div class="card progress-card"><div class="bar"><button type="button" class="secondary" data-act="export-progress">导出进度</button><label class="secondary">导入进度<input id="progress-file" type="file" accept="application/json"></label></div><p class="muted">导出的文件也可以在另一台设备导入。</p></div></section>
    <section class="me-section"><h2>设置</h2><h3 class="me-sub">语言</h3><label>界面<select data-act="ui-lang"><option value="zh" ${state.settings.uiLang === "zh" ? "selected" : ""}>中文</option><option value="en" ${state.settings.uiLang === "en" ? "selected" : ""}>English</option><option value="ko" ${state.settings.uiLang === "ko" ? "selected" : ""}>한국어</option></select></label><p class="muted">母语讲解目前是中文。学习语言只有英语和韩语。</p>
    <h3 class="me-sub">朗读音色</h3>${Object.entries(voices).map(([code, list]) => `<article class="card"><b>${code}</b>${list.map((voice) => `<p><label><input type="radio" name="voice-${code}" data-act="voice" data-lang="${code}" value="${esc(voice.id)}" ${state.settings.voices[code]?.id === voice.id ? "checked" : ""}> ${esc(voice.name)} · ${esc(voice.note)}</label> <button type="button" class="secondary" data-act="preview-voice" data-lang="${code}" data-id="${esc(voice.id)}">试听</button> <button type="button" class="secondary" data-act="favorite-voice" data-lang="${code}" data-id="${esc(voice.id)}">${state.settings.voices[code]?.favorite && state.settings.voices[code]?.id === voice.id ? "已收藏" : "收藏"}</button></p>`).join("")}</article>`).join("")}</section>
    <section class="me-section me-devices"><h2>设备</h2>${state.devices.map((device) => `<div class="device-row"><b>${esc(device.name)}</b><small>${device.primary ? "主设备" : "其他设备"}${device.id === state.user.currentDeviceId ? " · 当前" : ""}</small>${device.primary ? "" : `<button type="button" class="ghost" data-act="primary" data-id="${esc(device.id)}">设为主设备</button>`}${device.id === state.user.currentDeviceId ? "" : `<button type="button" class="ghost" data-act="remove-device" data-id="${esc(device.id)}">移除</button>`}</div>`).join("")}</section>`;
}

// 我的 page: email + password login. Logged out shows the form; logged in
// shows the account, sync status and manual sync / sign-out buttons.
function cloudHtml() {
  const c = ui.cloud;
  if (!c.email) {
    return `<div class="card cloud-form"><div class="cloud-avatar">${xiaoyuan("happy")}</div><p>用邮箱注册一个账号，学习记录会同步到云端，换设备登录就能接着学。账号只用来存你的学习记录。</p><label>邮箱<input id="cloud-email" class="pill-input" type="email" autocomplete="email" placeholder="你的邮箱"></label><label>密码<input id="cloud-password" class="pill-input" type="password" autocomplete="current-password" placeholder="至少 6 位"></label>${c.message ? `<p class="warn">${esc(c.message)}</p>` : ""}<div class="bar"><button type="button" class="primary" data-act="cloud-signin">登录</button><button type="button" class="secondary" data-act="cloud-signup">注册</button></div></div>`;
  }
  return `<div class="card cloud-form"><p>已登录 · ${esc(c.email)}</p><p class="muted">${esc(syncStatusText(c.status, c.lastSyncAt))}</p>${c.message ? `<p class="warn">${esc(c.message)}</p>` : ""}<div class="bar"><button type="button" class="secondary" data-act="cloud-sync">手动同步</button><button type="button" class="ghost" data-act="cloud-signout">退出登录</button></div></div>`;
}

function pulseHtml(pulse) {
  return `<div class="stats grid" id="study-pulse"><div class="stat"><div class="stat-icon">🔥</div><div><small>连续学习</small><b id="streak-count">${pulse.streak} 天</b></div></div><div class="stat"><div class="stat-icon">📅</div><div><small>本周完成</small><b id="week-count">${pulse.week}/7</b></div></div></div>`;
}

function stats() {
  const dates = state.checkins.map((item) => item.date);
  const blind = state.stats.blindTotal ? Math.round((state.stats.blindCorrect / state.stats.blindTotal) * 100) : 0;
  const shadow = state.stats.shadowN ? Math.round(state.stats.shadowSum / state.stats.shadowN) : 0;
  return page("进度", "这一阵的学习", `${pulseHtml(studyPulse())}<div class="stats"><div><small>学习分钟</small><b>${Math.round(state.stats.studyMs / 60000)}</b></div><div><small>熏听分钟</small><b>${Math.round(state.stats.passiveMs / 60000)}</b></div><div><small>连续打卡</small><b>${streakFrom(dates, dayKey())}</b></div><div><small>本周完成</small><b>${weekCount(dates, dayKey())}/7</b></div><div><small>掌握的词</small><b>${masteredCount(words())}</b></div><div><small>跟读均分</small><b>${shadow}</b></div><div><small>盲听听懂</small><b>${blind}%</b></div><div><small>生词再用</small><b>${state.stats.vocabReuse}</b></div></div>`);
}

function source(id) {
  const piece = findPiece(id);
  if (!piece) return page("资料", "找不到", `<a href="#/library">返回</a>`);
  const level = piece.lang === "ko" || /[가-힣]/.test(piece.title || "") ? (piece.level || "TOPIK / 日记顺序") : (piece.cefr ? `${piece.cefr} · ${piece.minutes || "?"} 分钟` : "还没判断 CEFR");
  const prog = state.lessons[id];
  return page(piece.theme || piece.show || "资料", piece.title, `<p>${esc(piece.summary || piece.reason || "")}</p><p class="pill">${esc(piece.status || "ready")} · ${esc(level)}</p>${piece.appleNote ? `<p>${esc(piece.appleNote)}</p>` : ""}<div class="bar"><a class="primary" href="#/listen/${id}/transcript">进入精听</a></div><p id="source-note"></p>`);
}
