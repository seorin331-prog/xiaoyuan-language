import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parsePhraseExplanation, phraseExplanationPrompt } from "../js/api.js";
import { linkify } from "../js/util.js";
import { openPhrase } from "../js/sheets.js";
import { exportData, importData, state } from "../js/store.js";

// 画线短语点开也要有小源的 AI 讲解(2026-12-06):这句里的意思 + 用法 +
// 例句,按“短语 + 所在句子”存,下次点开直接看;讲不出来也不影响弹窗。

const AI_TEXT = `这句里的意思：终于等到了，一直盼着的事成了
用法：放在句首或句尾感叹，语气比 finally 更口语，朋友聊天常用
例句1：드디어 방학이다! | 终于放假了！
例句2：드디어 끝났어요. | 终于结束了。`;

function stubEnv(fetchImpl) {
  const locBefore = globalThis.location;
  const fetchBefore = globalThis.fetch;
  const docBefore = globalThis.document;
  const sheetEl = { innerHTML: "" };
  const aiEl = { innerHTML: "" };
  globalThis.location = { hostname: "localhost" };
  globalThis.fetch = fetchImpl;
  globalThis.document = { getElementById: (id) => (id === "sheet" ? sheetEl : id === "phrase-ai" ? aiEl : null) };
  return {
    sheetEl,
    aiEl,
    restore() {
      if (locBefore === undefined) delete globalThis.location;
      else globalThis.location = locBefore;
      if (fetchBefore === undefined) delete globalThis.fetch;
      else globalThis.fetch = fetchBefore;
      if (docBefore === undefined) delete globalThis.document;
      else globalThis.document = docBefore;
    },
  };
}

const okFetch = (content) => async () => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) });

test("phrase prompt carries the sentence as context; parser reads the fixed format", () => {
  const prompt = phraseExplanationPrompt({ phrase: "드디어", lang: "ko", sentence: "드디어 방학이다!", zh: "终于放假了！" });
  assert.match(prompt, /드디어/);
  assert.match(prompt, /드디어 방학이다!/);
  assert.match(prompt, /这句里的意思/);
  const parsed = parsePhraseExplanation(`${AI_TEXT}\n多余的一行不要理它`);
  assert.equal(parsed.meaning, "终于等到了，一直盼着的事成了");
  assert.match(parsed.usage, /朋友聊天常用/);
  assert.equal(parsed.examples.length, 2);
  assert.equal(parsed.examples[0].text, "드디어 방학이다!");
  assert.equal(parsed.examples[0].zh, "终于放假了！");
  assert.equal(parsed.examples[1].text, "드디어 끝났어요.");
});

test("phrase popup shows the AI explanation and caches it per phrase+sentence", async () => {
  const before = exportData();
  let fetchCalls = 0;
  const env = stubEnv(async () => { fetchCalls++; return okFetch(AI_TEXT)(); });
  try {
    const args = { phrase: "드디어", meaning: "终于，最终", note: "", lang: "ko", sentence: "드디어 방학이다!", zh: "终于放假了！" };
    const pending = openPhrase(args);
    // 先画弹窗和“正在讲”,再等 AI 填进来。
    assert.match(env.sheetEl.innerHTML, /id="phrase-ai"/);
    assert.match(env.sheetEl.innerHTML, /小源正在讲/);
    assert.match(env.sheetEl.innerHTML, /终于，最终/);
    assert.match(env.sheetEl.innerHTML, /加入生词/);
    await pending;
    assert.match(env.aiEl.innerHTML, /小源的讲解/);
    assert.match(env.aiEl.innerHTML, /朋友聊天常用/);
    assert.match(env.aiEl.innerHTML, /드디어 끝났어요/);
    assert.ok(state.listenPhraseExplain[JSON.stringify(["드디어", "드디어 방학이다!"])]);
    // 第二次点开直接用缓存,不再请求 AI。
    await openPhrase(args);
    assert.equal(fetchCalls, 1);
  } finally {
    env.restore();
    importData(before);
  }
});

test("same phrase in a different sentence gets its own explanation", async () => {
  const before = exportData();
  let fetchCalls = 0;
  const env = stubEnv(async () => { fetchCalls++; return okFetch(AI_TEXT)(); });
  try {
    const base = { phrase: "드디어", meaning: "终于，最终", note: "", lang: "ko", zh: "" };
    await openPhrase({ ...base, sentence: "드디어 방학이다!" });
    await openPhrase({ ...base, sentence: "드디어 끝났어요." });
    assert.equal(fetchCalls, 2);
    assert.ok(state.listenPhraseExplain[JSON.stringify(["드디어", "드디어 방학이다!"])]);
    assert.ok(state.listenPhraseExplain[JSON.stringify(["드디어", "드디어 끝났어요."])]);
  } finally {
    env.restore();
    importData(before);
  }
});

test("phrase popup still works when the AI explanation fails", async () => {
  const before = exportData();
  const env = stubEnv(async () => { throw new Error("network down"); });
  try {
    await openPhrase({ phrase: "드디어", meaning: "终于，最终", note: "", lang: "ko", sentence: "드디어 방학이다!", zh: "" });
    assert.match(env.sheetEl.innerHTML, /终于，最终/);
    assert.match(env.sheetEl.innerHTML, /加入生词/);
    assert.equal(env.aiEl.innerHTML, "");
    assert.equal(state.listenPhraseExplain[JSON.stringify(["드디어", "드디어 방학이다!"])], undefined);
  } finally {
    env.restore();
    importData(before);
  }
});

test("key-phrase button carries the sentence and its translation", () => {
  const html = linkify("드디어 방학이다!", "ko", {
    sentence: "드디어 방학이다!",
    zh: "终于放假了！",
    phrases: [{ text: "드디어", meaning: "终于，最终" }],
  });
  assert.match(html, /data-act="phrase"/);
  assert.match(html, /data-sentence="드디어 방학이다!"/);
  assert.match(html, /data-zh="终于放假了！"/);
});

test("dispatch phrase action passes sentence and zh to openPhrase", () => {
  const src = readFileSync(new URL("../js/dispatch.js", import.meta.url), "utf8");
  assert.match(src, /act === "phrase"\)[\s\S]{0,400}sentence: el\.dataset\.sentence/);
  assert.match(src, /act === "phrase"\)[\s\S]{0,400}zh: el\.dataset\.zh/);
});
