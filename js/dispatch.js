import { catalog, pieceById, sceneById } from "../content/index.js";
import { loadedWordbooks, resetWordbookLoad, wordbookById } from "../content/wordbooks/index.js";
import { resetGrammarLoad } from "../content/grammar/index.js";
import { grammarListHtml } from "./views.js";
import { linksFor } from "./bits.js";
import { aiPracticePrompt, askAI, askMessages, fetchArticleText, fetchEnglishDictionary, fetchYouTubeTranscript, linkStatus, parseYouTubeId, summarizeTranscriptLanguages, transcribeFile, translateLines } from "./api.js";
import { loopSpeak, playbackPaused, setRate, speak, speakSequence, stopAudio, togglePause } from "./audio.js";
import { popSticker } from "./delight.js";
import { epubText } from "./epub.js";
import { idbGet, idbPut } from "./idb.js";
import { parseCefr, streakFrom, weekCount } from "./progress.js";
import { ui } from "./session.js";
import { closeSheet, fillExplain, fillGrammarExplain, openExplain, openLink, openWord, playAudioUrl, playSay, saveFromSheet } from "./sheets.js";
import { denialText, ensureMic, renderScore, runShadow, shadowIntro } from "./shadow.js";
import { addPractice, addShadow, addWord, checkIn, diaryProgress, exportData, findStoredWord, gradeWord, hasWord, importData, lessonProgress, markStep, removeDevice, removeWord, save, scheduleBare, setPrimary, state } from "./store.js";
import { reconcile, signInAccount, signOutAccount, signUpAccount, validateEmail, validatePassword } from "./cloud.js";
import { buildChoices, ensurePlan, filterWordList, meaningPool, nextLearnRound, pickReviewPool, planDay, reviewQuizKind } from "./study-plan.js";
import { buildVocabPdf } from "./pdf.js";
import { storyPrompt } from "./story.js";
import { dayKey, download, localExplain, parseTranscript, toSrt, toTxt, toast, uid } from "./util.js";

let render = () => {};
let shadowMode = "lag";
let extensiveTimer = 0;
let fillingZhId = "";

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
    const slot = document.getElementById("chat-status") || document.getElementById("import-status") || document.getElementById("owl-out");
    if (slot) slot.textContent = error.message || "出错了。";
  }
}

async function run(act, el) {
  if (act === "close-sheet") return closeSheet();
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
  if (act === "link") return openLink(linksFor(el.dataset.piece, el.dataset.line)[Number(el.dataset.n)]);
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
  if (act === "drill") return showDrill(el);
  if (act === "grammar-cat") { ui.grammar.cat = el.dataset.cat || "全部"; ui.grammar.open = ""; return render(); }
  if (act === "grammar-level") { ui.grammar.level = el.dataset.level || "all"; ui.grammar.open = ""; return render(); }
  if (act === "grammar-sort") { ui.grammar.sort = el.dataset.sort || "cat"; return render(); }
  if (act === "grammar-open") { ui.grammar.open = ui.grammar.open === el.dataset.id ? "" : el.dataset.id; return render(); }
  if (act === "grammar-ai") return fillGrammarExplain(el.dataset.id);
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
  if (act === "owl") return runOwl();
  if (act === "owl-fill") { const box = document.getElementById("owl-text"); if (box) box.value = el.dataset.text; return; }
  if (act === "send-chat") return sendChat(el.dataset.scene, document.getElementById("chat-input")?.value || "");
  if (act === "mic") return micChat(el.dataset.scene);
  if (act === "end-chat") return endChat(el.dataset.scene);
  if (act === "exam") return answerExam(el);
  if (act === "practice") return answerPractice(el);
  if (act === "practice-type") return answerTyped(el.dataset.word);
  if (act === "play-all") return playAll();
  if (act === "play-line") return playIndex(Number(el.dataset.i));
  if (act === "missed") return replaySlow(el);
  if (act === "remove-word") {
    removeWord(el.dataset.lang || state.activeLang, el.dataset.word);
    toast(`已从生词本移除「${el.dataset.word}」`);
    closeSheet();
    return render();
  }
  if (act === "loop") { ui.loop = !ui.loop; return render(); }
  if (act === "edit-toggle") { ui.editing = !ui.editing; return render(); }
  if (act === "player-more") { ui.playerMore = !ui.playerMore; return render(); }
  if (act === "merge") return mergeLine(Number(el.dataset.i));
  if (act === "split") return splitLine(Number(el.dataset.i));
  if (act === "resegment") return resegment();
  if (act === "fill-zh") return fillMissingZh(el.dataset.id);
  if (act === "export-srt") return exportLines("srt");
  if (act === "export-txt") return exportLines("txt");
  if (act === "ls-done") return finishLs(el.dataset.id, Number(el.dataset.step));
  if (act === "save-import") return saveImport();
  if (act === "fetch-article") return fetchArticle();
  if (act === "article-listen") return createArticleImport(true);
  if (act === "article-save") return createArticleImport(false);
  if (act === "transcribe") return transcribe();
  if (act === "generate") return generatePractice();
  if (act === "toggle-view") { state.settings.view = state.settings.view === "grid" ? "list" : "grid"; save(); return render(); }
  if (act === "queue") return queue(el.dataset.id);
  if (act === "passive-play") return playPassive();
  if (act === "save-nick") { state.user.nickname = document.getElementById("nick")?.value.trim() || "小源的同学"; state.user.localSession = true; save(); toast("已保存在这台设备"); return render(); }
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
    toast(sync.ok ? (act === "cloud-signup" ? "注册成功，已登录，记录已同步。" : "登录成功，记录已同步。") : "已登录，但这次没能同步，学习记录还保存在这台设备。");
    return render();
  }
  if (act === "cloud-signout") {
    await signOutAccount();
    toast("已退出登录，学习记录还保存在这台设备。");
    return render();
  }
  if (act === "cloud-sync") {
    const sync = await reconcile();
    toast(sync.ok ? "已同步到最新。" : "这次没能同步，学习记录还保存在这台设备。");
    return render();
  }
  if (act === "resume") { const prog = lessonProgress(el.dataset.id); location.hash = `#/listen/${el.dataset.id}/2`; ui.index = prog.resume || 0; return; }
  if (act === "extensive") return startExtensive();
  if (act === "cefr") return analyzeCefr(el.dataset.id);
  if (act === "add-collection") return addCollection();
  if (act === "toggle-collection") return toggleCollection(el);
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
  ui.story = { text: "", words, lang, type, level, status: "正在按所选等级生成原创文章…" };
  render();
  try {
    ui.story.text = await askAI(storyPrompt(lang, type, level, words), 1100);
    ui.story.status = `生成完成 · 已按 ${level} 控制难度，${words.length} 个目标词已高亮。`;
  } catch (error) {
    ui.story.status = `生成失败：${error.message}`;
  }
  render();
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
  if (el.dataset.act === "rate") { ui.rate = Number(el.value); setRate(ui.rate); return; }
  if (el.dataset.act === "cap") { ui.cap = el.value; render(); return; }
  if (el.dataset.act === "ui-lang") { state.settings.uiLang = el.value; save(); render(); return; }
  if (el.dataset.act === "voice") { state.settings.voices[el.dataset.lang] = { ...(state.settings.voices[el.dataset.lang] || {}), id: el.value }; save(); return; }
  if (el.dataset.act === "sleep") { state.playlists[0].sleepMin = Number(el.value); save(); return; }
  if (el.dataset.act === "edit-src" || el.dataset.act === "edit-zh") return editField(el);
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
  if (step === 3 && !prog.drilled) return toast("先做一次替换。");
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
  return playIndex(ui.index);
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

function showDrill(el) {
  const slot = document.getElementById(`drill-${el.dataset.day}`) || el.parentElement?.nextElementSibling;
  if (slot) slot.textContent = el.dataset.out;
  if (el.dataset.day) {
    diaryProgress(Number(el.dataset.day)).drilled = true;
    save();
  }
  speak(el.dataset.out, "ko", ui.rate);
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
  ui.cheer = { mood: "celebrate", text: day === 1 ? "第 1 天完成。出发前夜徽章在「我的」。" : `第 ${day} 天完成。连续学习 ${streak} 天，本周 ${week}/7。` };
  popSticker(day === 1 ? "出发前夜" : "打卡");
  toast(`第 ${day} 天完成。连续学习 ${streak} 天，本周 ${week}/7。`);
  location.hash = "#/diary";
}

async function startShadow(el) {
  const lang = el.dataset.lang || state.activeLang;
  const box = document.getElementById("shadow-box");
  if (!state.settings.shadowIntroSeen) {
    state.settings.shadowIntroSeen = true;
    save();
    if (box) box.innerHTML = `<p>${shadowIntro(lang)}</p>`;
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
      if (box) box.innerHTML = `<p>${result.phase === "rhythm" ? "先听节奏。准备好后再跟一次。" : "原句听完了。现在再跟一次。"}</p><button type="button" data-act="shadow-start" data-text="${el.dataset.text}" data-lang="${lang}" data-day="${el.dataset.day || ""}" data-piece="${el.dataset.piece || ""}">再跟一次</button>`;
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
  if (box) box.innerHTML = `${scored.html}<div class="bar"><button type="button" data-act="shadow-start" data-text="${expected}" data-lang="${el.dataset.lang}" data-day="${el.dataset.day || ""}" data-piece="${el.dataset.piece || ""}">再跟一次</button><button type="button" data-act="save-hard" data-lang="${el.dataset.lang}" data-piece="${el.dataset.piece || ""}" data-day="${el.dataset.day || ""}">收下读错的词</button></div>${harderHint(el.dataset.lang, scored.score.pronunciation)}`;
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

async function runOwl() {
  const text = document.getElementById("owl-text")?.value.trim();
  const slot = document.getElementById("owl-out");
  if (!text || !slot) return toast("先放进一句韩语。");
  const local = localExplain({ text, zh: "" }, "ko");
  slot.innerHTML = `<article class="card"><p>本地判断：${local.speech.level}，对${local.speech.to}。${local.speech.note}</p><p id="owl-ai">正在请 AI 改写成对店员、朋友和长辈的三句…</p></article>`;
  try {
    document.getElementById("owl-ai").textContent = await askAI(`你是韩语语气老师。句子：${text}。用简体中文说明敬语等级、语气和听话人。然后分别改写成对店员、对朋友、对长辈的三句韩语，每句附中文。不要编造不存在的语法。`, 700);
  } catch (error) {
    document.getElementById("owl-ai").innerHTML = `<span class="warn">${error.message}</span>`;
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
  if (parts[0] === "diary") {
    const day = catalog.diary[Number(parts[1]) - 1];
    if (!day) return null;
    return { id: `day-${day.day}`, title: day.title, lang: "ko", lines: state.edits[`day-${day.day}`] || day.lines };
  }
  return null;
}

function loadPiece(id) {
  const piece = pieceById(id) || state.imports.find((item) => item.id === id);
  if (!piece) return null;
  return { ...piece, lang: piece.lang || "en", lines: state.edits[id] || piece.lines || [] };
}

async function seekTo(percent) {
  const piece = currentPiece();
  if (!piece?.lines?.length) return;
  const index = Math.max(0, Math.min(piece.lines.length - 1, Math.round((percent / 100) * (piece.lines.length - 1))));
  const status = document.getElementById("player-status");
  if (status) status.textContent = `跳到第 ${index + 1} 句`;
  await playIndex(index);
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

async function playIndex(index) {
  const piece = currentPiece();
  if (!piece?.lines?.[index]) return;
  const pauseBtn = document.querySelector("#player [data-act=pause]");
  if (pauseBtn) pauseBtn.textContent = "暂停";
  ui.index = index;
  highlight(index);
  const line = piece.lines[index];
  if (piece.mediaKey) {
    const imported = await ensureImportedMedia(piece);
    if (!imported) return toast("这段音频还没从这台设备读出来。");
    const start = Number(piece.lines[index].start ?? 0);
    const end = piece.lines[index].end;
    imported.preservesPitch = true;
    imported.playbackRate = ui.rate;
    imported.currentTime = start;
    imported.ontimeupdate = () => {
      if (end && imported.currentTime >= Number(end)) {
        if (ui.loop) imported.currentTime = start;
        else imported.pause();
      }
    };
    await imported.play();
    return;
  }
  const media = document.getElementById("media");
  if (media?.src && line.start != null) {
    media.preservesPitch = true;
    media.playbackRate = ui.rate;
    media.currentTime = Number(line.start) || 0;
    media.ontimeupdate = () => {
      if (line.end && media.currentTime >= line.end) {
        if (ui.loop) media.currentTime = Number(line.start) || 0;
        else media.pause();
      }
    };
    await media.play();
    return;
  }
  // loopSpeak only plays while ui.loop is on (it defaults to off), so a
  // single tap must read the line once instead of looping zero times.
  if (ui.loop) await loopSpeak(line.text, piece.lang, ui.rate, () => ui.loop);
  else await speak(line.text, piece.lang, ui.rate);
}

function highlight(index) {
  ui.index = index;
  const lines = document.querySelectorAll(".line");
  lines.forEach((line, lineIndex) => line.classList.toggle("on", lineIndex === index));
  // The total comes from the piece, not the DOM: in diary blind listening
  // no line rows are rendered, so the DOM count would be 0.
  const piece = currentPiece();
  const total = piece?.lines?.length || lines.length;
  const bar = document.getElementById("player-progress");
  if (bar && document.activeElement !== bar && total) bar.value = String(Math.round(((index + 1) / total) * 100));
  const status = document.getElementById("player-status");
  if (status && !playbackPaused()) {
    status.textContent = ui.missedLine === index && Number(ui.rate) === 0.75
      ? `正在 0.75× 慢速重播第 ${index + 1} 句`
      : (total ? `第 ${index + 1} / ${total} 句` : "");
  }
  const listenProgress = document.getElementById("listen-progress");
  if (listenProgress && total) listenProgress.textContent = `正在听第 ${index + 1} 句，共 ${total} 句`;
  if (piece && state.lessons[piece.id]) {
    state.lessons[piece.id].resume = index;
    save();
  }
}

function explainCurrent(el) {
  const piece = currentPiece();
  const line = piece?.lines?.[Number(el.dataset.i)];
  if (!line) return;
  const local = localExplain(line, piece.lang);
  openExplain({ ...line, ...local, chunks: line.chunks || local.chunks, speech: line.speech || local.speech }, piece.lang);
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

// Fill in the missing Simplified Chinese translations for the current piece
// (e.g. an older YouTube import whose lines were saved with zh: ""). Only
// lines without zh are sent, in batches; a failed batch leaves those lines
// untranslated and says so instead of failing the whole run.
async function fillMissingZh(id) {
  if (fillingZhId) return toast("正在补翻译，别急。");
  const piece = loadPiece(id);
  if (!piece?.lines?.length) return toast("没有找到这段材料。");
  const lines = ensureEdits(piece);
  const missing = lines.filter((line) => !(line.zh || "").trim() && (line.text || "").trim());
  if (!missing.length) return toast("中文翻译已经齐了。");
  const status = document.getElementById("player-status");
  fillingZhId = id;
  try {
    if (status) status.textContent = `正在补翻译 0/${missing.length}…`;
    const result = await translateLines(lines, piece.lang || "en", (done, total) => {
      if (status) status.textContent = `正在补翻译 ${done}/${total}…`;
    });
    save();
    render();
    if (result.failed > 0) toast(`补好了 ${result.translated}/${result.total} 句，${result.failed} 句没补上，可以再点一次试试。`);
    else toast(`中文翻译补好了，共 ${result.translated} 句。`);
  } finally {
    fillingZhId = "";
  }
}

function exportLines(kind) {
  const piece = currentPiece();
  if (!piece) return;
  const lines = state.edits[piece.id] || piece.lines;
  download(`${piece.title}.${kind}`, kind === "srt" ? toSrt(lines) : toTxt(lines));
}

function finishLs(id, step) {
  const prog = lessonProgress(id);
  markStep(prog.steps, step);
  ui.mood = "cheer";
  ui.cheer = { mood: "cheer", text: "这一步完成了。小源在给你加油。" };
  popSticker("完成一步");
  const piece = loadPiece(id);
  if (piece && [0, 1, 2, 3].every((item) => prog.steps.includes(item))) {
    prog.completedAt = new Date().toISOString();
    checkIn(`lesson-${id}`);
    scheduleBare({ id, title: piece.title, lang: piece.lang || "en" });
    ui.mood = "celebrate";
    ui.cheer = { mood: "celebrate", text: "四步都完成了。小源在庆祝。" };
    popSticker("打卡");
    toast("四步都完成了。明天可以无字幕再听一遍。");
  }
  save();
  if (step < 3) location.hash = `#/listen/${id}/${step + 1}`;
  else render();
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
      if (result.failed > 0) reason += `中文翻译补了 ${result.translated}/${result.total} 句，剩下的可以在精听页点“补中文翻译”。`;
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

function addCollection() {
  const name = document.getElementById("collection-name")?.value.trim();
  if (!name) return;
  state.collections.push({ id: uid("col"), name, itemIds: [] });
  save();
  render();
}

function toggleCollection(el) {
  const collection = state.collections.find((item) => item.id === el.dataset.id);
  if (!collection) return;
  const item = el.dataset.item;
  collection.itemIds = collection.itemIds.includes(item) ? collection.itemIds.filter((id) => id !== item) : [...collection.itemIds, item];
  save();
}

function startExtensive() {
  const clock = document.getElementById("extensive-clock");
  const started = Date.now();
  clearInterval(extensiveTimer);
  extensiveTimer = setInterval(() => {
    const seconds = Math.round((Date.now() - started) / 1000);
    if (clock) clock.textContent = `泛看 ${seconds} 秒。这只记在熏听时间里。`;
    if (seconds % 15 === 0) { state.stats.passiveMs += 15000; save(); }
  }, 1000);
}

async function analyzeCefr(id) {
  const piece = loadPiece(id);
  const note = document.getElementById("source-note");
  if (!piece) return;
  if ((piece.lang || "en") === "ko") { if (note) note.textContent = "韩语不使用 CEFR，按 40 音、TOPIK 和日记顺序。"; return; }
  if (note) note.textContent = "正在看这段英语大概是哪个等级…";
  try {
    const text = (piece.lines || []).map((line) => line.text).join(" ");
    const level = parseCefr(await askAI(`Classify this English learner audio transcript as exactly one of A1 A2 B1 B2 C1 C2. Reply with only the level.\n${text}`, 40));
    if (!level) throw new Error("没有得到 A1 到 C2 的等级。");
    const target = state.imports.find((item) => item.id === id);
    if (target) target.cefr = level;
    else state.edits[`${id}-cefr`] = level;
    save();
    if (note) note.textContent = `大约是 ${level}。`;
  } catch (error) {
    if (note) note.textContent = error.message;
  }
}
