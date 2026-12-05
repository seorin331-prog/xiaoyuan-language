import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { catalog } from "../content/index.js";
import { annotate, decompose, linkComplete } from "../js/phonetics.js";
import { dayUnlocked, lessonDone, recommendLesson, scheduleWord, streakFrom, weekCount } from "../js/progress.js";
import { assessTtsQuota, publicError } from "../api/tts-quota.js";
import { isTtsLatched, latchTts } from "../js/tts-guard.js";
import { scene, xiaoyuan } from "../js/art.js";
import { englishGloss, relatedPhrases } from "../js/en-gloss.js";
import { highlightStory, parseTranscript, scoreUtterance } from "../js/util.js";
import { safeMessages } from "../api/ai.js";

const root = new URL("..", import.meta.url).pathname;

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, acc);
    else if (/\.(js|mjs|html|css|md)$/.test(name)) acc.push(path);
  }
  return acc;
}

test("hangul has 21 vowels and 19 consonants", () => {
  assert.equal(catalog.vowels.length, 21);
  assert.equal(catalog.consonants.length, 19);
  assert.equal(catalog.batchim.length, 7);
  assert.equal(catalog.spellingQuiz.length, 10);
  for (const item of catalog.spellingQuiz) assert.ok(item.choices.includes(item.answer));
});

test("korean diary is a closed 7-day six-step loop and days 8-90 stay locked titles", () => {
  assert.equal(catalog.diary.length, 7);
  assert.equal(catalog.dayTitles.length, 91);
  catalog.diary.forEach((day, index) => {
    assert.equal(day.day, index + 1);
    assert.equal(catalog.dayTitles[day.day], day.title);
    assert.ok(day.story.length > 40);
    assert.ok(day.words.length >= 5 && day.words.length <= 10);
    assert.ok(day.lines.length >= 6);
    assert.ok(day.grammar.length >= 1 && day.grammar.length <= 2);
    day.grammar.forEach((item) => {
      assert.equal(item.examples.length, 3);
      assert.equal(item.drill.choices.length, 3);
    });
    assert.ok(day.keyLines.length >= 1);
    assert.ok(catalog.scenes.some((scene) => scene.id === day.cafe && scene.day === day.day));
  });
  assert.equal(catalog.dayTitles.slice(8).length, 83);
});

test("english path has a week of original lessons plus drama and podcasts", () => {
  assert.ok(catalog.lessons.length >= 7);
  for (const lesson of catalog.lessons) {
    assert.match(lesson.cefr, /^A1|A2|B1|B2|C1|C2$/);
    assert.ok(lesson.words.length >= 5 && lesson.words.length <= 10);
    assert.ok(lesson.lines.length >= 6);
    assert.ok(lesson.gist.length >= 1 && lesson.gist.length <= 2);
    assert.ok(!lesson.level || lesson.lang === "ko");
  }
  assert.equal(catalog.dramas.filter((item) => item.lang === "en").length, 3);
  assert.deepEqual(catalog.dramas.filter((item) => item.lang === "en").map((item) => item.grade), ["sitcom", "life", "work"]);
  assert.ok(catalog.podcasts.some((item) => item.lang === "en" && item.appleNote.includes("iOS 17.4")));
  assert.ok(catalog.podcasts.some((item) => item.lang === "ko" && item.appleNote.includes("不要")));
  assert.equal(catalog.scenes.length, 35);
  assert.equal(catalog.examBank.topik.questions.length, 2);
});

test("source stays original and does not contain secrets", () => {
  const banned = ["\u5154\u8389", "\u517d\u5c14", "\u52c7\u6c14\u80e1\u841d\u535c", "\u667a\u6069"];
  const secret = /sk-[A-Za-z0-9]{10,}|AKIA[0-9A-Z]{16}|ARK_API_KEY\s*[:=]\s*["'][^"']+/;
  for (const file of walk(root)) {
    const text = readFileSync(file, "utf8");
    for (const word of banned) assert.equal(text.includes(word), false, `${file} contains ${word}`);
    assert.equal(secret.test(text), false, file);
  }
});

test("linking marks explain every point", () => {
  assert.equal(decompose("물").jong, "ㄹ");
  const water = annotate("물은 한 잔만 주세요.", "ko");
  assert.ok(water.some((link) => link.kind === "连音"));
  const together = annotate("같이 뛰어요.", "ko");
  assert.ok(together.some((link) => link.surface.includes("가치")));
  const english = annotate("I want to get a cup of water.", "en");
  assert.ok(english.some((link) => /want to/i.test(link.phrase)));
  for (const link of [...water, ...together, ...english]) assert.equal(linkComplete(link), true);
});

test("review intervals and lesson gates", () => {
  // Ebbinghaus intervals [0, 1, 2, 4, 7, 15] days.
  let word = { intervalIndex: -1, lapses: 0 };
  word = scheduleWord(word, 2, "2026-01-01");
  assert.equal(word.intervalIndex, 0);
  assert.equal(word.due, "2026-01-01");
  assert.equal(word.streak, 1);
  word = scheduleWord(word, 2, "2026-01-01");
  assert.equal(word.intervalIndex, 1);
  assert.equal(word.due, "2026-01-02");
  assert.equal(word.streak, 2);
  word = scheduleWord(word, 2, "2026-01-02");
  assert.equal(word.intervalIndex, 2);
  assert.equal(word.due, "2026-01-04");
  word = scheduleWord(word, 1, "2026-01-04");
  assert.equal(word.due, "2026-01-05");
  assert.equal(word.unstable, true);
  assert.equal(word.streak, 0);
  word = scheduleWord(word, 0, "2026-01-05");
  assert.equal(word.intervalIndex, 0);
  assert.equal(word.due, "2026-01-05");
  assert.equal(word.lapses, 1);
  assert.equal(word.wrongCount, 1);
  assert.equal(streakFrom(["2026-01-03", "2026-01-02", "2026-01-01"], "2026-01-03"), 3);
  assert.equal(weekCount(["2026-01-03"], "2026-01-03"), 1);
  assert.equal(weekCount(["2025-12-01"], "2026-01-03"), 0);
  const state = { hangul: { passed: false }, diaryDays: {} };
  assert.equal(dayUnlocked(state, 1), true);
  assert.equal(dayUnlocked(state, 2), false);
  state.diaryDays[1] = { completedAt: "2026-01-03T00:00:00.000Z" };
  assert.equal(dayUnlocked(state, 2), true);
  assert.equal(dayUnlocked(state, 8), false);
  assert.equal(catalog.lessons.length, 7);
  assert.equal(lessonDone({ steps: [0, 1, 2] }), false);
  assert.equal(lessonDone({ steps: [0, 1, 2, 3] }), true);
  const lesson = recommendLesson(catalog.lessons, { [catalog.lessons[0].id]: { steps: [0, 1, 2, 3] } });
  assert.notEqual(lesson.cefr, "A1");
});

test("xiaoyuan has four original expressions and scene art", () => {
  for (const [id, label] of [["happy", "开心"], ["think", "思考"], ["cheer", "加油"], ["celebrate", "完成庆祝"]]) {
    const svg = xiaoyuan(id);
    assert.match(svg, new RegExp(label));
    assert.match(svg, /<svg/);
  }
  for (const kind of ["cafe", "radio", "hangul", "vocab"]) assert.match(scene(kind), /<svg/);
});

test("tts quota stops before another call and the client latches", () => {
  assert.deepEqual(assessTtsQuota({ disabled: true, exhausted: false, used: 0, needed: 3, limit: 20000 }), { ok: false, exhausted: true });
  assert.equal(assessTtsQuota({ disabled: false, exhausted: false, used: 19990, needed: 20, limit: 20000 }).ok, false);
  assert.equal(assessTtsQuota({ disabled: false, exhausted: false, used: 10, needed: 4, limit: 20000 }).used, 14);
  const storage = new Map();
  const box = { getItem: (key) => storage.get(key) || null, setItem: (key, value) => storage.set(key, value) };
  assert.equal(isTtsLatched(box), false);
  latchTts(box);
  assert.equal(isTtsLatched(box), true);
  assert.equal(publicError("Bearer sk-super-secret-token-value-1234567890 quota"), "quota");
});

test("transcript and shadow scoring", () => {
  const lines = parseTranscript("1\n00:00:01,000 --> 00:00:03,000\nHello there\n中：你好");
  assert.equal(lines[0].text, "Hello there");
  assert.equal(lines[0].zh, "你好");
  assert.equal(lines[0].start, 1);
  assert.equal(highlightStory("나는 물과 친구를 만나요.", ["물", "친구"]), "나는 <mark>물</mark>과 <mark>친구</mark>를 만나요.");
  assert.match(englishGloss("good").zh, /好/);
  assert.equal(relatedPhrases("Good morning.", [{ word: "cup of", zh: "一杯", lang: "en" }], "Good").length, 0);
  assert.equal(relatedPhrases("A cup of tea, please.", [{ word: "cup of", zh: "一杯", lang: "en" }], "cup").length, 1);
  const score = scoreUtterance("I want water", "I need water please");
  assert.deepEqual(score.words.map((word) => word.status), ["correct", "wrong", "correct", "extra"]);
  assert.equal(score.pronunciation, 67);
  assert.ok(score.fluency < score.pronunciation);
  const missed = scoreUtterance("물 한 잔 주세요", "물 주세요");
  assert.ok(missed.words.some((word) => word.status === "omitted"));
  assert.ok(missed.words.some((word) => word.status === "correct"));
  assert.equal(safeMessages([{ role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,aaaa" } }] }]), true);
  assert.equal(safeMessages([{ role: "user", content: [{ type: "image_url", image_url: { url: "https://example.com/a.png" } }] }]), false);
});
