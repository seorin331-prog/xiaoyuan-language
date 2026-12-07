import { catalog, pieceById, sceneById } from "../content/index.js";
import { loadedWordbooks, resetWordbookLoad, wordbookById } from "../content/wordbooks/index.js";
import { resetGrammarLoad } from "../content/grammar/index.js";
import { grammarListHtml } from "./views.js";
import { aiPracticePrompt, askAI, askMessages, fetchArticleText, fetchEnglishDictionary, fetchYouTubeTranscript, linkStatus, parseYouTubeId, summarizeTranscriptLanguages, transcribeFile, transcribeSpeech, translateLines } from "./api.js";
import { isPlaying, loopSpeak, playbackPaused, playbackPosition, playbackText, setRate, setTimeupdateHandler, speak, speakSequence, stopAudio, togglePause } from "./audio.js";
import { popSticker } from "./delight.js";
import { epubText } from "./epub.js";
import { idbGet, idbPut } from "./idb.js";
import { streakFrom, weekCount } from "./progress.js";
import { ui } from "./session.js";
import { closeSheet, fillExplain, fillGrammarExplain, openListenMore, openListenSentence, openPhrase, openSheet, openSubtitleSettings, openWord, playAudioUrl, playSay, saveFromSheet } from "./sheets.js";
import { denialText, ensureMic, recognizeSpeech, renderScore, runShadow, shadowIntro } from "./shadow.js";
import { addPractice, addShadow, addWord, checkIn, diaryProgress, exportData, findStoredWord, gradeWord, hasWord, importData, lessonProgress, markStep, removeDevice, removeWord, save, scheduleBare, setPrimary, state } from "./store.js";
import { reconcile, signInAccount, signOutAccount, signUpAccount, validateEmail, validatePassword } from "./cloud.js";
import { buildChoices, ensurePlan, filterWordList, meaningPool, nextLearnRound, pickReviewPool, planDay, reviewQuizKind } from "./study-plan.js";
import { ensureSentenceDetail, getSegments, lineKey, nextPracticeStep, resegmentListen, retellPrompt, retryTranslations, segStepsOf, sentenceAskPrompt, startRecording } from "./listen-flow.js";
import { buildVocabPdf } from "./pdf.js";
import { storyPrompt, storyTranslatePrompt, storyGrammarPrompt, parseStoryGrammar } from "./story.js";
import { getNewsArticle, newsDetail, newsGrammarPrompt, newsIntroPrompt, newsLearn, newsLineZhPrompt, newsPiece, parseNewsGrammar, parseNewsLineZh, attachNewsGrammarArticleEx } from "./news.js";
import { highlightStory } from "./util.js";
import { dayKey, download, esc, fmtTime, parseTranscript, toSrt, toTxt, toast, uid, wordIndexAt } from "./util.js";

let render = () => {};
let shadowMode = "lag";

// 合成语音播的时候,timeupdate 到一次就推一次卡拉 OK 高亮。
setTimeupdateHandler(() => updateKaraoke());

// 字幕“单击显示”时,点一句就把那句的原文/翻译露出来(点的时候还会读那句),
// 再打开还露着。不显示模式下点也不露,看设置。
function revealLine(el) {
  const piece = currentPiece();
  const index = Number(el.dataset.i ?? el.dataset.line);
  if (!piece || Number.isNaN(index)) return;
  ui.revealed ||= new Set();
  ui.revealed.add(`${piece.id}:${index}`);
  const row = el.closest(".transcript-line, .line");
  if (!row) return;
  if ((state.settings.captions || "show") === "tap") row.querySelectorAll(".line-text.hidden, .src.hidden").forEach((node) => node.classList.remove("hidden"));
  if ((state.settings.captionsZh || "show") === "tap") row.querySelectorAll(".line-zh.hidden, .zh.hidden").forEach((node) => node.classList.remove("hidden"));
}

// Import page drag-and-drop: dropping audio/video onto the dropzone fills the
// hidden file input, so the existing 保存到资料库 flow picks it up unchanged.
if (typeof document !== "undefined") {
  document.addEventListener("dragover", (event) => {
    const zone = event.target?.closest?.("#import-dropzone");
    if (zone) { event.preventDefault(); zone.classList.add("over"); }
  });
  document.addEventListener("dragleave", (event) => {
    const zone = event.target?.closest?.("#import-dropzone");
    if (zone) zone.classList.remove("over");
  });
  document.addEventListener("drop", (event) => {
    const zone = event.target?.closest?.("#import-dropzone");
    if (!zone) return;
    event.preventDefault();
    zone.classList.remove("over");
    const input = document.getElementById("media-file");
    const files = event.dataTransfer?.files;
    if (input && files?.length) {
      input.files = files;
      const hint = document.getElementById("dropzone-hint");
      if (hint) hint.textContent = `已选：${files[0].name}（共 ${files.length} 个文件，只用第一个）`;
    }
  });
}

export function setRenderer(fn) {
  render = fn;
}

export async function dispatch(act, el, event) {
  try {
    await run(act, el, event);
  } catch (error) {
    toast(error.message || "没有完成。");
    const slot = document.getElementById("chat-status") || document.getElementById("import-status");
    if (slot) slot.textContent = error.message || "出错了。";
  }
}

async function run(act, el) {
  if (act === "close-sheet") {
    // 在我的收藏页关掉底页:如果刚才在底页里取消了收藏,这一页要重画,
    // 不然那句还留在列表里。
    const onFav = typeof location !== "undefined" && (location.hash || "").startsWith("#/favorites");
    closeSheet();
    if (onFav) return render();
    return;
  }
  if (act === "word") {
    // A tap on a word is also a tap on its sentence: play the sentence
    // so tapping anywhere on a line reads it aloud, and still open the word card.
    const sentence = el.dataset.sentence || "";
    const wordLang = el.dataset.lang || state.activeLang;
    if (el.dataset.book) {
      // Wordbook tap: read the word itself (not the example sentence) and
      // ask 小源 to explain it with AI.
      speak(el.dataset.word, wordLang, ui.rate);
      return openWord(el.dataset.word, wordLang, sentence, el.dataset.zh || "", { ai: true });
    }
    if (sentence) speak(sentence, wordLang, ui.rate);
    return openWord(el.dataset.word, wordLang, sentence, el.dataset.zh || "");
  }
  if (act === "say" || act === "preview-voice") return playSay(act === "preview-voice" ? previewButton(el) : el);
  if (act === "play-audio") return playAudioUrl(el.dataset.url, el.dataset.text || "", el.dataset.lang || state.activeLang);
  if (act === "save-word") return saveFromSheet(el);
  if (act === "ai-explain") return fillExplain(el.dataset.text, el.dataset.zh, el.dataset.lang);
  if (act === "explain") return explainCurrent(el);
  if (act === "stop") { const status = document.getElementById("player-status"); if (status) status.textContent = "已停止"; return stopAudio(); }
  if (act === "pause") {
    const held = togglePause();
    el.textContent = held ? "继续" : "暂停";
    const status = document.getElementById("player-status");
    if (status) status.textContent = held ? "已暂停" : "继续播放";
    return;
  }
  if (act === "checkin") { checkIn("home"); toast("今天已打卡"); return render(); }
  if (act === "hangul-tab") { ui.hangulTab = el.dataset.tab; return render(); }
  if (act === "map-page") return moveMap(el);
  if (act === "diary-next") return diaryNext(el);
  if (act === "reveal-diary") { diaryProgress(Number(el.dataset.day)).revealed = true; save(); return render(); }
  if (act === "save-known") return saveKnown(el);
  if (act === "miss-word") return missWord(el);
  if (act === "grammar-cat") { ui.grammar.cat = el.dataset.cat || "全部"; ui.grammar.open = ""; return render(); }
  if (act === "grammar-level") { ui.grammar.level = el.dataset.level || "all"; ui.grammar.open = ""; return render(); }
  if (act === "grammar-sort") { ui.grammar.sort = el.dataset.sort || "cat"; return render(); }
  if (act === "grammar-open") { ui.grammar.open = ui.grammar.open === el.dataset.id ? "" : el.dataset.id; return render(); }
  if (act === "grammar-ai") return fillGrammarExplain(el.dataset.id, el);
  if (act === "grammar-clear") { ui.grammar = { cat: "全部", level: "all", sort: "cat", q: "", open: "" }; return render(); }
  if (act === "grammar-retry") { [1, 2, 3, 4, 5, 6].forEach((level) => resetGrammarLoad(level)); return render(); }
  if (act === "finish-day") return finishDay(Number(el.dataset.day));
  if (act === "shadow-start") return startShadow(el);
  if (act === "shadow-mode") { shadowMode = el.dataset.mode; toast(modeLabel(shadowMode)); return; }
  if (act === "shadow-submit") return submitShadow(el);
  if (act === "flip") { ui.flipped = true; return render(); }
  if (act === "grade") return grade(el);
  if (act === "open-book-plan") {
    if (!wordbookById(el.dataset.id || "")) return;
    ui.bookPlan = el.dataset.id;
    return render();
  }
  if (act === "close-book-plan") { ui.bookPlan = null; return render(); }
  if (act === "plan-daily") {
    const plan = ensurePlan(state, el.dataset.id, wordbookById(el.dataset.id)?.lang || state.activeLang);
    plan.daily = Number(el.dataset.daily) || 20;
    save();
    return render();
  }
  if (act === "learn-flip") { if (ui.learn) ui.learn.flipped = !ui.learn.flipped; return render(); }
  if (act === "learn-move") {
    const session = ui.learn;
    if (session) {
      session.i = Math.max(0, Math.min(session.items.length - 1, session.i + Number(el.dataset.dir || 1)));
      session.flipped = false;
    }
    return render();
  }
  if (act === "learn-grade") return gradeLearn(Number(el.dataset.grade));
  if (act === "say-word") return sayWord(el);
  if (act === "review-pick") return pickReview(el.dataset.choice);
  if (act === "review-grade") return gradeReview(Number(el.dataset.grade));
  if (act === "review-scope") { ui.reviewChoice.scope = el.dataset.scope || "all"; ui.reviewChoice.bookId = ""; return render(); }
  if (act === "review-book") { ui.reviewChoice.scope = "book"; ui.reviewChoice.bookId = el.dataset.id || ""; return render(); }
  if (act === "review-count") { ui.reviewChoice.count = el.dataset.count === "all" ? "all" : Number(el.dataset.count) || 20; return render(); }
  if (act === "review-start") return startReview();
  if (act === "review-again") { ui.reviewSession = null; return render(); }
  if (act === "print-vocab") return printVocab();
  if (act === "send-chat") return sendChat(el.dataset.scene, document.getElementById("chat-input")?.value || "");
  if (act === "mic") return micChat(el.dataset.scene);
  if (act === "end-chat") return endChat(el.dataset.scene);
  if (act === "exam") return answerExam(el);
  if (act === "practice") return answerPractice(el);
  if (act === "practice-type") return answerTyped(el.dataset.word);
  if (act === "play-all") return playAll();
  if (act === "play-line") { revealLine(el); return playIndex(Number(el.dataset.i)); }
  if (act === "missed") return replaySlow(el);
  if (act === "remove-word") {
    removeWord(el.dataset.lang || state.activeLang, el.dataset.word);
    toast(`已从生词本移除「${el.dataset.word}」`);
    closeSheet();
    return render();
  }
  if (act === "loop") { ui.loop = !ui.loop; return render(); }
  if (act === "edit-toggle") {
    // 听力走专门的编辑页;日记(材料 id 是 day-N)还用旧的内联编辑。
    const piece = currentPiece();
    if (piece?.id?.startsWith("day-")) { ui.editing = !ui.editing; return render(); }
    if (!piece) return;
    ui.editing = false;
    location.hash = `#/listen/${piece.id}/edit`;
    return;
  }
  if (act === "edit-add") return addLine(Number(el.dataset.i));
  if (act === "edit-move") return moveLine(Number(el.dataset.i), Number(el.dataset.dir));
  if (act === "edit-reset") return resetEdits();
  if (act === "edit-save") return saveEdits();
  if (act === "player-more") { ui.playerMore = !ui.playerMore; return render(); }
  if (act === "merge") return mergeLine(Number(el.dataset.i));
  if (act === "split") return splitLine(Number(el.dataset.i));
  if (act === "resegment") return resegment();
  if (act === "export-srt") { closeSheet(); return exportLines("srt"); }
  if (act === "export-txt") { closeSheet(); return exportLines("txt"); }
  if (act === "practice-done") return practiceDone(el);
  if (act === "play-seg") return playSegment();
  if (act === "copy-line") return copyLine(el);
  if (act === "edit-line") return editLine(el);
  if (act === "fav-line") return toggleFavLine(el);
  if (act === "resegment-listen") { closeSheet(); return resegmentListenAction(el); }
  if (act === "listen-download") return downloadPiece();
  if (act === "listen-more") { const piece = currentPiece(); if (piece) return openListenMore(piece); }
  if (act === "copy-all") { closeSheet(); return copyAll(); }
  if (act === "listen-progress") return openProgressSheet(el);
  if (act === "listen-jump-seg") return jumpSegment(el);
  if (act === "listen-play") {
    // 转录页播放条的主按钮:正在播就暂停,没播就播当前句,点下去马上变 ⏸。
    if (isPlaying()) { stopAudio(); el.textContent = "▶"; return; }
    el.textContent = "⏸";
    try { await playIndex(ui.index ?? 0); } finally { if (!isPlaying()) el.textContent = "▶"; }
  }
  if (act === "blind-play") {
    // 盲听的主按钮:正在播就停,没播就从当前句开始播这一段(播完一段才停)。
    if (isPlaying()) { stopAudio(); el.textContent = "▶"; return; }
    el.textContent = "⏸";
    try { await playSegment(ui.index ?? 0); } finally { if (!isPlaying()) el.textContent = "▶"; }
  }
  if (act === "retry-translations") return retryTranslationsAction(el);
  if (act === "listen-prev") return playIndex(clampListenIndex((ui.index ?? 0) - 1));
  if (act === "listen-next-line") return playIndex(clampListenIndex((ui.index ?? 0) + 1));
  if (act === "listen-rate") return cycleRate(el);
  if (act === "listen-sub") { ui.hideZh = !ui.hideZh; return render(); }
  if (act === "subtitle-settings") return openSubtitleSettings();
  if (act === "sub-set") {
    const key = el.dataset.key;
    const val = el.dataset.val;
    if (key === "captions" || key === "captionsZh") state.settings[key] = val;
    if (key === "explainLang") state.settings.explainLang = val;
    save();
    render();
    openSubtitleSettings();
    return;
  }
  if (act === "listen-loop") { ui.loop = !ui.loop; return render(); }
  if (act === "listen-back") return scrollToCurrentLine();
  if (act === "goto-segment") return gotoSegment(el);
  if (act === "listen-seg-btn") return openProgressSheet(el);
  if (act === "listen-missed") return markMissed(el);
  if (act === "preview-prev") { ui.previewIdx = Math.max(0, ui.previewIdx - 1); return render(); }
  if (act === "preview-next") { ui.previewIdx = ui.previewIdx + 1; return render(); }
  if (act === "sentence-detail") {
    revealLine(el);
    return openSentenceDetail(el);
  }
  if (act === "fav-open") return openFavorite(el);
  if (act === "phrase") return openPhrase({ phrase: el.dataset.phrase || "", meaning: el.dataset.meaning || "", note: el.dataset.note || "", lang: el.dataset.lang || "en", sentence: el.dataset.sentence || "", zh: el.dataset.zh || "" });
  if (act === "sentence-ask") return askSentenceQuestion(el);
  if (act === "sentence-ask-custom") return askSentenceCustom(el);
  if (act === "sentence-ask-focus") {
    const input = document.getElementById("sentence-ask-input");
    input?.scrollIntoView({ behavior: "smooth", block: "center" });
    input?.focus();
    return;
  }
  if (act === "sentence-chunk") {
    const sheet = ui.sentenceSheet;
    if (!sheet) return;
    sheet.chunk = Number(el.dataset.i);
    const piece = currentPiece();
    if (piece) openListenSentence(piece, sheet.lineIdx);
    return;
  }
  if (act === "shadow-pick") { ui.shadowLine = Number(el.dataset.i); return render(); }
  if (act === "retell-talk") return retellTalk(el);
  if (act === "record-toggle") return toggleRecording(el);
  if (act === "record-play") return playRecording(el);
  if (act === "save-import") return saveImport();
  if (act === "fetch-article") return fetchArticle();
  if (act === "article-listen") return createArticleImport(true);
  if (act === "article-save") return createArticleImport(false);
  if (act === "transcribe") return transcribe();
  if (act === "generate") return generatePractice();
  if (act === "toggle-view") { state.settings.view = state.settings.view === "grid" ? "list" : "grid"; save(); return render(); }
  if (act === "queue") return queue(el.dataset.id);
  if (act === "passive-play") return playPassive();
  if (act === "save-nick") {
    // 输入框是打一半的草稿,刚被整页重画重建过也有 ui.nickDraft 兜底:
    // 每次按键都记了草稿,优先读它,再读输入框。nicknameAt 记下这次改名
    // 的时间,云端拉取时按新旧决定哪边的名字赢。
    const typed = (ui.nickDraft ?? document.getElementById("nick")?.value ?? "").trim();
    state.user.nickname = typed || "小源的同学";
    state.user.nicknameAt = Date.now();
    state.user.localSession = true;
    ui.nickDraft = null;
    save();
    toast("已保存在这台设备");
    return render();
  }
  if (act === "primary") { setPrimary(el.dataset.id); return render(); }
  if (act === "remove-device") { if (!removeDevice(el.dataset.id)) toast("当前这台设备不能移除"); return render(); }
  if (act === "favorite-voice") { state.settings.voices[el.dataset.lang] = { id: el.dataset.id, favorite: true }; save(); toast("已收藏这个音色"); return render(); }
  if (act === "export-progress") return download("xiaoyuan-progress.json", exportData(), "application/json");
  if (act === "cloud-signup" || act === "cloud-signin") {
    const email = document.getElementById("cloud-email")?.value.trim() || "";
    const password = document.getElementById("cloud-password")?.value || "";
    if (!validateEmail(email)) { ui.cloud.message = "邮箱格式不对，请检查一下。"; return render(); }
    if (!validatePassword(password)) { ui.cloud.message = "密码至少要 6 位。"; return render(); }
    ui.cloud.message = "";
    const result = act === "cloud-signup" ? await signUpAccount(email, password) : await signInAccount(email, password);
    if (!result.ok) { ui.cloud.message = result.message || "登录失败，请再试一次。"; toast(ui.cloud.message); return render(); }
    const sync = await reconcile();
    if (!sync.ok) toast("已登录，但这次没能同步，学习记录还保存在这台设备。");
    else if (sync.action === "merge") toast(act === "cloud-signup" ? "注册成功，已登录，本地记录已并进账号。" : "登录成功，本地记录已并进账号。");
    else toast(act === "cloud-signup" ? "注册成功，已登录，记录已同步。" : "登录成功，记录已同步。");
    return render();
  }
  if (act === "cloud-signout") {
    await signOutAccount();
    ui.nickDraft = null;
    toast("已退出登录，账号的记录保存在云端，这台设备上已清空。");
    return render();
  }
  if (act === "cloud-sync") {
    const sync = await reconcile();
    toast(sync.ok ? (sync.action === "merge" ? "本地和云端记录已合并同步。" : "已同步到最新。") : "这次没能同步，学习记录还保存在这台设备。");
    return render();
  }
  if (act === "word-filter") {
    ui.wordFilter = el.dataset.filter || "all";
    document.querySelectorAll("[data-act='word-filter']").forEach((chip) => chip.classList.toggle("on", chip.dataset.filter === ui.wordFilter));
    applyWordFilters();
    return;
  }
  if (act === "filter-words") return filterWords(el.value);
  if (act === "wordbook-retry") { resetWordbookLoad(el.dataset.id); return render(); }
  if (act === "generate-story") return generateStory();
  if (act === "read-story") return readStory();
  if (act === "story-retry-zh") return fillStoryZh(ui.story);
  if (act === "story-retry-grammar") return fillStoryGrammar(ui.story);
  if (act === "news-read") return newsRead();
  if (act === "news-retry-zh") { const art = currentNewsArticle(); if (art) newsDetail(art).zhState = "idle"; return fillNewsZh(art); }
  if (act === "news-retry-grammar") { const art = currentNewsArticle(); if (art) newsDetail(art).grammarState = "idle"; return fillNewsGrammar(art); }
  if (act === "news-line-zh") {
    const art = currentNewsArticle();
    if (!art) return render();
    const detail = newsDetail(art);
    const i = Number(el.dataset.i);
    detail.lineZhOpen[i] = !detail.lineZhOpen[i];
    if (detail.lineZhOpen[i] && detail.lineZhState === "idle") return fillNewsLineZh(art);
    return render();
  }
  if (act === "news-retry-line-zh") { const art = currentNewsArticle(); if (art) newsDetail(art).lineZhState = "idle"; return fillNewsLineZh(art); }
  if (act === "news-grammar-open") {
    const art = currentNewsArticle();
    if (!art) return render();
    const detail = newsDetail(art);
    const i = Number(el.dataset.i);
    detail.grammarOpen = detail.grammarOpen === i ? -1 : i;
    return render();
  }
  if (act === "news-flip") { const s = currentNewsLearn(); if (s) s.flipped = !s.flipped; return render(); }
  if (act === "news-move") {
    const s = currentNewsLearn();
    if (s) {
      s.i = Math.max(0, Math.min(s.items.length - 1, s.i + Number(el.dataset.dir || 1)));
      s.flipped = false;
    }
    return render();
  }
  if (act === "news-grade") return gradeNewsLearn(Number(el.dataset.grade));
  if (act === "news-learn-again") {
    const s = currentNewsLearn();
    if (s) { s.items = (currentNewsArticle()?.words || []).map((w) => ({ ...w })); s.i = 0; s.flipped = false; s.grades = {}; s.done = false; s.round = 1; }
    return render();
  }
  if (act === "flip-vocab") { ui.flipped = !ui.flipped; return render(); }
  if (act === "vocab-move") {
    ui.vocabIndex = Math.max(0, ui.vocabIndex + Number(el.dataset.dir || 1));
    ui.flipped = false;
    return render();
  }
  if (act === "save-hard") {
    for (const word of ui.shadow.hard) addWord({ word, lang: el.dataset.lang || state.activeLang, sourceLesson: "跟读", meaning: findWord(word)?.zh || "" });
    if (el.dataset.day) {
      const prog = diaryProgress(Number(el.dataset.day));
      prog.missed = Array.from(new Set([...(prog.missed || []), ...ui.shadow.hard]));
    }
    save();
    toast("读错和漏掉的词已收入生词本");
  }
}

async function generateStory() {
  const lang = document.getElementById("storyLang")?.value || state.activeLang;
  const type = document.getElementById("storyType")?.value || "日常故事";
  const level = document.getElementById("storyLevel")?.value || (lang === "ko" ? "TOPIK 1" : "A1 入门");
  const words = (document.getElementById("storyWords")?.value || "").split(/[,，、\s]+/).map((word) => word.trim()).filter(Boolean);
  if (!words.length) return toast("先输入或从生词本带入想练习的词汇");
  ui.story = { text: "", words, lang, type, level, status: "正在按所选等级生成原创文章…", zh: "", zhState: "idle", grammar: [], grammarState: "idle" };
  render();
  try {
    ui.story.text = await askAI(storyPrompt(lang, type, level, words), 1100);
    const { matched } = highlightStory(ui.story.text, words);
    const missing = words.filter((word) => !matched.includes(word));
    ui.story.status = missing.length
      ? `生成完成 · 已按 ${level} 控制难度，${matched.length} 个目标词已高亮，${missing.join("、")} 没出现。`
      : `生成完成 · 已按 ${level} 控制难度，${words.length} 个目标词已高亮。`;
    // 翻译和语法在后台补:文章先出来,补好了再重画,不要等它们。
    fillStoryZh(ui.story);
    if (lang === "ko") fillStoryGrammar(ui.story);
  } catch (error) {
    ui.story.status = `生成失败：${error.message}`;
  }
  render();
}

// 整篇中文翻译(单独一块,放在文章下面):先占位,翻好了写进 ui.story 再重画。
// story 是生成时的那个对象;用户又生成一篇就换对象了,旧的补完也不写。
async function fillStoryZh(story) {
  if (!story?.text || ui.story !== story) return;
  story.zhState = "working";
  render();
  try {
    const answer = await askAI(storyTranslatePrompt(story.lang, story.text), 900);
    if (ui.story !== story) return;
    story.zh = String(answer || "").trim();
    story.zhState = story.zh ? "done" : "failed";
  } catch {
    if (ui.story !== story) return;
    story.zhState = "failed";
  }
  render();
}

// 本文语法(只韩语):列出文中实际用到的语法点,每点 1–2 句讲解。
async function fillStoryGrammar(story) {
  if (!story?.text || story.lang !== "ko" || ui.story !== story) return;
  story.grammarState = "working";
  render();
  try {
    const answer = await askAI(storyGrammarPrompt(story.text), 700);
    if (ui.story !== story) return;
    story.grammar = parseStoryGrammar(answer);
    story.grammarState = story.grammar.length ? "done" : "failed";
  } catch {
    if (ui.story !== story) return;
    story.grammarState = "failed";
  }
  render();
}

// --- 今日热点 ---------------------------------------------------------------
// 文章页现在打开的文章(从 #/news/:id 读),和它的背词会话。不是新闻页
// 就返回 null,动作直接没效果,不报错。
function currentNewsArticle() {
  const parts = (location.hash || "").replace(/^#/, "").split("?")[0].split("/").filter(Boolean);
  if (parts[0] !== "news" || !parts[1]) return null;
  return getNewsArticle(parts[1]);
}

function currentNewsLearn() {
  const art = currentNewsArticle();
  if (!art) return null;
  return newsLearn(art);
}

// 朗读全文:从第一句开始连着读到最后,和转录页的连读一个做法。
async function newsRead() {
  const art = currentNewsArticle();
  if (!art?.lines?.length) return;
  ui.index = 0;
  highlight(0);
  await speakSequence(art.lines.map((line) => line.text), "ko", ui.rate, highlight);
}

// 背词打分:和我的单词的 gradeLearn 一个模型(认识进生词本,眼熟;
// 模糊/不认识再来一轮),只是不走背词计划、不打卡。打完一轮还有
// 不熟的词就再来一轮,全部认识就收尾。
function gradeNewsLearn(grade) {
  const art = currentNewsArticle();
  const session = art ? newsLearn(art) : null;
  if (!session) return render();
  const item = session.items[session.i];
  if (!item) return render();
  session.grades[item.word] = grade;
  recordLearnWord(item, "ko", item.bookId || "topik-3", grade);
  const next = session.items.findIndex((entry) => session.grades[entry.word] === undefined);
  if (next >= 0) {
    session.i = next;
    session.flipped = false;
    return render();
  }
  const remaining = nextLearnRound(session.items, session.grades);
  if (remaining.length) {
    session.items = remaining;
    session.i = 0;
    session.flipped = false;
    session.round += 1;
    toast(`还有 ${remaining.length} 个词不熟，再来一轮`);
    return render();
  }
  session.done = true;
  toast("这篇文章的词都认识了 ✓");
  render();
}

// 翻译和语法在后台补:文章先出来,补好了再重画,不要等它们。
// 备用文章自带翻译和语法,state 是 done,这里直接跳过。补的时候
// 认对象:用户已经跳去另一篇文章,旧的补好也不写进来。
async function fillNewsZh(article) {
  if (!article?.lines?.length) return;
  const detail = newsDetail(article);
  if (detail.zhState !== "idle") return;
  detail.zhState = "working";
  render();
  try {
    const text = [article.title, ...article.lines.map((line) => line.text)].join("\n");
    const answer = await askAI(storyTranslatePrompt("ko", text), 1200);
    if (ui.newsDetail[article.id] !== detail) return;
    detail.zh = String(answer || "").trim();
    detail.zhState = detail.zh ? "done" : "failed";
  } catch {
    if (ui.newsDetail[article.id] !== detail) return;
    detail.zhState = "failed";
  }
  render();
}

async function fillNewsGrammar(article) {
  if (!article?.lines?.length) return;
  const detail = newsDetail(article);
  if (detail.grammarState !== "idle") return;
  detail.grammarState = "working";
  detail.grammarOpen = -1;
  render();
  try {
    const text = [article.title, ...article.lines.map((line) => line.text)].join("\n");
    const answer = await askAI(newsGrammarPrompt(text), 1100);
    if (ui.newsDetail[article.id] !== detail) return;
    detail.grammar = parseNewsGrammar(answer);
    // 文中原句贴到每个点上(高亮用):从正文里找,找不到就不标高亮。
    attachNewsGrammarArticleEx(detail.grammar, article);
    detail.grammarState = detail.grammar.length ? "done" : "failed";
  } catch {
    if (ui.newsDetail[article.id] !== detail) return;
    detail.grammarState = "failed";
  }
  render();
}

// 每句翻译在后台补:一句韩语只翻一句中文,行数必须和原文句数完全
// 一致才收(见 parseNewsLineZh),对不上就 failed,绝不把别句的
// 翻译贴到这句下面。用户点开哪句就显示哪句,不点开不打扰。
async function fillNewsLineZh(article) {
  if (!article?.lines?.length) return;
  const detail = newsDetail(article);
  if (detail.lineZhState !== "idle") return;
  detail.lineZhState = "working";
  render();
  try {
    const lines = article.lines.map((line) => line.text);
    const answer = await askAI(newsLineZhPrompt(lines), 1200);
    if (ui.newsDetail[article.id] !== detail) return;
    const parsed = parseNewsLineZh(answer, lines.length);
    detail.lineZh = parsed || [];
    detail.lineZhState = parsed ? "done" : "failed";
  } catch {
    if (ui.newsDetail[article.id] !== detail) return;
    detail.lineZhState = "failed";
  }
  render();
}

// 导读在后台补:正文最前面那句可爱的小介绍。备用文章自带,这里
// 直接跳过。失败就留空,不挡正文。
async function fillNewsIntro(article) {
  if (!article?.lines?.length) return;
  const detail = newsDetail(article);
  if (detail.introState !== "idle") return;
  detail.introState = "working";
  render();
  try {
    const answer = await askAI(newsIntroPrompt(article), 200);
    if (ui.newsDetail[article.id] !== detail) return;
    detail.intro = String(answer || "").trim().split(/\n+/)[0] || "";
    detail.introState = detail.intro ? "done" : "failed";
  } catch {
    if (ui.newsDetail[article.id] !== detail) return;
    detail.introState = "failed";
  }
  render();
}

// 文章页打开后(main.js 的 hydrate 里调):缺翻译或语法就后台补,
// 补好返回 true(调用方重画)。备用文章自带,直接返回 false。
export async function ensureNewsExtras(articleId) {
  const article = getNewsArticle(articleId);
  if (!article) return false;
  const detail = newsDetail(article);
  const needZh = detail.zhState === "idle";
  const needGrammar = detail.grammarState === "idle";
  const needLineZh = detail.lineZhState === "idle";
  const needIntro = detail.introState === "idle";
  if (!needZh && !needGrammar && !needLineZh && !needIntro) return false;
  await Promise.all([
    needZh ? fillNewsZh(article) : Promise.resolve(),
    needGrammar ? fillNewsGrammar(article) : Promise.resolve(),
    needLineZh ? fillNewsLineZh(article) : Promise.resolve(),
    needIntro ? fillNewsIntro(article) : Promise.resolve(),
  ]);
  return true;
}

function readStory() {
  if (!ui.story.text) return toast("先生成文章");
  return speak(ui.story.text, ui.story.lang || state.activeLang, 0.9);
}

export function onChange(el) {
  if (el?.dataset?.act === "file-picked") {
    const slot = el.dataset.name ? document.getElementById(el.dataset.name) : null;
    if (slot) slot.textContent = el.files?.[0] ? `已选：${el.files[0].name} ✦` : "还没有选文件 ✦";
    return;
  }
  if (el?.dataset?.act === "story-lang") {
    ui.story.lang = el.value;
    ui.story.level = "";
    ui.story.type = document.getElementById("storyType")?.value || ui.story.type;
    ui.story.words = (document.getElementById("storyWords")?.value || "").split(/[,，、\s]+/).map((word) => word.trim()).filter(Boolean);
    render();
    return;
  }
  if (el.dataset.planDate) {
    const plan = ensurePlan(state, el.dataset.planDate, wordbookById(el.dataset.planDate)?.lang || state.activeLang);
    plan.targetDate = el.value || "";
    save();
    render();
    return;
  }
  if (el.id === "player-progress") return seekTo(Number(el.value));
  if (el.dataset.act === "listen-seek") return listenSeek(el);
  if (el.dataset.act === "rate") { ui.rate = Number(el.value); setRate(ui.rate); return; }
  if (el.dataset.act === "ui-lang") { state.settings.uiLang = el.value; save(); render(); return; }
  if (el.dataset.act === "voice") { state.settings.voices[el.dataset.lang] = { ...(state.settings.voices[el.dataset.lang] || {}), id: el.value }; save(); return; }
  if (el.dataset.act === "sleep") { state.playlists[0].sleepMin = Number(el.value); save(); return; }
  if (el.dataset.act === "edit-src" || el.dataset.act === "edit-zh") return editField(el);
  if (el.dataset.act === "listen-note") {
    const key = lineKey(el.dataset.id, Number(el.dataset.line));
    if (el.value.trim()) state.listenNotes[key] = el.value;
    else delete state.listenNotes[key];
    save();
    return;
  }
  if (el.id === "word-search") return filterWords(el.value);
  if (el.id === "progress-file" && el.files?.[0]) return el.files[0].text().then((text) => { importData(text); toast("进度已导入"); render(); }).catch((error) => toast(error.message));
}

function previewButton(el) {
  const button = document.createElement("button");
  button.dataset.text = el.dataset.lang === "ko" ? "안녕하세요. 천천히 들을게요." : "Hello. This is a short preview.";
  button.dataset.lang = el.dataset.lang === "zh" ? "zh" : el.dataset.lang;
  state.settings.voices[el.dataset.lang] = { ...(state.settings.voices[el.dataset.lang] || {}), id: el.dataset.id };
  return button;
}

function moveMap(el) {
  const viewport = document.getElementById("map-viewport");
  if (!viewport || el.disabled) return;
  viewport.scrollBy({ left: Number(el.dataset.dir) * viewport.clientWidth, behavior: "smooth" });
}

function diaryNext(el) {
  const day = Number(el.dataset.day);
  const step = Number(el.dataset.step);
  const prog = diaryProgress(day);
  if (step === 2 && !prog.revealed) return toast("先盲听，再打开文稿。");
  const alreadyDone = (prog.steps || []).includes(step);
  markStep(prog.steps, step);
  if (!alreadyDone) checkIn(`diary-${day}`);
  save();
  ui.mood = "cheer";
  ui.cheer = { mood: "cheer", text: `第 ${step + 1} 步完成了。小源在给你加油。` };
  popSticker("完成一步");
  if (step < 5) location.hash = `#/diary/${day}/${step + 1}`;
  else render();
}

function saveKnown(el) {
  const word = findWord(el.dataset.word);
  const lang = el.dataset.lang || "ko";
  addWord({ ...(word || {}), word: el.dataset.word, lang, meaning: el.dataset.meaning || word?.zh || word?.meaning, sourceLesson: "课文" });
  el.dataset.act = "remove-word";
  el.dataset.lang = lang;
  el.textContent = "已收藏 · 移除";
  toast("已收入生词本");
  popSticker("已收藏");
}

function missWord(el) {
  const prog = diaryProgress(Number(el.dataset.day));
  prog.missed = prog.missed || [];
  if (!prog.missed.includes(el.dataset.word)) prog.missed.push(el.dataset.word);
  saveKnown(el);
  save();
  ui.notice = `「${el.dataset.word}」已放入生词本，今天会复习。`;
  toast(ui.notice);
  render();
}

function replaySlow(el) {
  ui.index = Number(el.dataset.i);
  ui.rate = 0.75;
  ui.missedLine = ui.index;
  const select = document.querySelector("#player select[data-act=rate]");
  if (select) select.value = "0.75";
  el.textContent = "慢速重播中";
  const line = el.closest(".line");
  if (line) {
    line.classList.add("on");
    let note = line.querySelector(".miss-note");
    if (!note) {
      note = document.createElement("p");
      note.className = "sub miss-note";
      line.appendChild(note);
    }
    note.textContent = "正在 0.75× 慢速重播这一句";
  }
  toast("正在慢速重播这一句");
  return playIndex(ui.index, { chain: false });
}

function findWord(text) {
  for (const day of catalog.diary) {
    const found = day.words.find((word) => word.word === text);
    if (found) return found;
  }
  for (const lesson of catalog.lessons) {
    const found = (lesson.words || []).find((word) => word.word === text);
    if (found) return found;
  }
  for (const book of loadedWordbooks()) {
    const found = (book.words || []).find((word) => word.word === text);
    if (found) return { ...found, lang: book.lang };
  }
  return null;
}

function finishDay(day) {
  const prog = diaryProgress(day);
  const done = new Set((prog.steps || []).map(Number));
  const missing = [0, 1, 2, 3, 4].filter((step) => !done.has(step));
  if (missing.length) return toast("还有步骤没完成，这一天先不算结束。");
  markStep(prog.steps, 5);
  prog.completedAt = new Date().toISOString();
  for (const word of prog.missed || []) addWord({ word, lang: "ko", sourceLesson: `第 ${day} 天`, meaning: findWord(word)?.zh || "" });
  checkIn(`diary-${day}`);
  save();
  const dates = state.checkins.map((item) => item.date);
  const today = dayKey();
  const streak = streakFrom(dates, today);
  const week = weekCount(dates, today);
  ui.mood = "celebrate";
  ui.cheer = { mood: "celebrate", text: day === 1 ? "第 1 天完成。" : `第 ${day} 天完成。连续学习 ${streak} 天，本周 ${week}/7。` };
  popSticker(day === 1 ? "出发前夜" : "打卡");
  toast(`第 ${day} 天完成。连续学习 ${streak} 天，本周 ${week}/7。`);
  location.hash = "#/diary";
}

async function startShadow(el) {
  const lang = el.dataset.lang || state.activeLang;
  // 跟读卡片读的那句记成当前句,卡拉 OK 才找得到要亮的行。
  if (el.dataset.line != null) ui.index = Number(el.dataset.line);
  if (el.dataset.piece && el.dataset.line != null) countListen(el.dataset.piece, Number(el.dataset.line));
  const box = document.getElementById("shadow-box");
  if (!state.settings.shadowIntroSeen) {
    state.settings.shadowIntroSeen = true;
    save();
    if (box) box.innerHTML = `<p>${shadowIntro()}</p>`;
  }
  const mic = await ensureMic();
  if (!mic.ok) {
    if (box) box.innerHTML = `<div class="shadow-fallback"><p class="warn">${denialText(mic.reason)}</p><textarea id="shadow-fallback" rows="3" placeholder="在这里打下你听到的句子，小源来对照 ✦"></textarea><button type="button" class="primary" data-act="shadow-submit" data-text="${el.dataset.text}" data-lang="${lang}" data-day="${el.dataset.day || ""}" data-piece="${el.dataset.piece || ""}">对照</button></div>`;
    return;
  }
  if (box) box.textContent = "先听，落后半拍再开口。";
  try {
    const result = await runShadow({ text: el.dataset.text, lang, rate: ui.rate, mode: shadowMode });
    if (result.phase !== "said") {
      if (box) box.innerHTML = `<p>${result.phase === "rhythm" ? "先听节奏。准备好后再跟一次。" : "原句听完了。现在再跟一次。"}</p><button type="button" class="shadow-btn" data-act="shadow-start" data-text="${el.dataset.text}" data-lang="${lang}" data-day="${el.dataset.day || ""}" data-piece="${el.dataset.piece || ""}">🎙 再跟一次</button>`;
      return;
    }
    showShadowResult(el, result.text, result.said || "", result.seconds || 0);
  } catch (error) {
    if (box) box.innerHTML = `<div class="shadow-fallback"><p class="warn">${error.message}</p><textarea id="shadow-fallback" rows="3" placeholder="在这里打下你听到的句子，小源来对照 ✦"></textarea><button type="button" class="primary" data-act="shadow-submit" data-text="${el.dataset.text}" data-lang="${lang}" data-day="${el.dataset.day || ""}" data-piece="${el.dataset.piece || ""}">对照</button></div>`;
  }
}

function submitShadow(el) {
  showShadowResult(el, el.dataset.text, document.getElementById("shadow-fallback")?.value || "");
}

function showShadowResult(el, expected, said, seconds = 0) {
  const scored = renderScore(expected, said, seconds);
  ui.shadow.html = scored.html;
  ui.shadow.attempts += 1;
  ui.shadow.hard = scored.hard;
  ui.shadow.text = expected;
  const box = document.getElementById("shadow-box");
  if (box) box.innerHTML = `${scored.html}<div class="bar"><button type="button" class="shadow-btn" data-act="shadow-start" data-text="${expected}" data-lang="${el.dataset.lang}" data-day="${el.dataset.day || ""}" data-piece="${el.dataset.piece || ""}">🎙 再跟一次</button><button type="button" class="shadow-btn soft" data-act="save-hard" data-lang="${el.dataset.lang}" data-piece="${el.dataset.piece || ""}" data-day="${el.dataset.day || ""}">收下读错的词</button></div>${harderHint(el.dataset.lang, scored.score.pronunciation)}`;
  addShadow({ lang: el.dataset.lang, text: expected, said, pronunciation: scored.score.pronunciation, fluency: scored.score.fluency, piece: el.dataset.piece || "" });
  if (el.dataset.day) {
    const prog = diaryProgress(Number(el.dataset.day));
    prog.expressed = true;
    prog.missed = Array.from(new Set([...(prog.missed || []), ...scored.hard]));
    save();
  }
  if (el.dataset.piece) {
    const prog = lessonProgress(el.dataset.piece);
    prog.expressed = true;
    prog.listens = (prog.listens || 0) + 1;
    save();
  }
}

function harderHint(lang, score) {
  if (ui.shadow.attempts < 2 || score >= 55) return "";
  if (lang === "ko") return `<p>还是难的话，先回到 40 音或前一天的短句。可以把语速放慢，或只跟前半句。</p>`;
  return `<p>还是难的话，换一段低一个 CEFR 等级的材料。也可以先放慢、缩短，或听完再跟。</p>`;
}

function modeLabel(mode) {
  return { slow: "已改成慢速", short: "只跟前几个词", repeat: "先听完，再跟", rhythm: "先听节奏", lag: "半拍跟读" }[mode] || mode;
}

function grade(el) {
  gradeWord(el.dataset.id, Number(el.dataset.grade));
  ui.flipped = false;
  ui.review += 1;
  render();
}

// --- flip-card learn session ----------------------------------------------
// A word counts as learned only after it is graded 认识 in a round.
// 不认识 / 模糊 come back in the next round until every word in today's
// batch is 认识. Grading never increases streak past 1 here: 认识 in
// learning means 眼熟； a second consecutive correct answer in review
// is what makes it 掌握.
function recordLearnWord(entry, lang, bookId, grade) {
  const today = dayKey();
  let item = findStoredWord(lang, entry.word);
  if (!item) {
    item = addWord({ word: entry.word, lang, meaning: entry.zh, pos: entry.pos || "", ipa: entry.ipa || entry.rom || "", example: entry.example || "", exampleZh: entry.exampleZh || "", sourceLesson: "词书", bookId, learnedDate: today });
  }
  if (!item) return;
  if (!item.bookId) item.bookId = bookId;
  item.learnedDate = item.learnedDate || today;
  if (grade === 2) { item.streak = Math.max(item.streak || 0, 1); item.unstable = false; }
  if (grade === 1) { item.streak = 0; item.unstable = true; }
  if (grade === 0) { item.streak = 0; item.wrongCount = (item.wrongCount || 0) + 1; item.unstable = true; item.lapses = (item.lapses || 0) + 1; }
  save();
}

function gradeLearn(grade) {
  const session = ui.learn;
  if (!session) return render();
  const item = session.items[session.i];
  if (!item) return render();
  session.grades[item.word] = grade;
  recordLearnWord(item, session.lang, session.bookId, grade);
  const next = session.items.findIndex((entry) => session.grades[entry.word] === undefined);
  if (next >= 0) {
    session.i = next;
    session.flipped = false;
    return render();
  }
  const remaining = nextLearnRound(session.items, session.grades);
  if (remaining.length) {
    session.items = remaining;
    session.i = 0;
    session.flipped = false;
    session.round += 1;
    toast(`还有 ${remaining.length} 个词不熟，再来一轮`);
    return render();
  }
  const plan = ensurePlan(state, session.bookId, session.lang);
  plan.nextIndex = (plan.nextIndex || 0) + session.total;
  const today = dayKey();
  const day = planDay(plan, today);
  day.learned = true;
  day.learnedCount = session.total;
  session.done = true;
  checkIn(`learn-${session.bookId}`);
  save();
  toast("今天的新词都认识了 ✓");
  render();
}

// Play a word's pronunciation: English prefers the dictionary's native
// audio when it has one, otherwise TTS (Korean is always TTS).
async function sayWord(el) {
  const lang = el.dataset.lang || state.activeLang;
  const text = el.dataset.text || "";
  if (!text) return;
  if (lang === "en") {
    try {
      const dict = await fetchEnglishDictionary(text);
      if (dict?.audio) return playAudioUrl(dict.audio, text, lang);
    } catch { /* fall through to TTS */ }
  }
  return speak(text, lang, ui.rate);
}

// --- test-first review session --------------------------------------------
// The chooser picks the pool (scope + count, user-chosen); this builds the
// quiz session from it. The pool is never scheduled — the same words can be
// picked again in the next round.
function startReview() {
  const langName = state.activeLang;
  const today = dayKey();
  const choice = ui.reviewChoice;
  const pool = pickReviewPool(state.words[langName] || [], choice.scope, choice.count, today, { bookId: choice.bookId });
  if (!pool.length) return render();
  const meaningPoolAll = meaningPool(
    loadedWordbooks().filter((book) => book.lang === langName).map((book) => book.words),
    (state.words[langName] || []).map((word) => word.meaning),
  );
  ui.reviewSession = {
    lang: langName,
    items: pool.map((word, index) => ({ id: word.id, word: word.word, lang: langName, meaning: word.meaning, example: word.example || "", kind: reviewQuizKind(index), choices: buildChoices(word.meaning, meaningPoolAll), picked: null, correct: null, graded: null, wrongCounted: false })),
    i: 0, retry: [], done: false, total: pool.length, correct: 0, wrong: 0,
  };
  render();
}

function pickReview(choice) {
  const session = ui.reviewSession;
  if (!session) return;
  const item = session.items[session.i];
  if (!item || item.picked !== null) return;
  item.picked = choice;
  item.correct = choice === item.meaning;
  if (item.correct) session.correct += 1;
  else {
    session.wrong += 1;
    const stored = findStoredWord(item.lang, item.word);
    if (stored) { stored.wrongCount = (stored.wrongCount || 0) + 1; item.wrongCounted = true; save(); }
    session.retry.push(item);
  }
  render();
}

function gradeReview(grade) {
  const session = ui.reviewSession;
  if (!session) return render();
  const item = session.items[session.i];
  if (!item) return render();
  gradeWord(item.id, grade);
  // A quiz miss was already counted once in pickReview; grade 0 counts it
  // again inside applyGrade, so undo the double count here.
  if (item.wrongCounted && grade === 0) {
    const stored = findStoredWord(item.lang, item.word);
    if (stored) stored.wrongCount = Math.max(0, (stored.wrongCount || 0) - 1);
  }
  item.graded = grade;
  session.i += 1;
  if (session.i < session.items.length) { save(); return render(); }
  if (session.retry.length) {
    const pool = meaningPool(
      loadedWordbooks().filter((book) => book.lang === session.lang).map((book) => book.words),
      state.words[session.lang].map((word) => word.meaning),
    );
    session.items = session.retry.map((old, index) => ({ ...old, kind: reviewQuizKind(index), choices: buildChoices(old.meaning, pool), picked: null, correct: null, graded: null, wrongCounted: false }));
    session.retry = [];
    session.i = 0;
    save();
    toast("答错的词再来一遍");
    return render();
  }
  session.done = true;
  markReviewedToday(session.lang, session.total);
  checkIn("review");
  save();
  render();
}

function markReviewedToday(lang, count) {
  const today = dayKey();
  for (const plan of Object.values(state.plans || {})) {
    if (plan.lang !== lang) continue;
    const day = planDay(plan, today);
    day.reviewed = true;
    day.reviewedCount = (day.reviewedCount || 0) + count;
  }
}

async function printVocab() {
  const list = state.words[state.activeLang] || [];
  const status = document.getElementById("pdf-status");
  const button = document.querySelector("[data-act=print-vocab]");
  if (!list.length) {
    const message = "生词本还是空的。先在课文里点一个词，再导出。";
    if (status) status.textContent = message;
    toast(message);
    return;
  }
  if (button) { button.disabled = true; button.textContent = "正在生成…"; }
  if (status) status.textContent = "正在生成 PDF…";
  try {
    const bytes = await buildVocabPdf(list, state.activeLang === "ko" ? "韩语生词" : "英语生词");
    download("xiaoyuan-vocab.pdf", new Blob([bytes], { type: "application/pdf" }), "application/pdf");
    if (status) status.textContent = "已开始下载。";
  } catch (error) {
    const message = `导出失败：${error.message || "请再试一次。"}`;
    if (status) status.textContent = message;
    toast(message);
  } finally {
    if (button) { button.disabled = false; button.textContent = "导出 PDF"; }
  }
}

async function sendChat(id, text) {
  const scene = sceneById(id);
  const clean = text.trim();
  if (!scene || !clean) return;
  const input = document.getElementById("chat-input");
  if (input) input.value = "";
  ui.chat.push({ role: "user", text: clean });
  ui.chatBusy = true;
  render();
  try {
    const history = ui.chat.slice(-8).map((item) => `${item.role}: ${item.text}`).join("\n");
    const answer = await askAI(`你在澄桥的原创情景里扮演${scene.role}。场景：${scene.title}。目标：${scene.goal}。只用韩语说 1 到 3 句，下一行以“中文：”写出翻译。不要使用任何现成教材角色。\n${history}`, 500);
    const [ko, zh] = answer.split(/中文[:：]/);
    ui.chat.push({ role: "bot", text: ko.trim(), zh: (zh || "").trim() });
  } catch (error) {
    ui.chat.push({ role: "bot", text: `没有收到回复。${error.message}` });
  }
  ui.chatBusy = false;
  render();
}

async function micChat(id) {
  const mic = await ensureMic();
  const slot = document.getElementById("chat-status");
  if (!mic.ok) { if (slot) slot.textContent = denialText(mic.reason); return; }
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!Recognition) { if (slot) slot.textContent = "这个浏览器不能识别语音，请打字。"; return; }
  const rec = new Recognition();
  rec.lang = "ko-KR";
  rec.onresult = (event) => sendChat(id, event.results[0][0].transcript || "");
  rec.onerror = () => { if (slot) slot.textContent = "没有听清。可以改用键盘。"; };
  rec.start();
  if (slot) slot.textContent = "正在听…";
}

async function endChat(id) {
  const scene = sceneById(id);
  ui.chatBusy = true;
  render();
  try {
    const transcript = ui.chat.map((item) => item.text).join("\n");
    const answer = await askAI(`根据这段韩语练习给简体中文批改。先给一句更自然的说法，再指出一个问题，最后用“词：韩语|中文”列出最多 3 个可收入生词本的词。场景：${scene?.title}。\n${transcript}`, 700);
    const words = [...answer.matchAll(/词[:：]\s*([^|\n]+)\|([^\n]+)/g)].map((match) => ({ word: match[1].trim(), meaning: match[2].trim() }));
    ui.chat.push({ role: "bot", text: answer, words });
    state.cafeDone[id] = true;
    if (scene?.day) diaryProgress(scene.day).expressed = true;
    save();
  } catch (error) {
    ui.chat.push({ role: "bot", text: `批改没有生成。${error.message}` });
  }
  ui.chatBusy = false;
  render();
}

function answerExam(el) {
  const question = catalog.examBank.topik.questions.find((item) => item.id === el.dataset.id);
  const slot = document.getElementById(`exam-${el.dataset.id}`);
  if (!question || !slot) return;
  slot.textContent = el.dataset.choice === question.answer ? `对。${question.explanation}` : `还不是。${question.explanation}`;
}

function answerPractice(el) {
  const ok = el.dataset.right === "true";
  const slot = document.getElementById("practice-out");
  if (slot) slot.textContent = ok ? "对了。" : "先收下这个词，回头复习。";
  addPractice({ lang: state.activeLang, word: el.dataset.word, ok, mode: el.dataset.mode });
  if (!ok) addWord({ word: el.dataset.mode === "write" ? el.dataset.word : el.dataset.word, lang: state.activeLang, meaning: findWord(el.dataset.word)?.zh || "", sourceLesson: "综合练习" });
  ui.practice.index += 1;
  setTimeout(render, 400);
}

function answerTyped(word) {
  const value = document.getElementById("type-answer")?.value.trim() || "";
  const ok = value.replace(/\s+/g, "") === word.replace(/\s+/g, "");
  addPractice({ lang: state.activeLang, word, ok, mode: "type" });
  if (!ok) addWord({ word, lang: state.activeLang, meaning: findWord(word)?.zh || "", sourceLesson: "综合练习" });
  const slot = document.getElementById("practice-out");
  if (slot) slot.textContent = ok ? "拼对了。" : `是 ${word}`;
}

function currentPiece() {
  const parts = (location.hash || "").replace(/^#/, "").split("?")[0].split("/").filter(Boolean);
  if (parts[0] === "listen") return loadPiece(parts[1]);
  if (parts[0] === "news") {
    const art = getNewsArticle(parts[1]);
    if (art) return newsPiece(art);
  }
  if (parts[0] === "diary") {
    const day = catalog.diary[Number(parts[1]) - 1];
    if (!day) return null;
    return { id: `day-${day.day}`, title: day.title, lang: "ko", lines: state.edits[`day-${day.day}`] || day.lines };
  }
  return null;
}

function loadPiece(id) {
  const piece = pieceById(id) || state.imports.find((item) => item.id === id);
  if (piece) return { ...piece, lang: piece.lang || "en", lines: state.edits[id] || piece.lines || [] };
  // 今日热点文章(id `news-<文章id>`):正文在新闻列表/备用文件里,
  // 不是课文也不是导入文件。句子底页、收藏都从这里解文章。
  const newsMatch = /^news-(.+)$/.exec(id || "");
  if (newsMatch) {
    const art = getNewsArticle(newsMatch[1]);
    if (art) return newsPiece(art);
  }
  // Diary dialogue "pieces" (id `day-N`) live in catalog.diary, not in the
  // lesson catalog or imports. The sentence sheet on a diary day resolves
  // its piece through here (e.g. favouriting a diary line), so resolve
  // them the same way currentPiece() does.
  const dayMatch = /^day-(\d+)$/.exec(id || "");
  if (dayMatch) {
    const day = catalog.diary[Number(dayMatch[1]) - 1];
    if (day) return { id: `day-${day.day}`, title: day.title, lang: "ko", lines: state.edits[`day-${day.day}`] || day.lines };
  }
  return null;
}

async function seekTo(percent) {
  const piece = currentPiece();
  if (!piece?.lines?.length) return;
  const index = Math.max(0, Math.min(piece.lines.length - 1, Math.round((percent / 100) * (piece.lines.length - 1))));
  const status = document.getElementById("player-status");
  if (status) status.textContent = `跳到第 ${index + 1} 句`;
  await playIndex(index);
}

// 转录页的时间行(有原音频才用):当前时间 / 总时间,滑块按百分比走。
// 播的时候由 timeupdate 推着走,原音频一就绪就填总时长。
export function syncListenTime(media) {
  const cur = document.getElementById("listen-time-cur");
  const total = document.getElementById("listen-time-total");
  const seek = document.getElementById("listen-seek");
  if (!media || (!cur && !total && !seek)) return;
  if (cur && Number.isFinite(media.currentTime)) cur.textContent = fmtTime(media.currentTime);
  if (total && Number.isFinite(media.duration) && media.duration > 0) total.textContent = fmtTime(media.duration);
  if (seek && Number.isFinite(media.duration) && media.duration > 0) seek.value = String(Math.round((media.currentTime / media.duration) * 100));
  // 原音频的 timeupdate 到一次,卡拉 OK 的亮词就推一次。
  updateKaraoke();
}

// 转录页拖时间滑块:有原音频就按百分比跳时间,没原音频(TTS 课)就跳句子。
async function listenSeek(el) {
  const piece = currentPiece();
  if (!piece?.lines?.length) return;
  if (piece.mediaKey) {
    const media = await ensureImportedMedia(piece);
    if (!media || !Number.isFinite(media.duration) || !media.duration) return toast("音频还没准备好，稍等一下再拖。");
    media.currentTime = (Number(el.value) / 100) * media.duration;
    syncListenTime(media);
    return;
  }
  // 练习页的进度条按段里算,播的时候要加上段首的偏移。
  const parts = (location.hash || "").replace(/^#/, "").split("?")[0].split("/").filter(Boolean);
  const base = parts[0] === "listen" && parts[2] === "practice" ? (ui.segBase || 0) : 0;
  await playIndex(Math.max(0, Math.min(piece.lines.length - 1, base + (Number(el.value) || 0))));
}

async function ensureImportedMedia(piece) {
  const media = document.getElementById("media");
  if (!piece?.mediaKey || !media) return null;
  if (!media.src) {
    try {
      const blob = await idbGet(piece.mediaKey);
      if (blob) media.src = URL.createObjectURL(blob);
    } catch {
      return null;
    }
  }
  if (!media.src) return null;
  if (media.readyState < 1) {
    await new Promise((resolve) => {
      const done = () => resolve();
      const timer = setTimeout(done, 4000);
      media.addEventListener("loadedmetadata", () => { clearTimeout(timer); done(); }, { once: true });
      media.addEventListener("error", () => { clearTimeout(timer); done(); }, { once: true });
    });
  }
  cueImportedLines(piece, media.duration);
  return media;
}

function cueImportedLines(piece, duration) {
  const lines = piece.lines || [];
  if (!lines.length || lines.some((line) => line.start != null) || !duration || !Number.isFinite(duration)) return;
  const slice = duration / lines.length;
  lines.forEach((line, index) => {
    line.start = Number((index * slice).toFixed(3));
    line.end = Number(((index + 1) * slice).toFixed(3));
  });
}

async function playAll() {
  const piece = currentPiece();
  if (!piece) return;
  const pauseBtn = document.querySelector("#player [data-act=pause]");
  if (pauseBtn) pauseBtn.textContent = "暂停";
  highlight(0);
  if (piece.mediaKey) {
    const media = await ensureImportedMedia(piece);
    if (!media) return toast("这段音频还没从这台设备读出来。");
    media.playbackRate = ui.rate;
    media.preservesPitch = true;
    media.currentTime = 0;
    media.ontimeupdate = () => {
      const index = (piece.lines || []).findIndex((line, lineIndex) => {
        const start = Number(line.start ?? 0);
        const end = Number(line.end ?? piece.lines[lineIndex + 1]?.start ?? Infinity);
        return media.currentTime >= start && media.currentTime < end;
      });
      if (index >= 0) highlight(index);
    };
    await media.play();
    return;
  }
  const media = document.getElementById("media");
  if (media?.src) { media.playbackRate = ui.rate; media.preservesPitch = true; media.currentTime = 0; await media.play(); return; }
  await speakSequence(piece.lines.map((line) => line.text), piece.lang, ui.rate, highlight);
}

// 原音频/导入音频播到一句末尾:循环就重读这句,连播就跳到下一句的开头,
// 播到段尾(练习)或全文末尾(转录)才停。点别的句子会重设这只 handler,
// 所以连播自然从新点那句重新开始;暂停、切页会先停掉音频,handler 也
// 就不再触发。
function chainMedia(mediaEl, piece, from, endIndex, chain) {
  let cur = from;
  mediaEl.ontimeupdate = () => {
    const curLine = piece.lines[cur];
    const curEnd = curLine?.end;
    if (!curEnd || mediaEl.currentTime < Number(curEnd)) return;
    if (ui.loop) { mediaEl.currentTime = Number(curLine.start ?? 0); return; }
    if (!chain || cur >= endIndex) { mediaEl.pause(); updateKaraoke(); return; }
    cur += 1;
    ui.index = cur;
    highlight(cur);
    if (piece?.id) countListen(piece.id, cur);
    mediaEl.currentTime = Number(piece.lines[cur].start ?? 0);
  };
}

// 点一句就从这句开始连着往下读,读到段尾(练习)或全文末尾(转录)才停;
// 暂停、点别的句子、切页都会停掉。replaySlow 慢速重播只读一句,
// 走 chain:false。
async function playIndex(index, { chain = true } = {}) {
  const piece = currentPiece();
  if (!piece?.lines?.[index]) return;
  const pauseBtn = document.querySelector("#player [data-act=pause]");
  if (pauseBtn) pauseBtn.textContent = "暂停";
  ui.index = index;
  highlight(index);
  if (piece?.id) countListen(piece.id, index);
  const line = piece.lines[index];
  // 连播到哪里:转录播到整段最后一句,练习只播到当前段最后一句。
  const endIndex = clampListenIndex(piece.lines.length - 1);
  if (piece.mediaKey) {
    const imported = await ensureImportedMedia(piece);
    if (!imported) return toast("这段音频还没从这台设备读出来。");
    imported.preservesPitch = true;
    imported.playbackRate = ui.rate;
    imported.currentTime = Number(piece.lines[index].start ?? 0);
    chainMedia(imported, piece, index, endIndex, chain);
    await imported.play();
    return;
  }
  const media = document.getElementById("media");
  if (media?.src && line.start != null) {
    media.preservesPitch = true;
    media.playbackRate = ui.rate;
    media.currentTime = Number(line.start) || 0;
    chainMedia(media, piece, index, endIndex, chain);
    await media.play();
    return;
  }
  // loopSpeak only plays while ui.loop is on (it defaults to off), so a
  // single tap must read the line once instead of looping zero times.
  if (ui.loop) await loopSpeak(line.text, piece.lang, ui.rate, () => ui.loop);
  else if (!chain) await speak(line.text, piece.lang, ui.rate);
  else await speakSequence(
    piece.lines.slice(index, endIndex + 1).map((l) => l.text),
    piece.lang, ui.rate,
    (local) => {
      const idx = index + local;
      highlight(idx);
      if (local > 0 && piece?.id) countListen(piece.id, idx);
    },
  );
}

function highlight(index) {
  ui.index = index;
  const lines = document.querySelectorAll(".line");
  // data-i 是整段里的行号:练习只画一段时,行在 DOM 里的位置和行号不一样。
  lines.forEach((line) => line.classList.toggle("on", Number(line.dataset.i) === index));
  document.querySelectorAll(".transcript-line").forEach((row) => row.classList.toggle("on", Number(row.dataset.line) === index));
  // The total comes from the piece, not the DOM: in diary blind listening
  // no line rows are rendered, so the DOM count would be 0.
  const piece = currentPiece();
  const total = piece?.lines?.length || lines.length;
  // 练习页只播一段:进度按段里算(第 X 句,共 Y 句),日记和转录页还是整段。
  const parts = (location.hash || "").replace(/^#/, "").split("?")[0].split("/").filter(Boolean);
  const onPractice = parts[0] === "listen" && parts[2] === "practice";
  const base = onPractice ? (ui.segBase || 0) : 0;
  const shownTotal = onPractice && ui.segTotal ? ui.segTotal : total;
  const shown = Math.max(1, Math.min(index - base + 1, shownTotal || 1));
  const bar = document.getElementById("player-progress");
  if (bar && document.activeElement !== bar && shownTotal) bar.value = String(Math.round((shown / shownTotal) * 100));
  const status = document.getElementById("player-status");
  if (status && !playbackPaused()) {
    status.textContent = ui.missedLine === index && Number(ui.rate) === 0.75
      ? `正在 0.75× 慢速重播第 ${shown} 句`
      : (shownTotal ? `第 ${shown} / ${shownTotal} 句` : "");
  }
  const listenProgress = document.getElementById("listen-progress");
  if (listenProgress && shownTotal) listenProgress.textContent = `正在听第 ${shown} 句，共 ${shownTotal} 句`;
  if (piece && state.lessons[piece.id]) {
    state.lessons[piece.id].resume = index;
    save();
  }
  updateBackFab();
  // 转录页(没原音频):时间行的滑块跟着正在播的句子走,拖滑块就是跳句子。
  // 正在拖的时候别跟用户抢。
  if (piece && !piece.mediaKey) {
    const seek = document.getElementById("listen-seek");
    const cur = document.getElementById("listen-time-cur");
    // 练习页的进度条按段里算(第 X 句 / 共 Y 句),转录页按整段算。
    if (seek && document.activeElement !== seek) seek.value = String(onPractice ? shown - 1 : index);
    if (cur) cur.textContent = onPractice ? `第 ${shown} 句` : `第 ${index + 1} 句`;
  }
  updateKaraoke();
}

// 跟读高亮(卡拉 OK):正在读的那句里,读到哪个词就亮哪个词。
// 词的时间是估的(按词长分),不是真人时间戳。播的不是正文(比如单词
// 发音)时不亮;停了、播完了、换了句,亮过的词就清掉。
export function updateKaraoke() {
  if (typeof document === "undefined") return;
  const piece = currentPiece();
  const index = ui.index ?? 0;
  const line = piece ? (state.edits[piece.id] || piece.lines || [])[index] : null;
  const row = document.getElementById(`line-${index}`)
    || document.querySelector(`.line[data-i="${index}"]`)
    || document.querySelector(`.shadow-text[data-i="${index}"]`);
  const buttons = row ? [...row.querySelectorAll(".word")] : [];
  const pos = piece && line ? playbackPosition() : null;
  let active = -1;
  if (pos && buttons.length) {
    let elapsed = -1;
    let duration = 0;
    if (pos.kind === "media" && line.start != null && line.end != null) {
      elapsed = pos.currentTime - Number(line.start);
      duration = Number(line.end) - Number(line.start);
    } else if (pos.kind === "tts") {
      // 合成语音还要对一下正在播的是不是这句(单词发音不亮正文)。
      const spoken = playbackText();
      const text = String(line.text || "");
      if (!spoken || text.startsWith(spoken) || spoken.startsWith(text)) {
        elapsed = pos.currentTime;
        duration = pos.duration;
      }
    }
    active = wordIndexAt(buttons.map((b) => (b.textContent || "").length), elapsed, duration);
  }
  buttons.forEach((b, i) => b.classList.toggle("word-now", i === active));
  document.querySelectorAll(".word-now").forEach((b) => {
    if (!buttons.includes(b)) b.classList.remove("word-now");
  });
}

function explainCurrent(el) {
  // 转录工具条的 AI 讲解和精听里点句子一样,都开听点点式的新底页
  // (快速理解/重点表达/举一反三/快问/笔记);旧的 openExplain 底页不用了。
  const piece = currentPiece();
  const lineIdx = Number(el.dataset.i);
  const line = (state.edits[piece?.id] || piece?.lines || [])[lineIdx];
  if (!line) return;
  return openSentenceDetail(el);
}

function ensureEdits(piece) {
  if (!state.edits[piece.id]) state.edits[piece.id] = piece.lines.map((line) => ({ ...line }));
  return state.edits[piece.id];
}

function editField(el) {
  const piece = currentPiece();
  if (!piece) return;
  const lines = ensureEdits(piece);
  const index = Number(el.dataset.i);
  if (!lines[index]) return;
  if (el.dataset.act === "edit-src") lines[index].text = el.value;
  else lines[index].zh = el.value;
  save();
}

function mergeLine(index) {
  const piece = currentPiece();
  if (!piece) return;
  const lines = ensureEdits(piece);
  if (!lines[index + 1]) return;
  lines[index].text = `${lines[index].text} ${lines[index + 1].text}`.trim();
  lines[index].zh = `${lines[index].zh || ""} ${lines[index + 1].zh || ""}`.trim();
  lines.splice(index + 1, 1);
  save();
  render();
}

function splitLine(index) {
  const piece = currentPiece();
  if (!piece) return;
  const lines = ensureEdits(piece);
  const parts = String(lines[index].text || "").split(/(?<=[.!?。！？])/);
  if (parts.length < 2) return toast("这句没有明显的句号，可以先手动改两行。");
  const [first, ...rest] = parts;
  lines.splice(index, 1, { ...lines[index], text: first.trim() }, { ...lines[index], text: rest.join("").trim(), zh: "" });
  save();
  render();
}

async function resegment() {
  const piece = currentPiece();
  if (!piece) return;
  const source = (state.edits[piece.id] || piece.lines).map((line) => line.text).join(" ");
  try {
    const answer = await askAI(`把下面的${piece.lang === "ko" ? "韩语" : "英语"}重新分成自然句。每行：原文 | 简体中文。不要加别的话。\n${source}`, 900);
    const lines = answer.split(/\n+/).map((row) => row.split("|")).filter((parts) => parts[0]?.trim()).map(([text, zh]) => ({ speaker: "", text: text.trim(), zh: (zh || "").trim() }));
    if (!lines.length) throw new Error("没有分出句子。");
    state.edits[piece.id] = lines;
    save();
    render();
  } catch (error) {
    toast(error.message);
  }
}

function exportLines(kind) {
  const piece = currentPiece();
  if (!piece) return;
  const lines = state.edits[piece.id] || piece.lines;
  download(`${piece.title}.${kind}`, kind === "srt" ? toSrt(lines) : toTxt(lines));
}

// 练习里点「下一步」:记下这一步,去下一步 / 下一段 / 复述。
// 整段四步都练完才打卡(旧的三步是整段三步都完成才打卡)。
function practiceDone(el) {
  const id = el.dataset.id;
  const seg = Number(el.dataset.seg) || 0;
  const step = Number(el.dataset.step) || 0;
  const piece = loadPiece(id);
  const prog = lessonProgress(id);
  const lines = state.edits[id] || piece?.lines || [];
  const segments = getSegments(id, lines);
  const next = nextPracticeStep(prog, seg, step, segments.length);
  ui.mood = "cheer";
  ui.cheer = { mood: "cheer", text: "这一步完成了。小源在给你加油。" };
  popSticker("完成一步");
  save();
  if (next.done) {
    prog.completedAt = new Date().toISOString();
    checkIn(`lesson-${id}`);
    scheduleBare({ id, title: piece?.title || "", lang: piece?.lang || "en" });
    ui.mood = "celebrate";
    ui.cheer = { mood: "celebrate", text: "四步都完成了。小源在庆祝。" };
    popSticker("打卡");
    toast("这一段的四步都练完了，去复述试试吧。");
    location.hash = `#/listen/${id}/retell`;
    return;
  }
  location.hash = `#/listen/${id}/practice?seg=${next.seg}&step=${next.step}`;
}

// 只播当前这一段(练习页的播放按钮)。录音材料按时间戳播,没录音的
// 材料用朗读逐句播,播到哪句就高亮哪句。
// 上一句/下一句:练习页里只在这一段里走,别串到别的段去;转录页走整段。
function clampListenIndex(next) {
  const piece = currentPiece();
  const lines = state.edits[piece?.id] || piece?.lines || [];
  const parts = (location.hash || "").replace(/^#/, "").split("?")[0].split("/").filter(Boolean);
  const onPractice = parts[0] === "listen" && parts[2] === "practice";
  const lo = onPractice ? (ui.segBase || 0) : 0;
  const hi = onPractice && ui.segTotal ? lo + ui.segTotal - 1 : Math.max(0, lines.length - 1);
  return Math.max(lo, Math.min(hi, next));
}

// 转录页“翻译没取到，点一下重试”:清掉失败标记再补一次,补好了重画,
// 还是没取到就告诉用户稍后再试。
async function retryTranslationsAction(el) {
  const piece = currentPiece();
  if (!piece) return;
  el.disabled = true;
  try {
    const lines = state.edits[piece.id] || piece.lines || [];
    const changed = await retryTranslations(piece.id, lines, piece.lang || "en");
    const stillMissing = lines.some((line) => !(line.zh || "").trim() && (line.text || "").trim());
    if (changed || !stillMissing) render();
    else toast("这次还是没取到，稍后再点一次试试。");
  } finally {
    el.disabled = false;
  }
}

async function playSegment(from) {
  const piece = currentPiece();
  if (!piece) return;
  const lines = state.edits[piece.id] || piece.lines || [];
  const segments = getSegments(piece.id, lines);
  const group = segments[ui.listenSeg || 0] || [];
  if (!group.length) return;
  const base = group[0];
  const segLines = group.map((i) => lines[i]).filter(Boolean);
  // 从第几句开始播(盲听主按钮从当前句续播);默认从段首。
  const fromIdx = Number.isInteger(from) ? Math.max(base, Math.min(group.at(-1), from)) : base;
  const start = Number(lines[fromIdx]?.start ?? 0);
  const end = Number(lines[group.at(-1)]?.end ?? 0);
  const playMedia = async (media) => {
    media.preservesPitch = true;
    media.playbackRate = ui.rate;
    media.currentTime = start;
    media.ontimeupdate = () => {
      const idx = lines.findIndex((line, li) => {
        const s = Number(line.start ?? 0);
        const e = Number(line.end ?? lines[li + 1]?.start ?? Infinity);
        return media.currentTime >= s && media.currentTime < e;
      });
      if (idx >= 0) highlight(idx);
      if (end && media.currentTime >= end) {
        if (ui.loop) media.currentTime = start;
        else { media.pause(); updateKaraoke(); }
      }
    };
    highlight(fromIdx);
    await media.play();
  };
  if (piece.mediaKey) {
    const media = await ensureImportedMedia(piece);
    if (!media) return toast("这段音频还没从这台设备读出来。");
    return playMedia(media);
  }
  const media = document.getElementById("media");
  if (media?.src && lines[fromIdx]?.start != null) return playMedia(media);
  const offset = Math.max(0, group.indexOf(fromIdx));
  await speakSequence(segLines.slice(offset).map((line) => line.text), piece.lang, ui.rate, (local) => highlight(fromIdx + local));
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    document.body.appendChild(box);
    box.select();
    try {
      document.execCommand("copy");
      toast(okMsg);
      return true;
    } catch {
      toast("复制不了，长按自己选一下。");
      return false;
    } finally {
      box.remove();
    }
  }
}

async function copyLine(el) {
  await copyText(el.dataset.text || "", "已复制这句");
}

// 转录页 ••• 菜单里的“复制全文”:整段双语文字稿一次拷走。
async function copyAll() {
  const piece = currentPiece();
  if (!piece) return;
  const lines = state.edits[piece.id] || piece.lines || [];
  const text = toTxt(lines);
  if (!text.trim()) return toast("这段还没有文字稿。");
  await copyText(text, "全文已复制");
}

// 转录页右上角的下载:有原音频就下音频文件(存在这台设备上的那份),
// 没原音频(TTS 课、YouTube 字幕)就下双语文字稿 .txt。
async function downloadPiece() {
  const piece = currentPiece();
  if (!piece) return;
  if (piece.mediaKey) {
    try {
      const blob = await idbGet(piece.mediaKey);
      if (!blob) return toast("这段音频还没从这台设备读出来。");
      const ext = { "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/webm": "webm", "video/mp4": "mp4", "video/webm": "webm" }[blob.type] || (piece.mediaKind === "video" ? "mp4" : "mp3");
      toast("开始下载音频…");
      download(`${piece.title || "audio"}.${ext}`, blob, blob.type || "audio/mpeg");
      return;
    } catch {
      return toast("下载不了，先试试重新导入这段音频。");
    }
  }
  const lines = state.edits[piece.id] || piece.lines || [];
  toast("开始下载双语文字稿…");
  download(`${piece.title || "transcript"}.txt`, toTxt(lines));
}

function editLine(el) {
  const index = Number(el.dataset.line);
  const piece = currentPiece();
  if (!piece) return;
  // 去专门的编辑页,打开后滚到这一句并标出来。
  ui.editLine = index;
  location.hash = `#/listen/${piece.id}/edit`;
  setTimeout(() => document.getElementById(`edit-row-${index}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
}

function addLine(index) {
  const piece = currentPiece();
  if (!piece) return;
  const lines = ensureEdits(piece);
  // 顶上的按钮 data-i="-1":加在最后;卡片下的按钮:加在这一句后面。
  const at = index < 0 ? lines.length : Math.min(index + 1, lines.length);
  lines.splice(at, 0, { speaker: "", text: "", zh: "" });
  save();
  ui.editLine = at;
  render();
  setTimeout(() => document.getElementById(`edit-row-${at}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
}

function moveLine(index, dir) {
  const piece = currentPiece();
  if (!piece) return;
  const lines = ensureEdits(piece);
  const to = index + dir;
  if (to < 0 || to >= lines.length) return;
  [lines[index], lines[to]] = [lines[to], lines[index]];
  save();
  ui.editLine = to;
  render();
}

function resetEdits() {
  const piece = currentPiece();
  if (!piece) return;
  delete state.edits[piece.id];
  save();
  ui.editLine = -1;
  render();
  toast("已恢复成原来的字幕。");
}

function saveEdits() {
  const piece = currentPiece();
  if (!piece) return;
  save();
  ui.editLine = -1;
  toast("已保存。");
  location.hash = `#/listen/${piece.id}/transcript`;
}

function toggleFavLine(el) {
  const id = el.dataset.id;
  const line = Number(el.dataset.line);
  const key = lineKey(id, line);
  if (state.listenFavs[key]) {
    delete state.listenFavs[key];
    toast("已取消收藏这句");
  } else {
    state.listenFavs[key] = { at: Date.now() };
    toast("已收藏这句，可以在学习模块的「我的收藏」里找到它。");
  }
  save();
  if (ui.sentenceSheet) {
    // The sheet refresh must never throw: loadPiece can still return null
    // for an id nothing resolves (then just flip the tapped button in place
    // instead of re-rendering the sheet).
    const piece = loadPiece(id);
    if (piece) openListenSentence(piece, ui.sentenceSheet.lineIdx);
    else el.textContent = state.listenFavs[key] ? "★ 已收藏" : "☆ 收藏这句";
  } else render();
}

async function resegmentListenAction(el) {
  const piece = currentPiece();
  if (!piece) return;
  const id = el.dataset.id || piece.id;
  const lines = state.edits[id] || piece.lines || [];
  toast("正在重新分段……");
  try {
    await resegmentListen(id, lines, piece.lang || "en");
    ui.listenSeg = 0;
    closeSheet();
    toast("分好了，去练第一段吧。");
    render();
  } catch (error) {
    toast(error.message);
  }
}

function openProgressSheet(el) {
  const piece = currentPiece();
  if (!piece) return;
  const lines = state.edits[piece.id] || piece.lines || [];
  const segments = getSegments(piece.id, lines);
  const prog = lessonProgress(piece.id);
  const rows = segments.map((group, i) => {
    const done = segStepsOf(prog, i);
    const dots = [0, 1, 2, 3].map((s) => `<span class="dot${done.has(s) ? " on" : ""}"></span>`).join("");
    return `<button type="button" class="progress-row" data-act="listen-jump-seg" data-id="${esc(piece.id)}" data-seg="${i}">
      <span class="progress-seg">第 ${i + 1} 段</span>
      <span class="progress-dots" aria-label="已完成 ${done.size}/4 步">${dots}</span>
      <span class="progress-count">${done.size}/4</span>
      ${i === ui.listenSeg ? `<span class="pill">当前</span>` : ""}
    </button>`;
  }).join("");
  openSheet(`<header class="sheet-head sheet-head-row"><h2>练习进度</h2><button type="button" class="secondary" data-act="resegment-listen" data-id="${esc(piece.id)}">重新分段</button></header>
  <div class="progress-rows">${rows}</div>
  <p class="muted">点一行跳去练那一段。重新分段会让小源按意思再切一次，之前按段记的进度会清空，整段的总进度还在。</p>`);
}

function jumpSegment(el) {
  closeSheet();
  location.hash = `#/listen/${el.dataset.id}/practice?seg=${el.dataset.seg}&step=0`;
}

function cycleRate(el) {
  const rates = [1, 1.25, 1.5, 0.75];
  const next = rates[(rates.indexOf(Number(ui.rate) || 1) + 1) % rates.length];
  ui.rate = next;
  setRate(next);
  render();
}

// 转录页顶上的分段片:不跳去练习页,就在本页滚到那一段的第一句,
// 当前句也跟过去,播放条和绿色高亮都跟着走。不自动播,想听再点一句。
function gotoSegment(el) {
  const piece = currentPiece();
  if (!piece) return;
  const seg = Math.max(0, Number(el.dataset.seg) || 0);
  const lines = state.edits[piece.id] || piece.lines || [];
  const group = getSegments(piece.id, lines)[seg] || [];
  ui.listenSeg = seg;
  ui.index = group.length ? group[0] : 0;
  render();
  scrollToCurrentLine();
}

function scrollToCurrentLine() {
  // 盲听没有行,滑回播放器那一块。
  const row = document.getElementById(`line-${ui.index ?? 0}`) || document.querySelector(".player");
  if (row) row.scrollIntoView({ behavior: "smooth", block: "center" });
  else toast("还没有播到哪句，先点一句播起来。");
}

// 转录页的悬浮“回到当前”按钮:正在播的那句在屏幕里就藏起来,滑出去了
// 才露出来,点一下回到那句。播到下一句、翻页、滚页面时都重新算一次。
export function updateBackFab() {
  const fab = document.querySelector(".listen-back-fab");
  if (!fab) return;
  // 盲听没有行,退到播放器那一块(进度行在里面)。
  const row = document.getElementById(`line-${ui.index ?? 0}`) || document.querySelector(".player");
  if (!row) { fab.classList.add("fab-hidden"); return; }
  const r = row.getBoundingClientRect();
  fab.classList.toggle("fab-hidden", r.top >= 0 && r.bottom <= window.innerHeight);
}

// 盲听里哪句没听懂:露出来、标上,精听和转录页都会提醒。
function markMissed(el) {
  const piece = currentPiece();
  if (!piece) return;
  const index = ui.index ?? 0;
  state.listenMissed[lineKey(piece.id, index)] = { at: Date.now() };
  ui.blindReveal = index;
  save();
  render();
  toast("这句已经标成没听懂，精听时重点看它。");
}

// 精听详情底页:先把本地能讲的(缓存的 AI 讲解)露出来,后台再让小源
// 补齐,补好了如果底页还开着这句就重画一次。
async function openSentenceDetail(el) {
  const piece = currentPiece();
  const lineIdx = Number(el.dataset.i);
  if (!piece || Number.isNaN(lineIdx)) return;
  ui.sentenceSheet = { pieceId: piece.id, lineIdx };
  openListenSentence(piece, lineIdx);
  const changed = await ensureSentenceDetail(piece.id, lineIdx, (state.edits[piece.id] || piece.lines || [])[lineIdx], piece.lang || "en");
  if (changed && ui.sentenceSheet?.pieceId === piece.id && ui.sentenceSheet?.lineIdx === lineIdx) {
    openListenSentence(piece, lineIdx);
  }
}

// 我的收藏页:点一句收藏打开它的讲解底页。跟 sentence-detail 一样,
// 只是材料不从当前页取(收藏页本身不是一篇材料),而是按 id 去找。
async function openFavorite(el) {
  const piece = loadPiece(el.dataset.id || "");
  const lineIdx = Number(el.dataset.line);
  if (!piece || Number.isNaN(lineIdx) || !piece.lines?.[lineIdx]) return;
  ui.sentenceSheet = { pieceId: piece.id, lineIdx };
  openListenSentence(piece, lineIdx);
  const changed = await ensureSentenceDetail(piece.id, lineIdx, piece.lines[lineIdx], piece.lang || "en");
  if (changed && ui.sentenceSheet?.pieceId === piece.id && ui.sentenceSheet?.lineIdx === lineIdx) {
    openListenSentence(piece, lineIdx);
  }
}

async function askSentenceQuestion(el) {
  const piece = currentPiece();
  const sheet = ui.sentenceSheet;
  if (!piece || !sheet) return;
  const line = (state.edits[piece.id] || piece.lines || [])[sheet.lineIdx];
  const question = el.dataset.q || "";
  const key = lineKey(piece.id, sheet.lineIdx);
  const detail = state.listenExplain[key];
  if (!detail || detail.qa?.[question]) return;
  detail.qa ||= {};
  el.disabled = true;
  el.textContent = "小源正在想…";
  try {
    const answer = await askAI(sentenceAskPrompt(piece.lang || "en", line, question), 400);
    detail.qa[question] = answer.trim();
    save();
  } catch (error) {
    toast(error.message);
  }
  openListenSentence(piece, sheet.lineIdx);
}

async function askSentenceCustom(el) {
  const piece = currentPiece();
  const sheet = ui.sentenceSheet;
  if (!piece || !sheet) return;
  const input = document.getElementById("sentence-ask-input");
  const question = (input?.value || "").trim();
  if (!question) return toast("先打一个问题。");
  el.dataset.q = question;
  return askSentenceQuestion(el);
}

// ---- 复述 ----
function retellSegmentText(piece) {
  const lines = state.edits[piece.id] || piece.lines || [];
  const segments = getSegments(piece.id, lines);
  const seg = ui.listenSeg || 0;
  return (segments[seg] || []).map((i) => lines[i]?.text || "").join(" ");
}

function saveRetell(piece) {
  state.listenRetell[piece.id] = { messages: ui.retell.messages.slice(-30), at: Date.now() };
  save();
}

async function retellSend(piece, text, { speakReply = false } = {}) {
  const lang = piece.lang === "ko" ? "ko" : "en";
  ui.retell.messages.push({ role: "user", text });
  ui.retell.busy = true;
  saveRetell(piece);
  render();
  try {
    const answer = await askAI(retellPrompt(lang, retellSegmentText(piece), ui.retell.messages), 500);
    const [main, zh] = String(answer || "").split(/中文：/);
    const reply = `${(main || "").trim()}${zh ? `\n中文：${zh.trim()}` : ""}`.trim() || "你说得很好，继续说，我在听。";
    ui.retell.messages.push({ role: "ai", text: reply });
    saveRetell(piece);
    if (speakReply) speak((main || "").trim() || reply, lang, 1);
  } catch (error) {
    ui.retell.messages.push({ role: "ai", text: "刚才没接上，你再说一遍，我在听。" });
    saveRetell(piece);
    toast(error.message);
  } finally {
    ui.retell.busy = false;
    render();
  }
}

// 复述语音对话:先试浏览器自带的语音识别(快、免费,电脑 Chrome 能用);
// 没有或失败了(手机上常见,微信内置浏览器就不支持),改用录音 + 服务端
// 转文字(/api/stt,火山录音文件识别2.0)。录音时再点一下圆圈就停,15 秒自动停。
async function retellTalk(el) {
  const piece = currentPiece();
  if (!piece) return;
  const lang = piece.lang === "ko" ? "ko" : "en";
  if (ui.retell.recording) return stopRetellRecording(piece, lang);
  if (ui.retell.listening || ui.retell.busy || ui.retell.transcribing) return;
  const Recognition = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!Recognition) return startRetellRecording(piece, lang);
  ui.retell.listening = true;
  render();
  let recording = false;
  try {
    const text = await recognizeSpeech(lang, 15000);
    if (!text?.trim()) {
      toast("没听清，再说一次吧。");
      return;
    }
    await retellSend(piece, text.trim(), { speakReply: true });
  } catch {
    // 识别失败了也别直接放弃:录音 + 服务端转文字再试一次。
    recording = await startRetellRecording(piece, lang);
  } finally {
    // 走录音兜底时 listening 由录音流程接管(圆圈还显示“正在听…”);
    // 没录起来才清掉。
    if (!recording) {
      ui.retell.listening = false;
      render();
    }
  }
}

async function startRetellRecording(piece, lang) {
  let recorder;
  try {
    recorder = await startRecording();
  } catch (error) {
    toast(error.message || "这个浏览器不能录音。");
    return false;
  }
  ui.retell.recording = recorder;
  ui.retell.listening = true;
  render();
  ui.retell.recordTimer = setTimeout(() => {
    if (ui.retell.recording === recorder) return stopRetellRecording(piece, lang);
    // 已经切到别的材料了:直接停掉这支录音,别让麦克风一直开着。
    recorder.stop().catch(() => {});
  }, 15000);
  return true;
}

async function stopRetellRecording(piece, lang) {
  const recorder = ui.retell.recording;
  if (!recorder) return;
  ui.retell.recording = null;
  if (ui.retell.recordTimer) {
    clearTimeout(ui.retell.recordTimer);
    ui.retell.recordTimer = null;
  }
  ui.retell.listening = false;
  ui.retell.transcribing = true;
  render();
  try {
    const blob = await recorder.stop();
    const text = await transcribeSpeech(blob, lang);
    ui.retell.transcribing = false;
    render();
    if (!text?.trim()) {
      toast("没听清，再说一次吧。");
      return;
    }
    await retellSend(piece, text.trim(), { speakReply: true });
  } catch {
    toast("没听清，再说一次吧。");
  } finally {
    ui.retell.transcribing = false;
    render();
  }
}

// ---- 跟读录音(只留在浏览器里,不上传) ----
async function toggleRecording(el) {
  const id = el.dataset.id;
  const line = Number(el.dataset.line);
  const key = `${id}:${line}`;
  if (ui.recording?.key === key) {
    const blob = await ui.recording.stop();
    ui.recording = null;
    if (blob?.size) {
      if (ui.recordings[key]) URL.revokeObjectURL(ui.recordings[key]);
      ui.recordings[key] = URL.createObjectURL(blob);
      toast("录好了，点「听我的录音」回听一下。");
    }
    return render();
  }
  if (ui.recording) {
    toast("先停掉正在录的那句。");
    return;
  }
  try {
    const session = await startRecording();
    ui.recording = { key, stop: session.stop };
    toast("正在录音，说完点「停止录音」。");
    render();
  } catch (error) {
    toast(error.message);
  }
}

function playRecording(el) {
  const url = ui.recordings[`${el.dataset.id}:${el.dataset.line}`];
  if (!url) return toast("这句还没录音，先点 🎙 录下来。");
  const audio = new Audio(url);
  audio.play().catch(() => toast("录音放不出来，再录一次试试。"));
}

function countListen(pieceId, index) {
  const prog = state.lessons[pieceId];
  if (!prog) return;
  prog.lineListens ||= {};
  prog.lineListens[index] = (prog.lineListens[index] || 0) + 1;
  save();
}

// 文章库: paste an article URL, fetch its text through /api/article-text,
// preview it, then turn it into a listening import (same LS100 path as a
// pasted-text import, including the Chinese-translation step).
async function fetchArticle() {
  const status = document.getElementById("article-status");
  const input = document.getElementById("article-url");
  const url = input?.value || "";
  if (!url.trim()) return toast("先粘贴一篇文章链接。");
  if (status) status.textContent = "正在抓正文…";
  try {
    ui.articlePreview = await fetchArticleText(url);
    if (status) status.textContent = "抓到正文了，先看一遍，再决定怎么学。";
  } catch (error) {
    ui.articlePreview = null;
    if (status) status.textContent = error.message;
    toast(error.message);
  }
  render();
}

async function createArticleImport(navigate) {
  const preview = ui.articlePreview;
  const status = document.getElementById("article-status");
  if (!preview?.text) return toast("先抓一篇正文。");
  const langCode = preview.lang === "ko" ? "ko" : "en";
  const langName = langCode === "ko" ? "韩语" : "英语";
  const sentences = String(preview.text).split(/(?<=[.!?。！？])\s+/).filter(Boolean).slice(0, 80);
  const lines = sentences.map((sentence) => ({ speaker: "", text: sentence, zh: "" }));
  if (status) status.textContent = "正在翻译中文…";
  await translateLines(lines, langCode, (done, total) => {
    if (status) status.textContent = `正在翻译中文 ${done}/${total}…`;
  });
  const id = uid("import");
  const sourceName = preview.provider || preview.source || "文章";
  state.imports.unshift({
    id,
    title: preview.title || sourceName,
    lang: langCode,
    status: "ready",
    reason: `来自${sourceName}的文章正文，仅供自己学习。原文：${preview.url || ""}`,
    lines,
    mediaKey: "",
    mediaKind: "",
    cefr: "",
    topic: "文章",
    words: [],
  });
  save();
  ui.articlePreview = null;
  if (navigate) {
    toast("已抓到正文，开始精听。");
    location.hash = `#/listen/${id}/0`;
  } else {
    toast("已收到我的文件，在导入页可以打开它。");
    render();
  }
}

async function saveImport() {
  const status = document.getElementById("import-status");
  const media = document.getElementById("media-file")?.files?.[0];
  const textFile = document.getElementById("text-file")?.files?.[0];
  const image = document.getElementById("image-file")?.files?.[0];
  const pasted = document.getElementById("import-text")?.value || "";
  const url = document.getElementById("import-url")?.value || "";
  if (!media && !textFile && !image && !pasted.trim() && !url.trim()) return toast("先选文件、粘贴文本，或放一个链接。");
  // Link-only YouTube import: try to fetch the video's subtitles in BOTH
  // English and Korean (one may genuinely not exist — that is not an error),
  // and make one import per language that succeeded.
  if (!media && !textFile && !image && !pasted.trim() && url.trim() && parseYouTubeId(url)) {
    if (status) status.textContent = "正在抓字幕…";
    const settled = await Promise.allSettled([fetchYouTubeTranscript(url, "en"), fetchYouTubeTranscript(url, "ko")]);
    const ok = settled.filter((r) => r.status === "fulfilled").map((r) => r.value);
    if (!ok.length) {
      const error = settled.find((r) => r.status === "rejected")?.reason || new Error("没有抓到字幕。");
      if (status) status.textContent = error.message;
      toast(error.message);
      render();
      return;
    }
    const created = [];
    for (const data of ok) {
      const langCode = data.lang === "ko" ? "ko" : "en";
      const langName = langCode === "ko" ? "韩语" : "英语";
      const lines = data.lines.map((line) => ({ speaker: "", text: line.text, zh: "", start: line.start }));
      // Translate the subtitles to Simplified Chinese now, so 双语 mode has
      // something to show. A failed batch leaves those lines untranslated
      // (they can be filled later from the listening page) and never blocks
      // the import.
      if (status) status.textContent = `正在翻译${langName}字幕中文…`;
      const result = await translateLines(lines, langCode, (done, total) => {
        if (status) status.textContent = `正在翻译${langName}字幕中文 ${done}/${total}…`;
      });
      const id = uid("import");
      let reason = `已抓到 YouTube 的${langName}字幕（${data.track?.kind === "auto" ? "自动生成" : "人工"}字幕），可以直接精听。`;
      if (result.failed > 0) reason += `中文翻译补了 ${result.translated}/${result.total} 句，剩下的打开精听页会自动再补。`;
      state.imports.unshift({ id, title: `YouTube · ${data.videoId} · ${langName}`, lang: langCode, status: "ready", reason, lines, mediaKey: "", mediaKind: "", cefr: "", topic: "导入", words: [] });
      created.push({ id, lang: langCode });
    }
    save();
    const message = summarizeTranscriptLanguages(ok.map((d) => (d.lang === "ko" ? "ko" : "en"))).message;
    if (status) status.textContent = message;
    toast(message);
    const target = created.find((c) => c.lang === state.activeLang) || created[0];
    location.hash = `#/listen/${target.id}/0`;
    return;
  }
  let text = pasted;
  let reason = "可以播放和学习。";
  let itemStatus = "ready";
  if (textFile) {
    if (/\.epub$/i.test(textFile.name)) {
      try { text = await epubText(await textFile.arrayBuffer()); }
      catch (error) { itemStatus = "failed"; reason = error.message; }
    } else text = await textFile.text();
  }
  const lines = parseTranscript(text);
  if (!lines.length && text.trim()) lines.push(...text.split(/(?<=[.!?。！？])\s+/).filter(Boolean).slice(0, 80).map((sentence) => ({ speaker: "", text: sentence, zh: "" })));
  const id = uid("import");
  let mediaKey = "";
  let mediaKind = "";
  if (media) {
    mediaKey = id;
    mediaKind = media.type.startsWith("video/") ? "video" : "audio";
    await idbPut(id, media);
    if (mediaKind === "video") { itemStatus = "ready"; reason = "视频可以播放。自动转写目前只接受 MP3、WAV、AAC、M4A，请另传音轨或粘贴字幕。"; }
  }
  if (image) {
    await idbPut(`${id}-image`, image);
    reason = "图片已保存在这台设备。";
  }
  if (url.trim()) {
    const linked = linkStatus(url);
    // Only a "not connected" link downgrades the import; a YouTube link
    // that can try captions leaves the import's own status alone.
    if (linked.status === "not_connected") {
      itemStatus = linked.status;
      reason = linked.reason;
    }
  }
  const title = media?.name || textFile?.name || image?.name || "粘贴的材料";
  if (media && lines.length) {
    itemStatus = "ready";
    reason = "音频和字幕已保存在这台设备。接下来播放你的文件，不会重新合成。";
  } else if (media && !lines.length) {
    reason = "音频已保存。再贴上 SRT 或 VTT 字幕，才能逐句精听。";
  } else if (lines.length && !media) {
    reason = "字幕已保存。同时上传音频后，精听会播放你的文件。";
  }
  state.imports.unshift({ id, title, lang: state.activeLang, status: itemStatus, reason, lines, mediaKey, mediaKind, cefr: "", topic: "导入", words: [] });
  save();
  if (status) status.textContent = reason;
  toast(reason);
  // Anything that is ready with sentences goes straight into LS100 step 0
  // (vocab preview → blind listen → intensive listen → shadowing).
  // Audio-only imports stay here: they still need subtitles first.
  if (itemStatus === "ready" && lines.length) location.hash = `#/listen/${id}/0`;
  else render();
}

async function transcribe() {
  const status = document.getElementById("import-status");
  const file = document.getElementById("media-file")?.files?.[0];
  const url = document.getElementById("import-url")?.value || "";
  // No audio file, but a YouTube link: fetch its subtitles into the box
  // for review, the same as transcribing an audio file. Tries both English
  // and Korean; prefers the currently active language when both exist.
  if (!file && parseYouTubeId(url)) {
    if (status) status.textContent = "正在抓字幕…";
    const settled = await Promise.allSettled([fetchYouTubeTranscript(url, "en"), fetchYouTubeTranscript(url, "ko")]);
    const ok = settled.filter((r) => r.status === "fulfilled").map((r) => r.value);
    if (!ok.length) {
      const error = settled.find((r) => r.status === "rejected")?.reason;
      if (status) status.textContent = `没有抓到字幕：${error?.message || "这个视频没有字幕。"}`;
      return;
    }
    const picked = ok.find((d) => d.lang === state.activeLang) || ok[0];
    const box = document.getElementById("import-text");
    if (box) box.value = picked.lines.map((line) => line.text).join("\n");
    const summary = summarizeTranscriptLanguages(ok.map((d) => (d.lang === "ko" ? "ko" : "en")));
    if (status) status.textContent = `已抓到${picked.lang === "ko" ? "韩语" : "英语"}字幕。${summary.missing.length ? `这个视频没有${summary.missing.join("、")}字幕。` : ""}请看一遍再保存。`;
    return;
  }
  if (status) status.textContent = "正在转写…";
  try {
    const text = await transcribeFile(file, state.activeLang);
    const box = document.getElementById("import-text");
    if (box) box.value = text;
    if (status) status.textContent = "转写完成。请看一遍再保存。";
  } catch (error) {
    if (status) status.textContent = `转写失败：${error.message}`;
  }
}

async function generatePractice() {
  const status = document.getElementById("import-status");
  const scene = document.getElementById("gen-scene")?.value || "日常";
  const topic = document.getElementById("gen-topic")?.value || scene;
  const level = document.getElementById("gen-level")?.value || (state.activeLang === "ko" ? "TOPIK 1" : "A2");
  if (status) status.textContent = "正在生成原创练习…";
  try {
    const answer = await askAI(aiPracticePrompt({ lang: state.activeLang, topic, level, scene }), 900);
    const lines = answer.split(/\n+/).map((row) => row.split("|").map((part) => part.trim())).filter((parts) => parts[1]).map(([speaker, text, zh]) => ({ speaker, text, zh: zh || "" }));
    if (lines.length < 4) throw new Error("生成的句子太少，请再试一次。");
    const id = uid("ai");
    state.imports.unshift({ id, title: `${scene} · ${level}`, lang: state.activeLang, status: "ready", reason: "AI 生成的原创练习", lines, cefr: state.activeLang === "en" ? level : "", level: state.activeLang === "ko" ? level : "", topic, theme: "generated", words: [], minutes: 3 });
    save();
    location.hash = `#/source/${id}`;
  } catch (error) {
    if (status) status.textContent = `没有生成：${error.message}`;
  }
}

function queue(id) {
  const list = state.playlists[0];
  list.itemIds = list.itemIds.includes(id) ? list.itemIds.filter((item) => item !== id) : [...list.itemIds, id];
  save();
  render();
}

async function playPassive() {
  const ids = state.playlists[0].itemIds;
  if (!ids.length) return toast("先把材料放进熏听单。");
  const started = Date.now();
  const minutes = state.playlists[0].sleepMin;
  const stopAt = minutes ? started + minutes * 60000 : Infinity;
  for (const id of ids) {
    if (Date.now() > stopAt) break;
    const piece = loadPiece(id);
    if (!piece?.lines?.length) continue;
    await speakSequence(piece.lines.map((line) => line.text), piece.lang || state.activeLang, ui.rate);
  }
  state.stats.passiveMs += Math.min(Date.now() - started, Number.isFinite(stopAt) ? minutes * 60000 : Date.now() - started);
  save();
  toast("熏听先停在这里。这段时间不计入精听完成。");
}

// Live grammar search: update the query and refresh only #grammar-list,
// so the search pill itself (and its focus) is never re-created mid-typing.
export function onGrammarInput(value) {
  ui.grammar.q = value || "";
  const list = document.getElementById("grammar-list");
  if (list) list.innerHTML = grammarListHtml();
}

function filterWords() {
  applyWordFilters();
}

// 词库 tab: search box + filter chips hide/show cards in place, so typing
// never loses focus and no re-render is needed. The chip filter only
// applies to cards carrying data-fam (the hub list); wordbook cards have
// none and are only search-filtered. Exported so main.js can re-apply a
// persisted chip filter after every re-render.
export function applyWordFilters() {
  const query = (document.getElementById("word-search")?.value || "").toLowerCase();
  const filter = ui.wordFilter || "all";
  const allowed = filter === "all" ? null : new Set(filterWordList(state.words?.[state.activeLang] || [], filter).map((word) => word.id));
  const list = document.getElementById("word-list");
  let visible = 0;
  document.querySelectorAll("#word-list .card").forEach((card) => {
    const textOk = !query || (card.dataset.text || "").toLowerCase().includes(query);
    let filterOk = true;
    if (allowed && card.dataset.fam) {
      const key = `${card.dataset.lang || state.activeLang}:${(card.dataset.word || "").toLowerCase()}`;
      filterOk = allowed.has(key);
    }
    card.hidden = !(textOk && filterOk);
    if (!card.hidden) visible += 1;
  });
  // A filter/search that matches nothing leaves an empty list with no
  // explanation, so show one line saying what happened instead.
  const total = list ? list.querySelectorAll(".card").length : 0;
  let hint = document.getElementById("word-filter-empty");
  if (list && total > 0 && visible === 0) {
    if (!hint) {
      hint = document.createElement("p");
      hint.id = "word-filter-empty";
      hint.className = "empty";
      list.appendChild(hint);
    }
    hint.textContent = filter === "wrong" ? "还没有常错的词。答错两次以上的词会出现在这里。" : query ? "没有找到匹配的词。" : "这个筛选下还没有词。";
  } else if (hint) {
    hint.remove();
  }
}
