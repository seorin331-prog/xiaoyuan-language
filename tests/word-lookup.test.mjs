import assert from "node:assert/strict";
import test from "node:test";
import { parseDictionaryEntry, parseWordExplanation, summarizeTranscriptLanguages, wordExplanationPrompt } from "../js/api.js";

const commitmentEntry = [{
  word: "commitment",
  phonetic: "/kəˈmɪtmənt/",
  phonetics: [
    { text: "/kəˈmɪtmənt/", audio: "https://api.dictionaryapi.dev/media/pronunciations/en/commitment-us.mp3" },
    { text: "", audio: "" },
  ],
  meanings: [{
    partOfSpeech: "noun",
    definitions: [
      { definition: "Promise or agreement to do something in the future.", example: "He made a commitment to finish the work." },
      { definition: "Being bound emotionally to a course of action." },
      { definition: "A third sense that should be capped off." },
    ],
  }, {
    partOfSpeech: "verb",
    definitions: [{ definition: "To pledge or assign." }],
  }],
}];

test("dictionary entry parses phonetic, audio and capped meanings", () => {
  const parsed = parseDictionaryEntry(commitmentEntry);
  assert.equal(parsed.word, "commitment");
  assert.equal(parsed.phonetic, "/kəˈmɪtmənt/");
  assert.equal(parsed.audio, "https://api.dictionaryapi.dev/media/pronunciations/en/commitment-us.mp3");
  assert.equal(parsed.meanings.length, 2);
  assert.equal(parsed.meanings[0].pos, "noun");
  assert.equal(parsed.meanings[0].definitions.length, 2);
  assert.equal(parsed.meanings[0].definitions[0].example, "He made a commitment to finish the work.");
});

test("dictionary entry returns null for empty or meaningless data", () => {
  assert.equal(parseDictionaryEntry([]), null);
  assert.equal(parseDictionaryEntry(null), null);
  assert.equal(parseDictionaryEntry([{ word: "x", meanings: [{ partOfSpeech: "noun", definitions: [] }] }]), null);
  const noAudio = parseDictionaryEntry([{ word: "x", phonetics: [{ text: "/ɛks/" }], meanings: [{ partOfSpeech: "noun", definitions: [{ definition: "A letter." }] }] }]);
  assert.equal(noAudio.phonetic, "/ɛks/");
  assert.equal(noAudio.audio, "");
});

test("structured word explanation parses Korean format", () => {
  const parsed = parseWordExplanation(`词性：名词
罗马音：hakgyo
中文意思：学校
例句1：저는 학교에 가요. | 我去学校。
例句2：학교가 커요. | 学校很大。`);
  assert.equal(parsed.pos, "名词");
  assert.equal(parsed.pron, "hakgyo");
  assert.equal(parsed.meaning, "学校");
  assert.equal(parsed.examples.length, 2);
  assert.equal(parsed.examples[0].text, "저는 학교에 가요.");
  assert.equal(parsed.examples[0].zh, "我去学校。");
  assert.equal(parsed.examples[1].zh, "学校很大。");
});

test("structured word explanation tolerates half-width colons and missing fields", () => {
  const parsed = parseWordExplanation("词性: noun\n音标: /ɡʊd/\n中文意思: 好的\n例句1: This is good. | 这很好。\n多余的一行会被忽略");
  assert.equal(parsed.pos, "noun");
  assert.equal(parsed.pron, "/ɡʊd/");
  assert.equal(parsed.meaning, "好的");
  assert.equal(parsed.examples.length, 1);
  assert.equal(parseWordExplanation("").examples.length, 0);
  assert.equal(parseWordExplanation("没有标签的段落").meaning, "");
});

test("structured word explanation parses English root, phrases and same-root words", () => {
  const parsed = parseWordExplanation(`词性：动词\n音标：/əˈbændən/\n中文意思：放弃、抛弃\n词根：来自拉丁语 ab-（离开）+ bandon（控制），本义是“交出控制、放弃”。\n常用短语：give up on | 放弃；abandon oneself to | 沉溺于\n同根词：abandonment（名词）放弃、遗弃；abandoned（形容词）被遗弃的\n例句1：They had to abandon the project. | 他们不得不放弃这个项目。`);
  assert.equal(parsed.root.slice(0, 5), "来自拉丁语");
  assert.equal(parsed.phrases.length, 2);
  assert.equal(parsed.phrases[0].text, "give up on");
  assert.equal(parsed.phrases[0].zh, "放弃");
  assert.equal(parsed.sameRoot.length, 2);
  assert.match(parsed.sameRoot[0], /abandonment/);
  assert.equal(parsed.examples.length, 1);
});

test("word explanation prompt asks for Chinese structure and uses the dictionary hint", () => {
  const prompt = wordExplanationPrompt({ word: "commitment", lang: "en", sentence: "It takes commitment.", zh: "这需要投入。", dict: parseDictionaryEntry(commitmentEntry) });
  assert.match(prompt, /commitment/);
  assert.match(prompt, /例句1/);
  assert.match(prompt, /音标/);
  assert.match(prompt, /Promise or agreement/);
  const koPrompt = wordExplanationPrompt({ word: "학교", lang: "ko", sentence: "", zh: "", dict: null });
  assert.match(koPrompt, /罗马音/);
  assert.doesNotMatch(koPrompt, /音标/);
  assert.match(prompt, /词根/);
  assert.match(prompt, /常用短语/);
  assert.match(prompt, /同根词/);
  assert.doesNotMatch(koPrompt, /词根/);
  assert.doesNotMatch(koPrompt, /常用短语/);
});

test("transcript language summary reports both, one, or none", () => {
  assert.deepEqual(summarizeTranscriptLanguages(["en", "ko"]).missing, []);
  assert.equal(summarizeTranscriptLanguages(["en", "ko"]).message, "抓到了英语、韩语字幕。");
  const onlyEn = summarizeTranscriptLanguages(["en"]);
  assert.deepEqual(onlyEn.missing, ["韩语"]);
  assert.equal(onlyEn.message, "抓到了英语字幕。这个视频没有韩语字幕。");
  const onlyKo = summarizeTranscriptLanguages(["ko"]);
  assert.equal(onlyKo.message, "抓到了韩语字幕。这个视频没有英语字幕。");
  assert.equal(summarizeTranscriptLanguages([]).message, "没有抓到字幕。");
});
