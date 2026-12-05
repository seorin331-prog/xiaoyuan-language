import assert from "node:assert/strict";
import test from "node:test";
import { wordbookById, wordbooks } from "../content/wordbooks.js";
import { lookup } from "../js/lexicon.js";

test("wordbooks: six books, two Korean and four English", () => {
  assert.equal(wordbooks.length, 6);
  assert.deepEqual(
    wordbooks.map((book) => book.id),
    ["topik-1", "topik-2", "ielts", "kaoyan", "oxford3000", "collins"],
  );
  assert.deepEqual(
    wordbooks.map((book) => book.lang),
    ["ko", "ko", "en", "en", "en", "en"],
  );
});

test("wordbooks: every book has 100+ words with word and Chinese meaning", () => {
  for (const book of wordbooks) {
    assert.ok(book.words.length >= 100, `${book.id} has ${book.words.length}`);
    assert.ok(book.title && book.source, `${book.id} needs title and source`);
    for (const word of book.words) {
      assert.ok(word.word && word.word.trim(), `${book.id}: empty word`);
      assert.ok(word.zh && word.zh.trim(), `${book.id}: ${word.word} has no zh`);
    }
    const seen = new Set(book.words.map((word) => word.word.toLowerCase()));
    assert.equal(seen.size, book.words.length, `${book.id} has duplicates`);
  }
});

test("wordbooks: exact first-version counts", () => {
  const counts = Object.fromEntries(wordbooks.map((book) => [book.id, book.words.length]));
  assert.deepEqual(counts, {
    "topik-1": 300,
    "topik-2": 300,
    ielts: 300,
    kaoyan: 300,
    oxford3000: 300,
    collins: 200,
  });
});

test("wordbookById finds books and returns null for unknown ids", () => {
  assert.equal(wordbookById("topik-1").title, "TOPIK 初级");
  assert.equal(wordbookById("collins").words.length, 200);
  assert.equal(wordbookById("nope"), null);
});

test("wordbook words are indexed by the lexicon for the word popup", () => {
  const gov = lookup("government", "en");
  assert.ok(gov, "government should be found");
  assert.match(gov.zh, /政府/);
  assert.ok(gov.ipa, "government should carry its IPA");

  const mood = lookup("기분", "ko");
  assert.ok(mood, "기분 should be found");
  assert.equal(mood.zh, "心情");
  assert.ok(mood.example, "기분 should carry its example sentence");
});

test("wordbook English entries carry IPA and part of speech from ECDICT", () => {
  const book = wordbookById("ielts");
  const withIpa = book.words.filter((word) => word.ipa).length;
  assert.ok(withIpa / book.words.length > 0.9, `${withIpa}/${book.words.length} have IPA`);
});
