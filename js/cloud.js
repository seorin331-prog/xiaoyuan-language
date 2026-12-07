// Cloud login + sync for the learning record (Supabase, email + password
// only). The local record in localStorage is always usable on its own: every
// function in this file fails soft, so an unreachable Supabase, a failed
// login, or a failed sync never breaks local learning — the site keeps
// working on the local record and says so on the 我的 page.
//
// The synced payload is the whole progress object (the same JSON save()
// writes). Sync decisions live in the pure functions below (isEmptyState,
// decideSync, validateEmail, validatePassword, translateAuthError,
// syncStatusText) so they can be unit-tested without network or DOM.
import { importData, normalize, onSave, resetLocalRecord, save, snapshotState, stashBackup, state } from "./store.js";
import { ui } from "./session.js";

// Supabase project xiaoyuan-language. The anon key is public by design: it
// ships in client code and only lets the client talk to Supabase as the
// anonymous role. The data is protected by row level security on
// public.user_progress (each user can only read/write their own row), never
// by this key — never put a service_role key in client code.
export const SUPABASE_URL = "https://uwovcklguqwzvtrxpxed.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV3b3Zja2xndXF3enZ0cnhweGVkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1MTczNTAsImV4cCI6MjExMjA5MzM1MH0.H5nOIM68tZaqWWyflWoF1os53IlaeU8wgZcRUkh2AtM";
const SUPABASE_CLIENT_URL = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.44.4/+esm";
const TABLE = "user_progress";
const PUSH_DEBOUNCE_MS = 2000;

let clientPromise = null;
let currentUser = null;
let pushTimer = 0;
let suppressNextPush = false;
const changeListeners = new Set();

// ---------------------------------------------------------------------------
// Pure helpers (no network, no DOM)
// ---------------------------------------------------------------------------

// True when the record holds no learning at all yet — the case where a fresh
// device should take the cloud copy instead of uploading an empty record.
// A nickname the user changed also counts as content: without it, a
// nickname-only record looks "empty" and a login would pull the cloud row
// (still carrying the default nickname) over the name she just set.
export const DEFAULT_NICKNAME = "小源的同学";

export function isEmptyState(s) {
  if (!s || typeof s !== "object") return true;
  const hasDiary = s.diaryDays && Object.keys(s.diaryDays).length > 0;
  const hasLessons = s.lessons && Object.keys(s.lessons).length > 0;
  const hasWords = (s.words?.ko?.length || 0) + (s.words?.en?.length || 0) > 0;
  const hasCheckins = (s.checkins?.length || 0) > 0;
  const nickname = String(s.user?.nickname || "").trim();
  const hasNickname = nickname !== "" && nickname !== DEFAULT_NICKNAME;
  return !(hasDiary || hasLessons || hasWords || hasCheckins || hasNickname);
}

// Nickname rule for a pull: a nickname the user set on this device must not
// be clobbered by the default one stored in the cloud. When the cloud
// nickname is also non-default, the one changed more recently wins — the
// cloud row's updated_at only says when ANY data was last pushed, not when
// its nickname was set, so a stale cloud name must not beat a nickname she
// just set here. nicknameAt is 0 on rows saved before it existed, so an
// untracked cloud name still wins (the old behaviour) and a freshly set
// local name beats an untracked one. Pure, so it can be unit-tested.
export function mergeNickname(localNick, cloudNick, localNickAt = 0, cloudNickAt = 0) {
  const local = String(localNick || "").trim();
  const cloud = String(cloudNick || "").trim();
  const localSet = local !== "" && local !== DEFAULT_NICKNAME;
  const cloudSet = cloud !== "" && cloud !== DEFAULT_NICKNAME;
  if (localSet && !cloudSet) return local;
  if (localSet && cloudSet && (localNickAt || 0) > (cloudNickAt || 0)) return local;
  if (cloudSet) return cloud;
  return local || DEFAULT_NICKNAME;
}

// Decide what to do with a cloud row. cloudRow is null when the account has
// never synced. The two easy cases: no cloud row uploads the local record
// (a guest's local progress migrates into a brand-new account), an empty
// local record downloads the cloud copy. When BOTH sides have content the
// records are MERGED (a union) — timestamps no longer decide which side
// wins, so a guest's local progress is never wiped by an older or newer
// cloud copy, and neither is the account's other-device progress.
// Returns { action: "push" | "pull" | "merge", reason }.
export function decideSync({ localEmpty, cloudRow }) {
  if (!cloudRow) return { action: "push", reason: "no-cloud-row" };
  if (localEmpty) return { action: "pull", reason: "local-empty" };
  return { action: "merge", reason: "both-have-content" };
}

// --- record merge ---------------------------------------------------------
// Merge two progress records into their union. Pure: neither input is
// mutated and the result is a fresh object. The merge is IDEMPOTENT —
// merging the result with either side again changes nothing — because
// every rule below is a union, a max/min, or an OR:
//   - The local record is the base: this device's settings, device list,
//     local user id and active language win. A cloud row must never
//     overwrite this device's entry.
//   - Learning is a union: diary days and checkins by day/date, lessons
//     by id (step sets unioned, listen counts maxed), words by id
//     (familiarity takes the higher side: streak/wrongCount maxed).
//   - Counters take the MAX, never the sum — a sum would double-count on
//     a second merge of the same records.
//   - Where two edited copies of one thing conflict (a sentence note, an
//     edited transcript, a retell history), the LOCAL copy wins — text
//     cannot be merged, and the choice is documented at the rule.
function maxOf(a, b) {
  return Math.max(Number(a) || 0, Number(b) || 0);
}

function minDate(a, b) {
  if (!a) return b || "";
  if (!b) return a || "";
  return a <= b ? a : b;
}

function unionList(a, b) {
  return [...new Set([...(a || []), ...(b || [])])];
}

// Union of two arrays by a key: items only on one side are kept, items on
// both sides are combined with merge(existing, incoming).
function unionById(a, b, key, merge) {
  const out = new Map();
  for (const item of a || []) if (item) out.set(key(item), item);
  for (const item of b || []) {
    if (!item) continue;
    const k = key(item);
    if (out.has(k)) out.set(k, merge ? merge(out.get(k), item) : out.get(k));
    else out.set(k, item);
  }
  return [...out.values()];
}

// Union of two keyed objects: keys only on one side are kept, shared keys
// are combined with merge(localValue, cloudValue).
function unionMap(a, b, merge) {
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    out[k] = k in out && merge ? merge(out[k], v) : v;
  }
  return out;
}

// Union of two append-only logs (practice / shadowing records, saved
// sentences, collections): identical entries are kept once.
function unionJson(a, b) {
  const seen = new Set();
  const out = [];
  for (const item of [...(a || []), ...(b || [])]) {
    const key = JSON.stringify(item);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

function mergeWord(a, b) {
  const streak = maxOf(a.streak, b.streak);
  const lapses = maxOf(a.lapses, b.lapses);
  const merged = {
    ...a,
    ...b,
    streak,
    wrongCount: maxOf(a.wrongCount, b.wrongCount),
    lapses,
    reviews: maxOf(a.reviews, b.reviews),
    // The most recently reviewed side also supplies the last grade.
    lastReviewed: String(a.lastReviewed || "") >= String(b.lastReviewed || "") ? a.lastReviewed || "" : b.lastReviewed || "",
    lastGrade: String(a.lastReviewed || "") >= String(b.lastReviewed || "") ? a.lastGrade : b.lastGrade,
    learnedDate: minDate(a.learnedDate, b.learnedDate),
    created: minDate(a.created, b.created),
    // Same rule as applyGrade: a word whose streak is 0 was last missed
    // or never graded, so it is unstable; otherwise only repeated lapses
    // keep it unstable.
    unstable: streak === 0 ? true : lapses >= 2,
  };
  // Text fields: the local copy wins when it has content, else the cloud's.
  for (const field of ["pos", "ipa", "meaning", "example", "exampleZh", "sourceSentence", "sourceLesson", "contextMeaning", "collocation", "synonym", "antonym", "bookId"]) {
    if (String(a[field] || "").trim()) merged[field] = a[field];
  }
  return merged;
}

function mergeLesson(a, b) {
  return {
    ...a,
    ...b,
    steps: unionList(a.steps, b.steps),
    replays: maxOf(a.replays, b.replays),
    listens: maxOf(a.listens, b.listens),
    reads: maxOf(a.reads, b.reads),
    gistCorrect: maxOf(a.gistCorrect, b.gistCorrect),
    gistTotal: maxOf(a.gistTotal, b.gistTotal),
    resume: maxOf(a.resume, b.resume),
    segSteps: unionMap(a.segSteps, b.segSteps, (x, y) => unionList(x, y)),
    lineListens: unionMap(a.lineListens, b.lineListens, (x, y) => maxOf(x, y)),
  };
}

function mergePlan(a, b) {
  return {
    ...a,
    ...b,
    daily: a.daily || b.daily,
    targetDate: a.targetDate || b.targetDate,
    nextIndex: maxOf(a.nextIndex, b.nextIndex),
    days: unionMap(a.days, b.days, (x, y) => ({
      learned: Boolean(x.learned || y.learned),
      learnedCount: maxOf(x.learnedCount, y.learnedCount),
      reviewed: Boolean(x.reviewed || y.reviewed),
      reviewedCount: maxOf(x.reviewedCount, y.reviewedCount),
    })),
  };
}

export function mergeRecords(localRaw, cloudRaw) {
  const local = normalize(localRaw && typeof localRaw === "object" ? localRaw : {});
  // A cloud row that is not a version-2 record cannot be merged: treat it
  // as absent, so the local record is uploaded as-is.
  if (!cloudRaw || typeof cloudRaw !== "object" || cloudRaw.version !== 2) return JSON.parse(JSON.stringify(local));
  const cloud = normalize(cloudRaw);
  const out = JSON.parse(JSON.stringify(local));
  // Nickname: the existing rule (a name set on one side wins over the
  // default; when both sides set one, the more recently changed wins).
  const nick = mergeNickname(local.user?.nickname, cloud.user?.nickname, local.user?.nicknameAt || 0, cloud.user?.nicknameAt || 0);
  out.user.nickname = nick;
  out.user.nicknameAt = nick === local.user?.nickname ? local.user?.nicknameAt || 0 : cloud.user?.nicknameAt || 0;
  out.user.createdAt = Math.min(local.user?.createdAt || Date.now(), cloud.user?.createdAt || Date.now());
  // Settings, devices, local user id, active language: local wins (base).
  out.hangul = {
    passed: Boolean(local.hangul?.passed || cloud.hangul?.passed),
    best: maxOf(local.hangul?.best, cloud.hangul?.best),
    attempts: maxOf(local.hangul?.attempts, cloud.hangul?.attempts),
  };
  out.diaryDays = unionMap(local.diaryDays, cloud.diaryDays, (a, b) => {
    const merged = {
      steps: unionList(a.steps, b.steps),
      missed: unionList(a.missed, b.missed),
      revealed: Boolean(a.revealed || b.revealed),
    };
    // completedAt is the day's finished mark (dayDone reads it): keep the
    // earlier completion date, or whichever side has one. When neither
    // side finished the day the key stays absent.
    const completedAt = minDate(a.completedAt, b.completedAt);
    if (completedAt) merged.completedAt = completedAt;
    return merged;
  });
  out.lessons = unionMap(local.lessons, cloud.lessons, mergeLesson);
  for (const lang of ["ko", "en"]) {
    out.words[lang] = unionById(local.words?.[lang], cloud.words?.[lang], (w) => w.id || `${lang}:${String(w.word || "").toLowerCase()}`, mergeWord);
  }
  out.plans = unionMap(local.plans, cloud.plans, mergePlan);
  out.sentences = unionJson(local.sentences, cloud.sentences);
  out.practiceRecords = unionJson(local.practiceRecords, cloud.practiceRecords);
  out.shadowingRecords = unionJson(local.shadowingRecords, cloud.shadowingRecords);
  out.checkins = unionById(local.checkins, cloud.checkins, (c) => c.date, (a) => a);
  for (const key of ["studyMs", "passiveMs", "blindCorrect", "blindTotal", "shadowSum", "shadowN", "vocabReuse"]) {
    out.stats[key] = maxOf(local.stats?.[key], cloud.stats?.[key]);
  }
  out.imports = unionById(local.imports, cloud.imports, (i) => i.id, (a, b) => (a.status === "ready" ? a : b.status === "ready" ? b : a));
  out.collections = unionJson(local.collections, cloud.collections);
  out.playlists = unionById(local.playlists, cloud.playlists, (p) => p.id, (a, b) => ({
    ...a,
    ...b,
    title: a.title || b.title,
    itemIds: unionList(a.itemIds, b.itemIds),
    sleepMin: maxOf(a.sleepMin, b.sleepMin),
  }));
  out.tasks = unionById(local.tasks, cloud.tasks, (t) => t.id, (a) => a);
  out.cafeDone = { ...(local.cafeDone || {}), ...(cloud.cafeDone || {}) };
  // Edited transcripts and grammar guides: two edited copies cannot be
  // merged line by line, so the local copy wins.
  out.edits = unionMap(local.edits, cloud.edits, (a) => a);
  out.grammarGuides = unionMap(local.grammarGuides, cloud.grammarGuides, (a) => a);
  // Listen-flow caches: segmentations prefer the AI split over the local
  // fallback, then the one with more segments; preview words union by
  // word; explanations and notes keep the local copy on conflict.
  out.listenSegs = unionMap(local.listenSegs, cloud.listenSegs, (a, b) => {
    if (a.ai && !b.ai) return a;
    if (b.ai && !a.ai) return b;
    if ((b.segments?.length || 0) > (a.segments?.length || 0)) return b;
    return a;
  });
  out.listenWords = unionMap(local.listenWords, cloud.listenWords, (a, b) => ({
    words: unionById(a.words, b.words, (w) => w.word || JSON.stringify(w), (x) => x),
    at: Math.max(a.at || 0, b.at || 0),
  }));
  out.listenExplain = unionMap(local.listenExplain, cloud.listenExplain, (a) => a);
  // 今日热点词源:按词缓存的 AI 生成结果,本地优先(和 listenExplain 同款)。
  out.newsEtymology = unionMap(local.newsEtymology, cloud.newsEtymology, (a) => a);
  out.listenPhrases = unionMap(local.listenPhrases, cloud.listenPhrases, (a, b) => {
    const merged = {};
    for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
      if (k === "at") merged.at = Math.max(a.at || 0, b.at || 0);
      else if (k === "fallback") merged.fallback = Boolean(a.fallback && b.fallback);
      else if (Array.isArray(a[k]) && Array.isArray(b[k])) merged[k] = unionById(a[k], b[k], (p) => p.text || JSON.stringify(p), (x) => x);
      else merged[k] = a[k] ?? b[k];
    }
    return merged;
  });
  out.listenPhraseExplain = unionMap(local.listenPhraseExplain, cloud.listenPhraseExplain, (a) => a);
  out.listenNotes = unionMap(local.listenNotes, cloud.listenNotes, (a) => a);
  // Favourites and missed lines: a line marked on either side stays
  // marked; the earlier mark time is kept.
  for (const field of ["listenFavs", "listenMissed"]) {
    out[field] = unionMap(local[field], cloud[field], (a, b) => ({ at: (a.at && b.at ? Math.min(a.at, b.at) : a.at || b.at || 0) }));
  }
  // Retell histories are whole conversations from different devices and
  // cannot be interleaved: keep the longer one, local on a tie.
  out.listenRetell = unionMap(local.listenRetell, cloud.listenRetell, (a, b) => ((b.messages?.length || 0) > (a.messages?.length || 0) ? b : a));
  return out;
}

export function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || "").trim());
}

export function validatePassword(password) {
  return String(password || "").length >= 6;
}

const AUTH_ERROR_ZH = [
  ["Invalid login credentials", "邮箱或密码不对，请再试一次。"],
  ["User already registered", "这个邮箱已经注册过了，请直接登录。"],
  ["Password should be at least 6 characters", "密码至少要 6 位。"],
  ["Signup requires a valid password", "密码至少要 6 位。"],
  ["Email rate limit exceeded", "试得太频繁了，请过一会儿再试。"],
  ["Unable to validate email address: invalid format", "邮箱格式不对，请检查一下。"],
  ["Invalid email", "邮箱格式不对，请检查一下。"],
  ["Email not confirmed", "这个邮箱还没验证，请先去邮箱点验证链接再登录。"],
  ["User not found", "找不到这个邮箱，请先注册。"],
  ["Database error", "服务器开小差了，请稍后再试。"],
];

// Supabase returns English errors; the site shows plain Chinese instead.
// Never surface the raw message: database errors read like
// 'insert or update on table "user_progress" violates foreign key …'.
export function translateAuthError(error) {
  const message = String(error?.message || error || "");
  for (const [en, zh] of AUTH_ERROR_ZH) if (message.includes(en)) return zh;
  if (/network|fetch|Failed to fetch|Load failed|offline/i.test(message)) {
    return "网络连不上云端，学习记录还保存在这台设备。";
  }
  return "登录失败，请检查邮箱密码后重试。";
}

// Sync failures (reconcile / debounced push) get their own wording: no
// "登录失败" prefix and no raw database text.
export function translateSyncError(error) {
  const message = String(error?.message || error || "");
  if (/network|fetch|Failed to fetch|Load failed|offline/i.test(message)) {
    return "网络连不上云端，学习记录还保存在这台设备。";
  }
  if (/foreign key|permission denied|row-level security|42501|JWT|expired|invalid token/i.test(message)) {
    return "账号出了点问题，请退出后重新登录，学习记录还保存在这台设备。";
  }
  return "同步失败，学习记录还保存在这台设备，稍后再试。";
}

export function formatSyncTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function syncStatusText(status, lastSyncAt) {
  if (status === "logged-out") return "未登录 · 学习记录只保存在这台设备";
  if (status === "syncing") return "同步中…";
  if (status === "synced") return lastSyncAt ? `已同步 · ${formatSyncTime(lastSyncAt)}` : "已同步";
  if (status === "failed") return "同步失败，已保留本地记录";
  if (status === "offline") return "连不上云端，学习记录还保存在这台设备";
  return "未登录";
}

// ---------------------------------------------------------------------------
// Supabase client (loaded lazily — the app never waits on the CDN to start)
// ---------------------------------------------------------------------------

// Dynamic import on purpose: a static import would make the whole app fail
// to load if the CDN is unreachable. Here a CDN failure just means no cloud.
async function getClient() {
  if (clientPromise) return clientPromise;
  clientPromise = (async () => {
    try {
      const mod = await import(SUPABASE_CLIENT_URL);
      return mod.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: "xy.supabase.auth" },
      });
    } catch {
      return null;
    }
  })();
  return clientPromise;
}

export function isLoggedIn() {
  return Boolean(currentUser);
}

export function onCloudChange(fn) {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}

function emit() {
  for (const fn of [...changeListeners]) {
    try {
      fn();
    } catch {
      /* a UI listener must never break sync */
    }
  }
}

function setCloud(patch) {
  Object.assign(ui.cloud, patch);
  emit();
}

async function fetchCloudRow(client, userId) {
  const { data, error } = await client.from(TABLE).select("data,updated_at").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data || null;
}

async function pushCloudRow(client, userId) {
  const now = new Date().toISOString();
  const { error } = await client.from(TABLE).upsert(
    { user_id: userId, data: snapshotState(), updated_at: now },
    { onConflict: "user_id" },
  );
  if (error) throw error;
  return now;
}

// Reconcile local and cloud records. A pull still replaces the whole local
// record, so the current local record is stashed under the backup key
// first. A merge unions both records and pushes the result back, so both
// sides end up the same. Returns { ok, action } — action is
// "push" | "pull" | "merge".
export async function reconcile() {
  if (!currentUser) return { ok: false, reason: "logged-out" };
  const client = await getClient();
  if (!client) {
    setCloud({ status: "offline", message: "连不上云端，学习记录还保存在这台设备" });
    return { ok: false, reason: "offline" };
  }
  setCloud({ status: "syncing", message: "" });
  try {
    const row = await fetchCloudRow(client, currentUser.id);
    const decision = decideSync({
      localEmpty: isEmptyState(state),
      cloudRow: row,
    });
    if (decision.action === "pull") {
      stashBackup();
      // A pull replaces the whole local record, nickname included. Keep a
      // nickname set on this device when the cloud copy is still the
      // default — otherwise the name she just set reverts on login. The
      // change times decide when both sides set a name: a stale cloud name
      // must not beat one she just set here.
      const localNick = state.user?.nickname || "";
      const localNickAt = state.user?.nicknameAt || 0;
      // importData() saves locally, which would schedule a push of the very
      // data we just pulled — skip that one round.
      suppressNextPush = true;
      importData(row.data);
      const kept = mergeNickname(localNick, state.user?.nickname || "", localNickAt, state.user?.nicknameAt || 0);
      if (kept !== (state.user?.nickname || "")) {
        state.user.nickname = kept;
        if (kept === localNick) state.user.nicknameAt = localNickAt;
        save(); // uploads on the next push, so the cloud learns the name too
      }
      setCloud({ status: "synced", lastSyncAt: Date.now(), message: "" });
    } else if (decision.action === "merge") {
      stashBackup();
      const merged = mergeRecords(state, row.data);
      // importData() saves locally, which would schedule a push of the
      // merged record — skip that one round; the explicit push below
      // uploads the merged record once.
      suppressNextPush = true;
      importData(merged);
      await pushCloudRow(client, currentUser.id);
      setCloud({ status: "synced", lastSyncAt: Date.now(), message: "" });
    } else if (decision.action === "push") {
      await pushCloudRow(client, currentUser.id);
      setCloud({ status: "synced", lastSyncAt: Date.now(), message: "" });
    } else {
      setCloud({ status: "synced", lastSyncAt: ui.cloud.lastSyncAt || Date.now(), message: "" });
    }
    return { ok: true, action: decision.action };
  } catch (error) {
    setCloud({ status: "failed", message: translateSyncError(error) });
    return { ok: false, reason: "failed", error };
  }
}

function schedulePush() {
  if (!currentUser) return;
  if (suppressNextPush) {
    suppressNextPush = false;
    return;
  }
  clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    const client = await getClient();
    if (!client || !currentUser) return;
    setCloud({ status: "syncing" });
    try {
      await pushCloudRow(client, currentUser.id);
      setCloud({ status: "synced", lastSyncAt: Date.now(), message: "" });
    } catch (error) {
      setCloud({ status: "failed", message: translateSyncError(error) });
    }
  }, PUSH_DEBOUNCE_MS);
}

export async function signUpAccount(email, password) {
  const client = await getClient();
  if (!client) return { ok: false, message: "连不上云端，请检查网络后重试。学习记录还保存在这台设备。" };
  const { data, error } = await client.auth.signUp({ email: email.trim(), password });
  if (error) return { ok: false, message: translateAuthError(error) };
  // "Confirm email" is off for this project, so sign-up returns a session
  // and the user is logged in right away.
  currentUser = data.session?.user || data.user || null;
  if (!currentUser) {
    return { ok: false, message: "注册好了，但这次没能自动登录，请再点一次登录。" };
  }
  setCloud({ status: "syncing", email: currentUser.email || email.trim(), message: "" });
  return { ok: true, user: currentUser };
}

export async function signInAccount(email, password) {
  const client = await getClient();
  if (!client) return { ok: false, message: "连不上云端，请检查网络后重试。学习记录还保存在这台设备。" };
  const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  if (error) return { ok: false, message: translateAuthError(error) };
  currentUser = data.session?.user || data.user || null;
  if (!currentUser) return { ok: false, message: "登录失败，请再试一次。" };
  setCloud({ status: "syncing", email: currentUser.email || email.trim(), message: "" });
  return { ok: true, user: currentUser };
}

export async function signOutAccount() {
  const client = await getClient();
  const wasLoggedIn = Boolean(currentUser);
  try {
    await client?.auth.signOut();
  } catch {
    /* local logout still applies even if the sign-out call fails */
  }
  currentUser = null;
  clearTimeout(pushTimer);
  if (wasLoggedIn) {
    // The account's record stays in the cloud; this device keeps nothing
    // of it, so the next account (or guest) on this device starts clean
    // and cannot leak the previous account's progress into another
    // account. resetLocalRecord() saves, which fires the push listener —
    // but currentUser is already null, so schedulePush() returns early
    // and the empty record is never uploaded.
    resetLocalRecord();
  }
  setCloud({ status: "logged-out", email: "", lastSyncAt: 0, message: "" });
  return { ok: true };
}

// Restore a saved session on startup and reconcile once. Never throws and
// never blocks the app: without a session (or without network) the site
// simply stays on the local record.
export async function initCloud() {
  onSave(() => schedulePush());
  let client = null;
  try {
    client = await getClient();
  } catch {
    client = null;
  }
  if (!client) {
    setCloud({ status: "offline", message: "连不上云端，学习记录还保存在这台设备" });
    return;
  }
  try {
    const { data } = await client.auth.getSession();
    const user = data?.session?.user || null;
    if (!user) {
      setCloud({ status: "logged-out", email: "", lastSyncAt: 0, message: "" });
      return;
    }
    currentUser = user;
    setCloud({ status: "syncing", email: user.email || "", message: "" });
    await reconcile();
  } catch {
    setCloud({ status: "offline", message: "连不上云端，学习记录还保存在这台设备" });
  }
}
