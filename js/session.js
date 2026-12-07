export const ui = {
  rate: 1,
  cap: "bi",
  loop: false,
  index: 0,
  piece: "",
  // Diary step-2 player: subtitle tools hidden behind 更多.
  playerMore: false,
  missedLine: -1,
  notice: "",
  mood: "happy",
  cheer: null,
  mapPage: null,
  review: 0,
  flipped: false,
  chatScene: "",
  chat: [],
  chatBusy: false,
  practice: { mode: "listen", index: 0, picked: "" },
  shadow: { html: "", attempts: 0, hard: [], text: "" },
  hangulTab: "read",
  vocabIndex: 0,
  wordFilter: "all",
  // Flip-card learn session: { bookId, lang, items, i, flipped, round, grades, done, total }
  learn: null,
  // Open book-plan sheet on #/words/books: book id, or null when closed.
  bookPlan: null,
  // Fetched article preview on #/articles: { provider, source, title, lang, url, text }
  articlePreview: null,
  // Test-first review session: { items, i, retry, done, total, correct, wrong }
  // item: { id, word, lang, meaning, example, kind, choices, picked, correct, graded }
  reviewSession: null,
  // Review chooser: scope "all" | "wrong" | "unmastered" | "today" | "book"
  // (bookId picks one wordbook), count 10 | 20 | 30 | "all".
  reviewChoice: { scope: "all", bookId: "", count: 20 },
  // 生成文章:zh 是整篇中文翻译,grammar 是韩语才有的本文语法点
  // [{pattern, note}];zhState/grammarState 是 idle | working | done | failed。
  story: { text: "", words: [], lang: "", type: "日常故事", level: "", status: "", zh: "", zhState: "idle", grammar: [], grammarState: "idle" },
  // 今日热点:news 是 /api/news 的整份结果 {date, source, articles},
  // newsDetail 按文章 id 存运行时的翻译/语法/背词进度
  // ({zh, zhState, grammar, grammarState, learn})。newsLoading 是
  // 正在取的 promise,一个会话只取一次。
  news: null,
  newsLoading: null,
  newsDetail: {},
  // Cloud login + sync (js/cloud.js): status is "logged-out" | "syncing" |
  // "synced" | "failed" | "offline". lastSyncAt is ms since epoch, 0 = never.
  cloud: { status: "logged-out", email: "", lastSyncAt: 0, message: "" },
  // 我的页“怎么称呼你”正在打的字:整页重画会重建输入框,草稿先记在这里,
  // 点保存才写进 state.user.nickname;离开我的页就清掉。
  nickDraft: null,
  // Grammar library filters: { cat ("全部" or one of the 10 categories),
  // level ("all" | "1-2" | "3-4" | "5-6"), sort ("cat" | "level" | "freq"),
  // q (search text), open (id of the expanded entry, "" = none) }
  grammar: { cat: "全部", level: "all", sort: "cat", q: "", open: "" },
  // 听力页的临时状态(不进云端):当前段、预习卡片下标、盲听揭示、
  // 句子详情、录音、复述对话。
  listenPiece: "",
  listenSeg: 0,
  segBase: 0,
  segTotal: 0,
  scrollToLine: -1,
  scrollToPlayer: false,
  previewKey: "",
  previewIdx: 0,
  blindReveal: -1,
  hideZh: false,
  // 字幕“单击显示”时被点开过的句子("pieceId:index"),再打开还露着。
  revealed: new Set(),
  sentenceSheet: null,
  recordings: {},
  recording: null,
  retell: { messages: [], busy: false, listening: false, transcribing: false, recording: null, recordTimer: null, menuOpen: false, piece: "" },
};
