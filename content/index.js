import { vowels, consonants, batchim, blends, spellingQuiz, passRate } from "./hangul.js";
import { diary } from "./diary.js";
import { lessons, dramas, podcasts, radios } from "./english.js";
import { scenes, laterDays, grammarExtras, extraPack, readings, examBank } from "./more.js";
import { wordbookMeta } from "./wordbooks/index.js";

const dayTitles = [null, ...diary.map((day) => day.title), ...laterDays];

const packs = [
  ...diary.map((day) => ({ id: `day-${day.day}`, title: `日记 · ${day.title}`, words: day.words, day: day.day })),
  extraPack,
];

export const catalog = {
  vowels,
  consonants,
  batchim,
  blends,
  spellingQuiz,
  passRate,
  diary,
  dayTitles,
  lessons,
  dramas,
  podcasts,
  radios,
  scenes,
  wordbooks: wordbookMeta,
  readings,
  examBank,
  packs,
  grammarExtras,
  grammar: [
    ...diary.flatMap((day) => day.grammar.map((item) => ({ ...item, day: day.day, scene: day.title }))),
    ...grammarExtras,
  ],
};

export function pieceById(id) {
  return [
    ...lessons,
    ...dramas,
    ...podcasts,
    ...radios,
  ].find((item) => item.id === id) || null;
}

export function sceneById(id) {
  return scenes.find((item) => item.id === id) || null;
}
