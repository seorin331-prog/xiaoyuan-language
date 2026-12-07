import { dayKey } from "./util.js";
import { applyGrade } from "./progress.js";
import { VOICES } from "./voices.js";

export const STORAGE_KEY = "xy.v2";
// Last-modified timestamp of the local record (ms since epoch). Written on
// every save() so cloud sync can compare local vs cloud freshness.
export const MTIME_KEY = "xy.v2.mtime";
// One-slot backup of the local record, written just before cloud data
// overwrites local data, so a bad pull can be recovered from a file export.
export const BACKUP_KEY = "xy.v2.cloud-backup";

const KEY = STORAGE_KEY;

function blank() {
  return {
    version: 2,
    user: {
      id: "",
      nickname: "小源的同学",
      nicknameAt: 0,
      createdAt: Date.now(),
      localSession: true,
      providers: {
        apple: { status: "not_connected" },
        google: { status: "not_connected" },
        wechat: { status: "not_connected" },
        phone: { status: "not_connected" },
      },
    },
    devices: [],
    settings: {
      uiLang: "zh",
      nativeLang: "zh",
      learningLangs: ["ko", "en"],
      view: "list",
      voices: {
        ko: { id: VOICES.ko[0].id, favorite: true },
        en: { id: VOICES.en[0].id, favorite: true },
        zh: { id: VOICES.zh[0].id, favorite: true },
      },
      shadowIntroSeen: false,
      // 字幕设置(听点点式):原文/翻译各是 显示 | 单击显示 | 不显示;
      // 翻译与解释语言,目前只有简体中文。
      captions: "show",
      captionsZh: "show",
      explainLang: "zh-CN",
    },
    activeLang: "ko",
    hangul: { passed: false, best: 0, attempts: 0 },
    diaryDays: {},
    lessons: {},
    words: { ko: [], en: [] },
    plans: {},
    sentences: [],
    practiceRecords: [],
    shadowingRecords: [],
    checkins: [],
    stats: { studyMs: 0, passiveMs: 0, blindCorrect: 0, blindTotal: 0, shadowSum: 0, shadowN: 0, vocabReuse: 0 },
    imports: [],
    collections: [],
    subscriptions: [],
    playlists: [{ id: "passive-main", title: "今天的熏听", itemIds: [], sleepMin: 0 }],
    tasks: [],
    cafeDone: {},
    edits: {},
    grammarGuides: {},
    // 听点点式听力:按材料分的段、预习词、句子讲解、笔记/收藏、复述记录。
    listenSegs: {},
    listenWords: {},
    listenExplain: {},
    // 今日热点词源缓存:词 → {type: loan|sino|native, source},AI 生成
    // 后按词存,下次点词直接显示,不用再问 AI。
    newsEtymology: {},
    // 词组画线:每段材料每句最多 3 个重点短语(原文+中文意思),AI 一次挑完按段存。
    listenPhrases: {},
    // 画线短语点开后的 AI 讲解,按“短语 + 所在句子”存,同一短语在不同句里各讲各的。
    listenPhraseExplain: {},
    listenNotes: {},
    listenFavs: {},
    listenMissed: {},
    listenRetell: {},
  };
}

function storage() {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export const state = load();

function load() {
  const box = storage();
  let saved = null;
  try {
    saved = JSON.parse(box?.getItem(KEY) || "null");
  } catch {
    saved = null;
  }
  const next = normalize(saved && saved.version === 2 ? saved : blank());
  migrateLegacy(next, box);
  ensureDevice(next, box);
  if (!next.user.id) next.user.id = `user-${Math.random().toString(36).slice(2, 10)}`;
  return next;
}

export function normalize(raw) {
  const base = blank();
  const next = { ...base, ...raw };
  next.user = { ...base.user, ...(raw.user || {}) };
  next.user.providers = { ...base.user.providers, ...(raw.user?.providers || {}) };
  next.settings = { ...base.settings, ...(raw.settings || {}) };
  next.settings.voices = { ...base.settings.voices, ...(raw.settings?.voices || {}) };
  next.hangul = { ...base.hangul, ...(raw.hangul || {}) };
  next.words = { ko: raw.words?.ko || [], en: raw.words?.en || [] };
  // Due dates were deleted: old records carry due / interval fields that
  // are stripped on load (same pattern as the subscriptions purge).
  for (const lang of ["ko", "en"]) {
    for (const word of next.words[lang]) {
      delete word.due;
      delete word.intervalIndex;
      delete word.intervalDays;
    }
  }
  next.plans = raw.plans || {};
  next.stats = { ...base.stats, ...(raw.stats || {}) };
  next.diaryDays = raw.diaryDays || {};
  next.lessons = raw.lessons || {};
  // 预习生词 step was deleted: old lesson step indices shift down by one
  // (1 盲听 -> 0, 2 精听 -> 1, 3 跟读 -> 2) and old step 0 (预习) is
  // dropped, so existing credit for the other steps is kept. Guarded by a
  // flag so the shift runs exactly once.
  if (!raw.listenStepsV3) {
    for (const lesson of Object.values(next.lessons)) {
      if (!lesson || !Array.isArray(lesson.steps)) continue;
      lesson.steps = [...new Set(lesson.steps.map((step) => step - 1).filter((step) => step >= 0 && step <= 2))];
    }
    next.listenStepsV3 = true;
  }
  next.sentences = raw.sentences || [];
  next.practiceRecords = raw.practiceRecords || [];
  next.shadowingRecords = raw.shadowingRecords || [];
  next.checkins = raw.checkins || [];
  // Only successfully fetched files are kept: failed or not-connected
  // imports (e.g. a link that could not be fetched) are dropped.
  next.imports = (raw.imports || []).filter((item) => item.status !== "not_connected" && item.status !== "failed");
  next.collections = raw.collections || [];
  // Subscriptions were deleted: old records are dropped on load.
  next.subscriptions = [];
  next.playlists = raw.playlists?.length ? raw.playlists : base.playlists;
  next.tasks = raw.tasks || [];
  next.cafeDone = raw.cafeDone || {};
  next.edits = raw.edits || {};
  next.grammarGuides = raw.grammarGuides || {};
  // 听力改成四步(预习/盲听/精听/跟读):旧的三步记号整体 +1
  // (0 盲听 -> 1, 1 精听 -> 2, 2 跟读 -> 3),只跑一次。
  // 以前已经练完的课保持练完:预习是新加的步,旧的完成课直接算上它,
  // 免得练完的记录掉回 3/4。预习卡片随时能点开看。
  if (!raw.listenFlowV1) {
    for (const lesson of Object.values(next.lessons)) {
      if (!lesson || !Array.isArray(lesson.steps)) continue;
      const wasComplete = [0, 1, 2].every((step) => lesson.steps.includes(step));
      lesson.steps = [...new Set(lesson.steps.map((step) => Math.min(step + 1, 3)))];
      if (wasComplete) lesson.steps = [0, 1, 2, 3];
    }
    next.listenFlowV1 = true;
  }
  next.listenSegs = raw.listenSegs || {};
  next.listenWords = raw.listenWords || {};
  next.listenExplain = raw.listenExplain || {};
  next.newsEtymology = raw.newsEtymology || {};
  next.listenPhrases = raw.listenPhrases || {};
  next.listenPhraseExplain = raw.listenPhraseExplain || {};
  next.listenNotes = raw.listenNotes || {};
  next.listenFavs = raw.listenFavs || {};
  next.listenMissed = raw.listenMissed || {};
  next.listenRetell = raw.listenRetell || {};
  next.devices = raw.devices || [];
  if (next.activeLang !== "en" && next.activeLang !== "ko") next.activeLang = "ko";
  if (!["zh", "en", "ko"].includes(next.settings.uiLang)) next.settings.uiLang = "zh";
  return next;
}

function migrateLegacy(next, box) {
  if (!box || next.migratedLegacy) return;
  try {
    const old = JSON.parse(box.getItem("xyStudy") || "null");
    if (!old) return;
    for (const lang of ["ko", "en"]) {
      for (const word of old.words?.[lang] || []) {
        if (!next.words[lang].some((item) => item.word === word.word)) {
          next.words[lang].push({
            id: `${lang}:${String(word.word).toLowerCase()}`,
            word: word.word,
            lang,
            pos: word.pos || "",
            ipa: "",
            meaning: word.meaning || "",
            example: word.example || "",
            exampleZh: "",
            sourceSentence: word.example || "",
            sourceLesson: word.source || "",
            created: word.created || dayKey(),
            lapses: 0,
            unstable: false,
          });
        }
      }
    }
    if (old.ko?.soundPassed) next.hangul.passed = true;
    next.migratedLegacy = true;
  } catch {
    /* ignore broken legacy data */
  }
}

function deviceName() {
  const ua = globalThis.navigator?.userAgent || "";
  if (/Mobile|Android|iPhone/i.test(ua)) return "手机浏览器";
  return "桌面浏览器";
}

function ensureDevice(next, box) {
  if (!box) return;
  let id = box.getItem("xy.device");
  if (!id) {
    id = `dev-${Math.random().toString(36).slice(2, 10)}`;
    box.setItem("xy.device", id);
  }
  const found = next.devices.find((device) => device.id === id);
  if (found) found.lastSeen = Date.now();
  else next.devices.push({ id, name: deviceName(), primary: next.devices.length === 0, lastSeen: Date.now() });
  if (!next.devices.some((device) => device.primary) && next.devices[0]) next.devices[0].primary = true;
  next.user.currentDeviceId = id;
}

// The exact payload save() writes: a deep copy of the state with
// non-serializable upload references stripped. Cloud sync sends this same
// shape, so local and cloud records stay interchangeable.
export function snapshotState(source = state) {
  const copy = JSON.parse(JSON.stringify(source));
  for (const item of copy.imports || []) delete item.blobUrl;
  return copy;
}

// Listeners run after every successful local save. Cloud sync registers one
// here (debounced push); a listener throwing must never break local saving.
const saveListeners = new Set();
export function onSave(fn) {
  saveListeners.add(fn);
  return () => saveListeners.delete(fn);
}

export function save() {
  const box = storage();
  if (!box) return;
  box.setItem(KEY, JSON.stringify(snapshotState()));
  try {
    box.setItem(MTIME_KEY, String(Date.now()));
  } catch {
    /* a full or blocked store must not break saving the record itself */
  }
  for (const fn of [...saveListeners]) {
    try {
      fn();
    } catch {
      /* see onSave */
    }
  }
}

// ms timestamp of the last local save, or 0 when the record predates the
// timestamp key (older installs) or nothing was ever saved.
export function localUpdatedAt() {
  const box = storage();
  if (!box) return 0;
  const raw = Number(box.getItem(MTIME_KEY) || 0);
  return Number.isFinite(raw) ? raw : 0;
}

// Stash the current local record under BACKUP_KEY before cloud data replaces
// it. Returns false when there is nothing to stash or storage is unavailable.
export function stashBackup() {
  const box = storage();
  if (!box) return false;
  try {
    box.setItem(BACKUP_KEY, JSON.stringify({ at: Date.now(), raw: box.getItem(KEY) || "" }));
    return true;
  } catch {
    return false;
  }
}

export function currentDevice() {
  return state.devices.find((device) => device.id === state.user.currentDeviceId) || state.devices[0];
}

export function setPrimary(id) {
  state.devices.forEach((device) => { device.primary = device.id === id; });
  save();
}

export function removeDevice(id) {
  if (id === state.user.currentDeviceId) return false;
  state.devices = state.devices.filter((device) => device.id !== id);
  if (!state.devices.some((device) => device.primary) && state.devices[0]) state.devices[0].primary = true;
  save();
  return true;
}

export function diaryProgress(day) {
  if (!state.diaryDays[day]) state.diaryDays[day] = { steps: [], missed: [], revealed: false };
  return state.diaryDays[day];
}

export function lessonProgress(id) {
  if (!state.lessons[id]) state.lessons[id] = { steps: [], replays: 0, listens: 0, reads: 0, gistCorrect: 0, gistTotal: 0, resume: 0 };
  const prog = state.lessons[id];
  if (!prog.segSteps) prog.segSteps = {};
  if (!prog.lineListens) prog.lineListens = {};
  return prog;
}

export function markStep(list, step) {
  if (!list.includes(step)) list.push(step);
}

export function addWord(entry) {
  const lang = entry.lang === "en" ? "en" : "ko";
  const word = String(entry.word || "").trim();
  if (!word) return null;
  const id = `${lang}:${word.toLowerCase()}`;
  const list = state.words[lang];
  if (list.some((item) => item.id === id)) return list.find((item) => item.id === id);
  const item = {
    id,
    word,
    lang,
    pos: entry.pos || "",
    ipa: entry.ipa || entry.rom || "",
    meaning: entry.meaning || entry.zh || "",
    example: entry.example || "",
    exampleZh: entry.exampleZh || "",
    sourceSentence: entry.sourceSentence || entry.example || "",
    sourceLesson: entry.sourceLesson || "",
    contextMeaning: entry.contextMeaning || "",
    collocation: entry.collocation || "",
    synonym: entry.synonym || "",
    antonym: entry.antonym || "",
    created: dayKey(),
    learnedDate: entry.learnedDate || dayKey(),
    lastReviewed: entry.lastReviewed || "",
    bookId: entry.bookId || "",
    streak: entry.streak || 0,
    wrongCount: entry.wrongCount || 0,
    lapses: 0,
    unstable: true,
    reviews: 0,
  };
  list.unshift(item);
  save();
  return item;
}

export function gradeWord(id, grade) {
  for (const lang of ["ko", "en"]) {
    const index = state.words[lang].findIndex((word) => word.id === id);
    if (index >= 0) {
      state.words[lang][index] = applyGrade(state.words[lang][index], grade, dayKey());
      save();
      return state.words[lang][index];
    }
  }
  return null;
}

export function findStoredWord(lang, word) {
  const key = String(word || "").toLowerCase();
  return (state.words[lang] || []).find((item) => item.word.toLowerCase() === key) || null;
}

export function hasWord(lang, word) {
  return Boolean(findStoredWord(lang, word));
}

export function removeWord(lang, word) {
  const key = String(word || "").toLowerCase();
  state.words[lang] = (state.words[lang] || []).filter((item) => item.word.toLowerCase() !== key);
  save();
}

export function checkIn(source) {
  const date = dayKey();
  if (!state.checkins.some((item) => item.date === date)) state.checkins.push({ date, source, lang: state.activeLang });
  save();
}

export function addShadow(record) {
  state.shadowingRecords.unshift({ ...record, at: Date.now() });
  state.stats.shadowSum += record.pronunciation || 0;
  state.stats.shadowN += 1;
  save();
}

export function addPractice(record) {
  state.practiceRecords.unshift({ ...record, at: Date.now() });
  if (record.ok) {
    const list = state.words[record.lang] || [];
    if (list.some((word) => word.word === record.word)) state.stats.vocabReuse += 1;
  }
  save();
}

export function scheduleBare(item) {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const key = dayKey(date);
  const id = `bare-${item.id}-${key}`;
  if (state.tasks.some((task) => task.id === id)) return;
  state.tasks.push({ id, date: key, lang: item.lang, title: `无字幕再听 · ${item.title}`, href: `#/listen/${item.id}?bare=1`, kind: "bare" });
  save();
}

export function exportData() {
  return JSON.stringify({ ...state, exportedAt: Date.now() }, null, 2);
}

export function importData(raw) {
  const incoming = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!incoming || typeof incoming !== "object" || incoming.version !== 2) throw new Error("这不是小源语言的进度文件。");
  const merged = normalize(incoming);
  const mine = currentDevice();
  if (mine && !merged.devices.some((device) => device.id === mine.id)) merged.devices.push({ ...mine, lastSeen: Date.now(), primary: false });
  Object.assign(state, merged);
  ensureDevice(state, storage());
  save();
}

// Wipe the local record back to a fresh guest record. Used on logout: the
// account's record stays in the cloud, this device keeps nothing of it, so
// the next account (or guest) on this device starts clean. Only call this
// after the cloud session is gone: save() fires the onSave listeners, and
// the cloud push listener returns early while logged out, so the empty
// record is never uploaded.
export function resetLocalRecord() {
  Object.assign(state, blank());
  const box = storage();
  ensureDevice(state, box);
  if (!state.user.id) state.user.id = `user-${Math.random().toString(36).slice(2, 10)}`;
  save();
}
