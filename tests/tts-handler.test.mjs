import assert from "node:assert/strict";
import test from "node:test";

test("disabled tts returns 402 and does not call upstream", async () => {
  process.env.ARK_TTS_DISABLED = "1";
  process.env.ARK_TTS_API_KEY = "configured-for-test";
  const calls = [];
  const original = global.fetch;
  global.fetch = async (...args) => { calls.push(args[0]); return new Response("no"); };
  const { default: handler } = await import(`../api/tts.js?disabled=${Date.now()}`);
  const res = fakeRes();
  await handler(fakeReq({ text: "안녕하세요", lang: "ko" }), res);
  assert.equal(res.statusCode, 402);
  assert.equal(JSON.parse(res.body).error, "quota_exhausted");
  assert.equal(calls.length, 0);
  global.fetch = original;
  delete process.env.ARK_TTS_DISABLED;
});

function fakeReq(body) {
  return { method: "POST", headers: { origin: "https://xiaoyuan-language.vercel.app" }, body };
}

function fakeRes() {
  const headers = {};
  return {
    statusCode: 0,
    body: "",
    setHeader(name, value) { headers[name] = value; },
    end(payload) { this.body = payload || ""; },
  };
}
