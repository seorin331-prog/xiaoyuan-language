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
    await playUrl(url, rate, my);
    return { played: true };
  } catch (error) {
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
    const audio = new Audio(url);
    current = audio;
    audio.preservesPitch = true;
    audio.mozPreservesPitch = true;
    audio.webkitPreservesPitch = true;
    audio.playbackRate = Number(rate) || 1;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (current === audio) current = null;
      resolve();
    };
    audio.onended = finish;
    audio.onpause = () => {
      if (hold && my === token && !audio.ended) return;
      if (my !== token || audio.ended || audio.currentTime > 0.05) finish();
    };
    audio.onerror = () => { if (!settled) { settled = true; reject(new Error("播放失败")); } };
    audio.play().catch((error) => { if (!settled) { settled = true; reject(error); } });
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
    const timer = setTimeout(() => { try { speechSynthesis.cancel(); } catch { /* ignore */ } resolve(); }, Math.min(8000, 700 + text.length * 70));
    const done = () => { clearTimeout(timer); resolve(); };
    utter.onend = done;
    utter.onerror = done;
    speechSynthesis.speak(utter);
  });
}
