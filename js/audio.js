import { apiUrl } from "./api.js";
import { state } from "./store.js";
import { isTtsLatched, latchTts } from "./tts-guard.js";
import { voiceId } from "./voices.js";
import { clip } from "./util.js";

let token = 0;
let current = null;
let hold = false;
let onQuota = () => {};
const cache = new Map();

// 卡拉 OK:读到哪个词的估算,靠播放进度推;timeupdate 到一次就推一次。
let timeupdateHandler = null;
export function setTimeupdateHandler(fn) {
  timeupdateHandler = fn;
}

// 正在播的那路音频的位置。media 是原音频(有时间戳),tts 是合成语音。
export function playbackPosition() {
  if (current && !current.paused) return { kind: "tts", currentTime: current.currentTime, duration: current.duration };
  const media = lessonMedia();
  if (media && !media.paused) return { kind: "media", currentTime: media.currentTime, duration: media.duration };
  return null;
}

// 正在播的那句原文(合成语音才有):跟读高亮拿它对一下,免得单词发音
// 也去亮正文里的词。
let currentText = "";
export function playbackText() {
  return currentText;
}

// 卡拉 OK 的亮词只在播的时候有,停了/播完了就清掉。
function clearWordNow() {
  if (typeof document === "undefined") return;
  document.querySelectorAll(".word-now").forEach((b) => b.classList.remove("word-now"));
}

// 手机上语音要在点的那一下里先解锁:只用一个 Audio 元素,第一次点的时候
// 在手势里放一段无声,之后再播(哪怕是异步取回来的音频)也不会被拦。
let player = null;
let unlocked = false;
const SILENT_WAV = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

function getPlayer() {
  if (!player) {
    player = new Audio();
    player.preservesPitch = true;
    player.mozPreservesPitch = true;
    player.webkitPreservesPitch = true;
  }
  return player;
}

export function unlockAudio() {
  if (unlocked || typeof document === "undefined") return;
  unlocked = true;
  try {
    const a = getPlayer();
    if (!a.src) a.src = SILENT_WAV;
    const p = a.play();
    if (p) p.catch(() => {});
  } catch { /* ignore */ }
}

export function isPlaying() {
  if (current && !current.paused) return true;
  const media = lessonMedia();
  if (media && !media.paused) return true;
  if (globalThis.speechSynthesis?.speaking) return true;
  return false;
}

// 转录页底下那条播放条的主按钮(▶/⏸):播的时候变 ⏸,停了变回 ▶。
// 设回 ▶ 之前先确认没有新的一句已经在播,免得把正在播的状态盖掉。
function syncMainButton(icon) {
  if (typeof document === "undefined") return;
  const btn = document.querySelector(".listen-playerbar .player-main");
  if (!btn) return;
  if (icon === "▶" && isPlaying()) return;
  btn.textContent = icon;
}

export function setQuotaHandler(fn) {
  onQuota = fn;
}

function lessonMedia() {
  if (typeof document === "undefined") return null;
  return document.getElementById("media");
}

export function stopAudio() {
  hold = false;
  token += 1;
  if (current) {
    current.pause();
    current = null;
  }
  const media = lessonMedia();
  if (media && !media.paused) media.pause();
  if (globalThis.speechSynthesis) speechSynthesis.cancel();
  currentText = "";
  syncMainButton("▶");
  clearWordNow();
}

export function togglePause() {
  hold = !hold;
  const nodes = [current, lessonMedia()].filter(Boolean);
  if (hold) {
    nodes.forEach((node) => { try { node.pause(); } catch { /* ignore */ } });
    if (globalThis.speechSynthesis?.speaking) speechSynthesis.pause();
  } else {
    nodes.forEach((node) => { try { node.play(); } catch { /* ignore */ } });
    if (globalThis.speechSynthesis?.paused) speechSynthesis.resume();
  }
  return hold;
}

export function playbackPaused() {
  return hold;
}

export function setRate(rate) {
  if (!current) return;
  current.playbackRate = Number(rate) || 1;
  current.preservesPitch = true;
}

export async function speak(text, lang = "en", rate = 1) {
  stopAudio();
  return speakRaw(text, lang, rate, token);
}

export async function speakSequence(lines, lang, rate, onIndex, from = 0) {
  stopAudio();
  const my = token;
  for (let i = from; i < lines.length; i++) {
    if (my !== token) return { stopped: true };
    onIndex?.(i);
    const result = await speakRaw(lines[i], lang, rate, my);
    if (result?.quota) return result;
    if (my !== token) return { stopped: true };
  }
  return { played: true };
}

async function speakRaw(text, lang, rate, my) {
  unlockAudio();
  const clean = clip(String(text || "").replace(/<[^>]+>/g, " "), 800);
  if (!clean) return { played: false };
  const box = globalThis.localStorage;
  if (isTtsLatched(box)) {
    onQuota();
    return { played: false, quota: true };
  }
  try {
    const url = await cachedUrl(clean, lang);
    if (my !== token) return { played: false, stopped: true };
    currentText = clean;
    await playUrl(url, rate, my);
    return { played: true };
  } catch (error) {
    currentText = "";
    if (error?.quota || isTtsLatched(box)) {
      onQuota();
      return { played: false, quota: true };
    }
    if (my !== token) return { played: false, stopped: true };
    await browserSpeak(clean, lang, rate, my);
    return { played: true, fallback: true };
  }
}

async function cachedUrl(text, lang) {
  const speaker = voiceId(state.settings, lang === "zh" ? "zh" : lang);
  const key = `${lang}|${speaker}|${text}`;
  if (cache.has(key)) return cache.get(key);
  const response = await fetch(apiUrl("/api/tts"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, lang: lang === "ko" ? "ko" : lang === "zh" ? "zh" : "en", speaker }),
  });
  const type = response.headers.get("content-type") || "";
  if (type.includes("application/json") || !response.ok) {
    let data = {};
    try { data = await response.json(); } catch { data = {}; }
    if (data.error === "quota_exhausted" || response.status === 402) {
      latchTts(globalThis.localStorage);
      const error = new Error("quota");
      error.quota = true;
      throw error;
    }
    throw new Error(data.error || "tts");
  }
  const blob = await response.blob();
  if (!blob.size) throw new Error("empty");
  const url = URL.createObjectURL(blob);
  cache.set(key, url);
  if (cache.size > 40) {
    const first = cache.keys().next().value;
    URL.revokeObjectURL(cache.get(first));
    cache.delete(first);
  }
  return url;
}

function playUrl(url, rate, my) {
  return new Promise((resolve, reject) => {
    if (my !== token) { resolve(); return; }
    const audio = getPlayer();
    audio.src = url;
    current = audio;
    audio.playbackRate = Number(rate) || 1;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (current === audio) current = null;
      currentText = "";
      syncMainButton("▶");
      clearWordNow();
      resolve();
    };
    audio.onended = finish;
    audio.ontimeupdate = () => { timeupdateHandler?.(); };
    audio.onpause = () => {
      if (hold && my === token && !audio.ended) return;
      if (my !== token || audio.ended || audio.currentTime > 0.05) finish();
    };
    audio.onerror = () => { if (!settled) { settled = true; reject(new Error("播放失败")); } };
    audio.play().then(() => syncMainButton("⏸")).catch((error) => { if (!settled) { settled = true; reject(error); } });
  });
}

export async function loopSpeak(text, lang, rate, shouldContinue) {
  stopAudio();
  const my = token;
  while (shouldContinue() && my === token) {
    await speakRaw(text, lang, rate, my);
    if (my !== token) return;
  }
}

function browserSpeak(text, lang, rate, my) {
  return new Promise((resolve) => {
    if (!globalThis.speechSynthesis || my !== token) { resolve(); return; }
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === "ko" ? "ko-KR" : lang === "zh" ? "zh-CN" : "en-US";
    utter.rate = Math.max(0.7, Math.min(Number(rate) || 1, 1.3));
    const timer = setTimeout(() => { try { speechSynthesis.cancel(); } catch { /* ignore */ } currentText = ""; resolve(); }, Math.min(8000, 700 + text.length * 70));
    const done = () => { clearTimeout(timer); currentText = ""; syncMainButton("▶"); resolve(); };
    utter.onend = done;
    utter.onerror = done;
    currentText = text;
    speechSynthesis.speak(utter);
    syncMainButton("⏸");
  });
}
