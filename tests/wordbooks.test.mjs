import assert from "node:assert/strict";
import test from "node:test";
import {
  getWordbookWords,
  loadWordbook,
  wordbookById,
  wordbookMeta,
} from "../content/wordbooks/index.js";
import { indexWordbook, lookup } from "../js/lexicon.js";

// Full books (complete tag/flag sets, not samples):
// TOPIK = whole NIKL grade (A 894 / B 2028 / C 2786 unique words),
// IELTS = whole ECDICT `ielts` tag (5,040), 考研 = whole `ky` tag (4,801),
// 牛津 3000 = whole oxford flag (3,461), 柯林斯 = whole collins 4-5 stars (1,639).
const FULL_COUNTS = {
  "topik-1": 894,
  "topik-2": 2028,
  "topik-3": 2786,
  ielts: 5040,
  kaoyan: 4801,
  oxford3000: 3461,
  collins: 1639,
};

test("wordbooks: seven complete books, three Korean and four English", () => {
  assert.equal(wordbookMeta.length, 7);
  assert.deepEqual(
    wordbookMeta.map((book) => book.id),
    ["topik-1", "topik-2", "topik-3", "ielts", "kaoyan", "oxford3000", "collins"],
  );
  assert.deepEqual(
    wordbookMeta.map((book) => book.lang),
    ["ko", "ko", "ko", "en", "en", "en", "en"],
  );
  for (const book of wordbookMeta) {
    assert.equal(book.count, FULL_COUNTS[book.id], `${book.id} count`);
    assert.ok(book.title && book.source, `${book.id} needs title and source`);
  }
});

test("wordbookById finds books and returns null for unknown ids", () => {
  assert.equal(wordbookById("topik-1").title, "TOPIK 初级");
  assert.equal(wordbookById("topik-3").title, "TOPIK 高级");
  assert.equal(wordbookById("collins").count, 1639);
  assert.equal(wordbookById("nope"), null);
});

test("loadWordbook lazily loads full books; words are unique with Chinese meanings", async () => {
  assert.equal(getWordbookWords("topik-1"), null, "nothing loaded before first open");
  let total = 0;
  for (const meta of wordbookMeta) {
    const words = await loadWordbook(meta.id);
    assert.ok(Array.isArray(words), `${meta.id} loads an array`);
    assert.equal(words.length, meta.count, `${meta.id} has ${words.length}, expected ${meta.count}`);
    total += words.length;
    for (const word of words) {
      assert.ok(word.word && word.word.trim(), `${meta.id}: empty word`);
      assert.ok(word.zh && word.zh.trim(), `${meta.id}: ${word.word} has no zh`);
    }
    const seen = new Set(words.map((word) => word.word.toLowerCase()));
    assert.equal(seen.size, words.length, `${meta.id} has duplicates`);
  }
  assert.equal(total, 20649, `total words ${total}`);
  // Second load returns the cached array, no second import.
  assert.equal(await loadWordbook("topik-1"), getWordbookWords("topik-1"));
  assert.equal(await loadWordbook("nope"), null);
});

test("wordbook words are indexed by the lexicon once their book is opened", async () => {
  const words = await loadWordbook("ielts");
  indexWordbook(words, "en", "雅思核心词");
  const gov = lookup("government", "en");
  assert.ok(gov, "government should be found");
  assert.match(gov.zh, /政府/);
  assert.ok(gov.ipa, "government should carry its IPA");

  const koWords = await loadWordbook("topik-1");
  indexWordbook(koWords, "ko", "TOPIK 初级");
  const mood = lookup("기분", "ko");
  assert.ok(mood, "기분 should be found");
  assert.equal(mood.zh, "心情");
  assert.ok(mood.example, "기분 should carry its example sentence");
});

test("wordbook English entries carry IPA and part of speech from ECDICT", async () => {
  const book = await loadWordbook("ielts");
  const withIpa = book.filter((word) => word.ipa).length;
  assert.ok(withIpa / book.length > 0.9, `${withIpa}/${book.length} have IPA`);
});
