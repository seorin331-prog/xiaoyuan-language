import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { transcribeSpeech } from "../js/api.js";
import sttHandler from "../api/stt.js";
import { catalog } from "../content/index.js";
import { render } from "../js/views.js";
import { ui } from "../js/session.js";
import { exportData, importData, state } from "../js/store.js";

// 复述只要语音:聊天模式整个模块删掉;手机上浏览器自带语音识别不可用或
// 失败时,改录音 + 服务端转文字(/api/stt,火山录音文件识别2.0);圆圈里的 🎙
// 换成可爱的小话筒。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};
const lessonId = catalog.lessons[0].id;
const dispatchSrc = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
const shadowSrc = readFileSync(new URL("../js/shadow.js", import.meta.url), "utf8");
const sessionSrc = readFileSync(new URL("../js/session.js", import.meta.url), "utf8");
const viewsSrc = readFileSync(new URL("../js/views.js", import.meta.url), "utf8");

test("retell tab is voice-only: no chat mode picker, no chat input", () => {
  const before = exportData();
  const prevRetell = ui.retell;
  try {
    state.lessons[lessonId] = { steps: [], replays: 0 };
    const html = render(route(`#/listen/${lessonId}/retell`));
    assert.doesNotMatch(html, /retell-mode/);
    assert.doesNotMatch(html, /聊天模式/);
    assert.doesNotMatch(html, /语音对话/);
    assert.doesNotMatch(html, /retell-input/);
    assert.doesNotMatch(html, /retell-send/);
    assert.doesNotMatch(html, /已帮你切到聊天模式/);
    // 圆圈里是可爱的 SVG 小话筒,不是 🎙 表情;开场白和对话记录还在。
    assert.match(html, /class="retell-orb/);
    assert.match(html, /<svg[^>]*viewBox="0 0 64 64"/);
    assert.doesNotMatch(html, /🎙/);
    assert.match(html, /先说一件你还记得的/);
    assert.match(html, /正在复述第 1 段/);
    assert.match(html, /chat-list/);
    assert.match(html, /点一下圆圈开始说/);
  } finally {
    ui.retell = prevRetell;
    importData(before);
  }
});

test("dispatch has no chat mode; retellTalk falls back to recording + server STT", () => {
  assert.doesNotMatch(dispatchSrc, /retell-mode/);
  assert.doesNotMatch(dispatchSrc, /retellSendChat/);
  assert.doesNotMatch(dispatchSrc, /switchRetellMode/);
  assert.doesNotMatch(dispatchSrc, /已帮你切到聊天模式/);
  assert.doesNotMatch(dispatchSrc, /retell-input/);
  assert.match(dispatchSrc, /transcribeSpeech\(blob, lang\)/);
  assert.match(dispatchSrc, /startRetellRecording/);
  assert.match(dispatchSrc, /stopRetellRecording/);
  // 转文字中的状态文案在复述页上。
  assert.match(viewsSrc, /正在转文字/);
  // 复述里不再提键盘。
  assert.doesNotMatch(dispatchSrc, /或改用键盘/);
});

test("shadowing voice flow is untouched (keeps its own messages)", () => {
  assert.match(shadowSrc, /export function recognizeSpeech/);
  assert.match(shadowSrc, /export async function runShadow/);
  // 跟读那边的“或改用键盘”提示原样保留,只改复述。
  assert.match(shadowSrc, /或改用键盘/);
});

test("session default retell state drops mode, adds transcribing/recording", () => {
  assert.doesNotMatch(sessionSrc, /retell: \{[^}]*mode:/);
  assert.match(sessionSrc, /retell: \{[^}]*transcribing: false, recording: null, recordTimer: null[^}]*\}/);
});

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: "",
    setHeader(k, v) { this.headers[k] = v; },
    end(payload) { this.body = payload; },
  };
}

function mockReq(body) {
  return { method: "POST", headers: { origin: "https://xiaoyuan-language.vercel.app" }, body };
}

function withSttCreds() {
  const prev = { app: process.env.ARK_STT_APP_KEY, access: process.env.ARK_STT_ACCESS_KEY };
  process.env["ARK_STT_APP_KEY"] = "test-app-id";
  process.env["ARK_STT_ACCESS_KEY"] = "test-access-token";
  return () => {
    if (prev.app === undefined) delete process.env.ARK_STT_APP_KEY; else process.env.ARK_STT_APP_KEY = prev.app;
    if (prev.access === undefined) delete process.env.ARK_STT_ACCESS_KEY; else process.env.ARK_STT_ACCESS_KEY = prev.access;
  };
}

const SUBMIT_URL = "https://openspeech.bytedance.com/api/v3/auc/bigmodel/submit";
const QUERY_URL = "https://openspeech.bytedance.com/api/v3/auc/bigmodel/query";
const statusHeaders = (code) => ({ get: (name) => (name.toLowerCase() === "x-api-status-code" ? code : null) });

test("api/stt returns transcribed text via standard 2.0 submit+query", async () => {
  const restoreCreds = withSttCreds();
  const prevFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    if (url === SUBMIT_URL) {
      return { ok: true, status: 200, headers: statusHeaders("20000000"), json: async () => ({}) };
    }
    return {
      ok: true,
      status: 200,
      headers: statusHeaders("20000000"),
      json: async () => ({ result: { text: "hello everyone" } }),
    };
  };
  try {
    const res = mockRes();
    await sttHandler(mockReq({ audio: "AQID", lang: "en" }), res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(JSON.parse(res.body), { text: "hello everyone" });
    assert.equal(calls.length, 2);
    const [submit, query] = calls;
    assert.equal(submit.url, SUBMIT_URL);
    assert.equal(query.url, QUERY_URL);
    // 应用凭证 + 2.0 资源,不走语音 API Key。
    assert.equal(submit.opts.headers["X-Api-App-Key"], "test-app-id");
    assert.equal(submit.opts.headers["X-Api-Access-Key"], "test-access-token");
    assert.equal(submit.opts.headers["X-Api-Resource-Id"], "volc.seedasr.auc");
    assert.equal("X-Api-Key" in submit.opts.headers, false);
    assert.equal(submit.opts.headers["X-Api-Sequence"], "-1");
    // 提交和查询用同一个任务 ID。
    assert.match(submit.opts.headers["X-Api-Request-Id"], /^[0-9a-f-]{36}$/);
    assert.equal(query.opts.headers["X-Api-Request-Id"], submit.opts.headers["X-Api-Request-Id"]);
    const sent = JSON.parse(submit.opts.body);
    assert.equal(sent.audio.data, "AQID");
    assert.equal(sent.request.model_name, "bigmodel");
    assert.equal(sent.audio.language, "en-US");
  } finally {
    globalThis.fetch = prevFetch;
    restoreCreds();
  }
});

test("api/stt polls query until the task finishes; webm maps to ogg/opus", async () => {
  const restoreCreds = withSttCreds();
  const prevFetch = globalThis.fetch;
  const calls = [];
  let queries = 0;
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    if (url === SUBMIT_URL) {
      return { ok: true, status: 200, headers: statusHeaders("20000000"), json: async () => ({}) };
    }
    queries += 1;
    if (queries === 1) {
      return { ok: true, status: 200, headers: statusHeaders("20000001"), json: async () => ({}) };
    }
    return {
      ok: true,
      status: 200,
      headers: statusHeaders("20000000"),
      json: async () => ({ result: { text: "안녕하세요" } }),
    };
  };
  try {
    const res = mockRes();
    // GkXfow== 是 webm 魔数 1A45DFA3 的 base64。
    await sttHandler(mockReq({ audio: "GkXfow==", lang: "ko" }), res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(JSON.parse(res.body), { text: "안녕하세요" });
    assert.equal(queries, 2);
    const sent = JSON.parse(calls[0].opts.body);
    assert.equal(sent.audio.format, "ogg");
    assert.equal(sent.audio.codec, "opus");
    assert.equal(sent.audio.language, "ko-KR");
  } finally {
    globalThis.fetch = prevFetch;
    restoreCreds();
  }
});

test("api/stt treats silent audio (20000003) as empty text", async () => {
  const restoreCreds = withSttCreds();
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url === SUBMIT_URL) {
      return { ok: true, status: 200, headers: statusHeaders("20000000"), json: async () => ({}) };
    }
    return {
      ok: true,
      status: 200,
      headers: statusHeaders("20000003"),
      json: async () => ({ result: { text: "" } }),
    };
  };
  try {
    const res = mockRes();
    await sttHandler(mockReq({ audio: "AQID", lang: "ko" }), res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(JSON.parse(res.body), { text: "" });
  } finally {
    globalThis.fetch = prevFetch;
    restoreCreds();
  }
});

test("api/stt rejects missing creds, empty audio, and upstream failure", async () => {
  const prev = {
    app: process.env.ARK_STT_APP_KEY,
    access: process.env.ARK_STT_ACCESS_KEY,
    api: process.env.ARK_API_KEY,
    tts: process.env.ARK_TTS_API_KEY,
  };
  delete process.env.ARK_API_KEY;
  delete process.env.ARK_TTS_API_KEY;
  delete process.env.ARK_STT_APP_KEY;
  delete process.env.ARK_STT_ACCESS_KEY;
  try {
    const noKey = mockRes();
    await sttHandler(mockReq({ audio: "AQID" }), noKey);
    assert.equal(noKey.statusCode, 503);

    process.env["ARK_STT_APP_KEY"] = "test-app-id";
    process.env["ARK_STT_ACCESS_KEY"] = "test-access-token";
    const empty = mockRes();
    await sttHandler(mockReq({ audio: "" }), empty);
    assert.equal(empty.statusCode, 400);

    const prevFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      headers: { get: () => null },
      json: async () => ({ message: "auth failed" }),
    });
    try {
      const failed = mockRes();
      await sttHandler(mockReq({ audio: "AQID" }), failed);
      assert.equal(failed.statusCode, 401);
      assert.equal(JSON.parse(failed.body).error, "语音识别失败，请再试一次。");
    } finally {
      globalThis.fetch = prevFetch;
    }
  } finally {
    if (prev.app === undefined) delete process.env.ARK_STT_APP_KEY; else process.env.ARK_STT_APP_KEY = prev.app;
    if (prev.access === undefined) delete process.env.ARK_STT_ACCESS_KEY; else process.env.ARK_STT_ACCESS_KEY = prev.access;
    if (prev.api === undefined) delete process.env.ARK_API_KEY; else process.env.ARK_API_KEY = prev.api;
    if (prev.tts === undefined) delete process.env.ARK_TTS_API_KEY; else process.env.ARK_TTS_API_KEY = prev.tts;
  }
});

test("transcribeSpeech posts base64 audio to /api/stt and returns text", async () => {
  const prevFetch = globalThis.fetch;
  const prevLocation = globalThis.location;
  globalThis.location = { hostname: "localhost" };
  let seen = null;
  globalThis.fetch = async (url, opts) => {
    seen = { url, opts };
    return { ok: true, json: async () => ({ text: "can you say hello" }) };
  };
  try {
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: "audio/webm" });
    const text = await transcribeSpeech(blob, "en");
    assert.equal(text, "can you say hello");
    assert.equal(seen.url, "/api/stt");
    const sent = JSON.parse(seen.opts.body);
    assert.equal(sent.audio, "AQID");
    assert.equal(sent.lang, "en");
  } finally {
    globalThis.fetch = prevFetch;
    if (prevLocation === undefined) delete globalThis.location; else globalThis.location = prevLocation;
  }
});

test("transcribeSpeech throws on empty recording and server errors", async () => {
  await assert.rejects(transcribeSpeech(new Blob([], { type: "audio/webm" }), "en"), /没有录到声音/);
  const prevFetch = globalThis.fetch;
  const prevLocation = globalThis.location;
  globalThis.location = { hostname: "localhost" };
  globalThis.fetch = async () => ({ ok: false, status: 502, json: async () => ({ error: "语音识别失败，请再试一次。" }) });
  try {
    await assert.rejects(
      transcribeSpeech(new Blob([new Uint8Array([1])], { type: "audio/webm" }), "en"),
      /语音识别失败，请再试一次/,
    );
  } finally {
    globalThis.fetch = prevFetch;
    if (prevLocation === undefined) delete globalThis.location; else globalThis.location = prevLocation;
  }
});
