import { speak, stopAudio } from "./audio.js";
import { scoreUtterance } from "./util.js";

const tips = {
  en: "英语跟读先抓连读、弱读和重音。落后大约半拍再开口，模仿声音和节奏，不必抢在原句前面。",
  ko: "韩语跟读注意连音、收音，以及这句话是对店员、朋友还是长辈。落后大约半拍，口型和收音一起模仿。",
};

export function shadowIntro(lang) {
  return `${tips[lang] || tips.en} 第一次会请求麦克风。如果拒绝，可以在浏览器地址栏的锁定图标里允许麦克风，也可以先把听到的句子打出来对照。`;
}

export async function ensureMic() {
  if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: "unsupported" };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error?.name || "denied" };
  }
}

export function denialText(reason) {
  if (reason === "unsupported") return "这个浏览器不能录音。请改用电脑上的 Chrome 或 Edge，或先把句子打出来对照。";
  return "麦克风被拒绝了。请点地址栏旁的锁定或设置图标，把麦克风改为允许，然后刷新。在允许之前，可以把你跟读的句子打在下面，一样能看到逐词对错。";
}

export async function runShadow({ text, lang, rate = 1, mode = "lag" }) {
  const clip = mode === "short" ? text.split(/\s+/).slice(0, 4).join(" ") : text;
  const speed = mode === "slow" ? Math.min(rate, 0.8) : rate;
  if (mode === "rhythm") {
    await speak(clip, lang, 0.75);
    return { phase: "rhythm", text: clip };
  }
  if (mode === "repeat") {
    await speak(clip, lang, speed);
    return { phase: "heard", text: clip };
  }
  const heard = speak(clip, lang, speed);
  const delay = speed < 0.9 ? 320 : 180;
  await wait(delay);
  const started = Date.now();
  const said = await recognize(lang, 7000);
  const seconds = (Date.now() - started) / 1000;
  await heard;
  return { phase: "said", text: clip, said, seconds };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function recognize(lang, ms) {
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!Recognition) return Promise.reject(new Error("这个浏览器没有语音识别。请把跟读的句子打出来。"));
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const rec = new Recognition();
    rec.lang = lang === "ko" ? "ko-KR" : "en-US";
    rec.interimResults = false;
    rec.onresult = (event) => finish(resolve, event.results[0][0].transcript || "");
    rec.onerror = (event) => finish(reject, new Error(event.error === "not-allowed" ? "麦克风被拒绝了。" : "没有听清，请再试一次，或改用键盘。"));
    const timer = setTimeout(() => {
      try { rec.stop(); } catch { /* already stopped */ }
      finish(reject, new Error("没有听清，请再试一次，或改用键盘。"));
    }, ms);
    try { rec.start(); } catch (error) { finish(reject, error); }
  });
}

// 复述语音对话用的语音识别:和跟读同一套,只是超时更长,供复述调用。
export function recognizeSpeech(lang, ms = 15000) {
  return recognize(lang, ms);
}

export function renderScore(expected, said, seconds = 0) {
  const score = scoreUtterance(expected, said, { seconds });
  const pills = score.words.map((word) => `<span class="pill ${word.status}">${word.text} · ${label(word.status)}${word.heard ? `（听到 ${word.heard}）` : ""}</span>`).join(" ");
  const hard = score.words.filter((word) => word.status === "omitted" || word.status === "wrong").map((word) => word.text);
  const html = `<div class="score-board"><p>发音 <b data-score="pronunciation">${score.pronunciation}</b></p><p>流利 <b data-score="fluency">${score.fluency}</b></p></div><p>识别到：${said || "（空）"}</p><div class="pills">${pills || "<span class='muted'>没有对上词。</span>"}</div>`;
  return { score, hard, html };
}

function label(status) {
  if (status === "correct") return "正确";
  if (status === "extra") return "多余";
  if (status === "omitted") return "漏读";
  return "读错";
}

export function stopShadow() {
  stopAudio();
}
