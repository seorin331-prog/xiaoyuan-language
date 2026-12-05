import assert from "node:assert/strict";
import test from "node:test";
import { parseTranslations, splitBatches, translateBatchPrompt } from "../js/api.js";

test("splitBatches chunks lines into batches of the given size", () => {
  assert.deepEqual(splitBatches([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(splitBatches([], 15), []);
  assert.deepEqual(splitBatches(["a"], 15), [["a"]]);
});

test("translate prompt numbers the source lines and demands numbered Chinese only", () => {
  const prompt = translateBatchPrompt({ lang: "ko", lines: ["안녕하세요.", "감사합니다."] });
  assert.match(prompt, /韩语/);
  assert.match(prompt, /简体中文/);
  assert.match(prompt, /1\. 안녕하세요\./);
  assert.match(prompt, /2\. 감사합니다\./);
  assert.match(prompt, /不要多余文字/);
  const en = translateBatchPrompt({ lang: "en", lines: ["Hello."] });
  assert.match(en, /英语/);
});

test("parseTranslations aligns translations by their numbers", () => {
  assert.deepEqual(
    parseTranslations("1. 你好。\n2. 谢谢。\n3. 再见。", 3),
    ["你好。", "谢谢。", "再见。"]
  );
  // Other separators, out of order, and extra lines are tolerated.
  assert.deepEqual(
    parseTranslations("2：谢谢。\n1、你好。\n4. 多余的一句。", 2),
    ["你好。", "谢谢。"]
  );
  // A missing number stays empty so no translation lands on the wrong line.
  assert.deepEqual(parseTranslations("1. 你好。\n3. 再见。", 3), ["你好。", "", "再见。"]);
});

test("parseTranslations falls back to plain lines only when the count matches", () => {
  assert.deepEqual(parseTranslations("你好。\n谢谢。", 2), ["你好。", "谢谢。"]);
  // Wrong count: refuse to guess the alignment.
  assert.deepEqual(parseTranslations("你好。", 2), ["", ""]);
  assert.deepEqual(parseTranslations("", 2), ["", ""]);
  assert.deepEqual(parseTranslations("注意：下面是翻译\n1. 你好。", 2), ["你好。", ""]);
});
