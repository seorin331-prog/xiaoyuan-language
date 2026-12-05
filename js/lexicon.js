import { catalog } from "../content/index.js";

const words = new Map();
const phrases = [];

function add(entry) {
  if (!entry?.word) return;
  const lang = entry.lang || (/[가-힣]/.test(entry.word) ? "ko" : "en");
  const key = `${lang}:${entry.word.toLowerCase()}`;
  if (!words.has(key)) words.set(key, { ...entry, lang });
  if (entry.word.includes(" ")) phrases.push({ ...entry, lang });
}

for (const day of catalog.diary) day.words.forEach((word) => add({ ...word, lang: "ko", sourceLesson: day.title }));
for (const pack of catalog.packs) pack.words.forEach((word) => add({ ...word, lang: "ko" }));
for (const piece of [...catalog.lessons, ...catalog.dramas, ...catalog.podcasts, ...catalog.radios]) {
  (piece.words || []).forEach((word) => add({ ...word, lang: piece.lang || "en", sourceLesson: piece.title }));
}
for (const book of catalog.wordbooks || []) {
  book.words.forEach((word) => add({ ...word, lang: book.lang, sourceLesson: book.title }));
}

export function lookup(word, lang) {
  return words.get(`${lang}:${String(word || "").toLowerCase()}`) || null;
}

export function phrasesIn(sentence, lang) {
  const lower = String(sentence || "").toLowerCase();
  return phrases.filter((phrase) => phrase.lang === lang && lower.includes(phrase.word.toLowerCase()));
}
