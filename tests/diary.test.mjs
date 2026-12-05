import assert from "node:assert/strict";
import test from "node:test";
import { diary } from "../content/diary.js";
import { catalog } from "../content/index.js";
import { laterDays, scenes } from "../content/more.js";
import { loadAllGrammar } from "../content/grammar/index.js";

// 90 天日记完整性：天数、级别、每级天数、生词数、对话行数、语法数。
// 覆盖校验：日记教过的语法点 = 语法库全部 393 条，减去下面 50 条
// （46 条文言/古体形式 + 3 条与第 1-7 天已教重复的条目 + 1 条库内重复），
// 再加 20 条库外补充的常用表达。清单与 content/diary-outline.md
// 末尾的“已按用户要求去掉的语法”附录一致。
const DROPPED_IDS = new Set([
  // 文言/古体形式（46 条）：g4-163、g5-249 为 4/5 级，其余为 6 级。
  "g4-163", "g5-249",
  "g6-244", "g6-245", "g6-246", "g6-247", "g6-248", "g6-250", "g6-251",
  "g6-252", "g6-253", "g6-254", "g6-255", "g6-256", "g6-258", "g6-259",
  "g6-260", "g6-261", "g6-263", "g6-264", "g6-265", "g6-266", "g6-267",
  "g6-332", "g6-334", "g6-336", "g6-341", "g6-344", "g6-345", "g6-347",
  "g6-348", "g6-349", "g6-350", "g6-351", "g6-353", "g6-355", "g6-356",
  "g6-357", "g6-358", "g6-360", "g6-361", "g6-362", "g6-369",
  "g6-335", "g6-339", "g6-354",
  // 与第 1-7 天已教内容重复（3 条）：-에 있다、-아/어도 되다、-(으)면 되다。
  "g1-273", "g2-275", "g3-278",
  // 库内重复条目（1 条）：-아/어 주다 在库里出现两次，只算一次。
  "g2-274",
]);

// 库外补充的 20 条常用表达（语法库里没有，日记里单独教一次）。
const EXTRA_TITLES = new Set([
  "고 나서", "(으)려고 하다", "-(으)ㄹ 예정이에요", "-(으)ㄴ/는 데",
  "-(으)ㄴ/는 거예요", "-아/어 주시겠어요", "-(으)ㄹ까 봐",
  "-(으)ㄴ/는 것보다", "-(으)ㄹ 것 같다", "-아/어 달라고 하다",
  "-(으)ㄹ지도 모르다", "-(으)ㄴ/는 게 아니라", "-(으)ㄹ 때마다",
  "-(으)ㄹ까 싶다", "-(으)ㄴ/는 줄 알다/모르다", "-는 길에",
  "-(으)ㄴ/는 덕분에", "-(으)ㄹ 필요가 있다/없다", "-다고 생각하다",
  "-(으)ㄴ/는가 하면",
]);

// 同名不同义、在两个级别各教一次的 3 个语法点（库里本身就是两条）。
const ALLOWED_REPEAT_TITLES = new Set(["까지", "(이)라고", "-다고"]);

// 每级对话行数下限：L1 14 / L2 16 / L3 18 / L4 20 / L5 28 / L6 30。
const LINE_MIN = { 1: 14, 2: 16, 3: 18, 4: 20, 5: 28, 6: 30 };

// 每级语法教学点总数（分配结果：L1 62 / L2 61 / L3 60 / L4 60 / L5 60 / L6 60）。
const GRAMMAR_PER_LEVEL = { 1: 62, 2: 61, 3: 60, 4: 60, 5: 60, 6: 60 };

function taughtTitlesByDay() {
  const map = new Map();
  for (const day of diary) {
    for (const item of day.grammar) {
      if (!map.has(item.title)) map.set(item.title, []);
      map.get(item.title).push(day.day);
    }
  }
  return map;
}

test("diary has 90 days, days 1-90 complete", () => {
  assert.equal(diary.length, 90);
  const days = diary.map((d) => d.day).sort((a, b) => a - b);
  assert.deepEqual(days, Array.from({ length: 90 }, (_, i) => i + 1));
});

test("each level has 15 days", () => {
  for (let level = 1; level <= 6; level += 1) {
    const days = diary.filter((d) => d.level === level);
    assert.equal(days.length, 15, `level ${level} should have 15 days`);
    for (const day of days) {
      assert.equal(day.level, Math.ceil(day.day / 15));
    }
  }
});

test("each day has at least 12 words", () => {
  for (const day of diary) {
    assert.ok(day.words.length >= 12, `day ${day.day} has ${day.words.length} words`);
  }
});

test("dialogue lines meet the per-level minimum", () => {
  for (const day of diary) {
    assert.ok(
      day.lines.length >= LINE_MIN[day.level],
      `day ${day.day} (L${day.level}) has ${day.lines.length} lines, need ${LINE_MIN[day.level]}`,
    );
  }
});

test("each day teaches at least 4 grammar points, 363 in total", () => {
  let total = 0;
  for (let level = 1; level <= 6; level += 1) {
    const sum = diary
      .filter((d) => d.level === level)
      .reduce((n, d) => n + d.grammar.length, 0);
    assert.equal(sum, GRAMMAR_PER_LEVEL[level], `level ${level} grammar total`);
    total += sum;
  }
  for (const day of diary) {
    assert.ok(day.grammar.length >= 4, `day ${day.day} has ${day.grammar.length} grammar points`);
  }
  // 363 = 14 个第 1-7 天已教 + 329 个库内新条目 + 20 条库外补充。
  assert.equal(total, 363);
});

test("no grammar pattern is taught twice, except the three same-title pairs", () => {
  const byTitle = taughtTitlesByDay();
  for (const [title, days] of byTitle) {
    assert.ok(
      days.length <= 2,
      `"${title}" taught on days ${days.join(", ")}`,
    );
    if (days.length === 2) {
      assert.ok(
        ALLOWED_REPEAT_TITLES.has(title),
        `"${title}" taught twice but is not an allowed same-title pair`,
      );
    }
  }
});

test("each repeated title has two kept library entries at different levels", async () => {
  const all = await loadAllGrammar();
  const kept = all.filter((e) => !DROPPED_IDS.has(e.id));
  for (const title of ALLOWED_REPEAT_TITLES) {
    const entries = kept.filter((e) => e.title === title);
    assert.equal(entries.length, 2, `"${title}" should have 2 kept library entries`);
    assert.notEqual(entries[0].level, entries[1].level);
  }
});

test("diary grammar covers the library (minus the 50 dropped entries) with no gaps", async () => {
  const all = await loadAllGrammar();
  assert.equal(all.length, 393);
  const target = all.filter((e) => !DROPPED_IDS.has(e.id));
  assert.equal(target.length, 343);
  const targetTitles = new Set(target.map((e) => e.title));
  const taught = taughtTitlesByDay();
  const taughtTitles = new Set(taught.keys());
  const missing = [...targetTitles].filter((t) => !taughtTitles.has(t));
  assert.deepEqual(missing, [], `uncovered library entries: ${missing.join(", ")}`);
  const unexpected = [...taughtTitles].filter(
    (t) => !targetTitles.has(t) && !EXTRA_TITLES.has(t),
  );
  assert.deepEqual(unexpected, [], `taught titles not in library or extras: ${unexpected.join(", ")}`);
  // 340 个库内标题（343 条里 3 个标题各出现两次）+ 20 条库外补充 = 360 个不同标题。
  assert.equal(taughtTitles.size, 360);
  assert.equal(targetTitles.size, 340);
});

test("dayTitles has 90 real titles and laterDays is empty", () => {
  assert.equal(laterDays.length, 0);
  assert.equal(catalog.dayTitles.length, 91);
  assert.equal(catalog.dayTitles[0], null);
  assert.deepEqual(catalog.dayTitles.slice(1), diary.map((d) => d.title));
});

test("each day has a matching cafe scene", () => {
  for (const day of diary) {
    const scene = scenes.find((s) => s.id === day.cafe);
    assert.ok(scene, `day ${day.day} cafe scene "${day.cafe}" missing`);
    assert.equal(scene.day, day.day);
  }
});
