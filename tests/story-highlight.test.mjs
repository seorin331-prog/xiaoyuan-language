import assert from "node:assert/strict";
import test from "node:test";
import { highlightStory } from "../js/util.js";
import { storyPrompt } from "../js/story.js";
import { render } from "../js/views.js";
import { ui } from "../js/session.js";

// 生成文章页高亮(2026-12-06):旧版只按原形精确匹配,AI 写的活用形
// (있어요/줘요/해요)一个都标不出来,状态却照说"5 个目标词已高亮"。
// 现在按词干+活用词尾匹配,高亮不到的词要在状态里如实说出来。
const route = (hash) => {
  const [path, query] = hash.replace(/^#\/?/, "").split("?");
  return { parts: path.split("/").filter(Boolean), query: new URLSearchParams(query || "") };
};

test("있다 matches 있어요", () => {
  const { html, matched } = highlightStory("저는 학교에 있어요.", ["있다"]);
  assert.match(html, /<mark>있어요<\/mark>/);
  assert.deepEqual(matched, ["있다"]);
});

test("주다 matches 줘요 (ㅜ→ㅝ contraction)", () => {
  const { html, matched } = highlightStory("친구가 저에게 딸기 빵을 하나 줘요.", ["주다"]);
  assert.match(html, /<mark>줘요<\/mark>/);
  assert.deepEqual(matched, ["주다"]);
});

test("하다 matches 해요, 했어요 and compound 공부합니다", () => {
  const { html, matched } = highlightStory("저는 숙제를 해요. 어제는 운동을 했어요. 저는 공부합니다.", ["하다"]);
  assert.match(html, /<mark>해요<\/mark>/);
  assert.match(html, /<mark>했어요<\/mark>/);
  assert.match(html, /<mark>공부합니다<\/mark>/);
  assert.deepEqual(matched, ["하다"]);
});

test("ㅆ past fusion matches: 가다 → 갔어요", () => {
  const { html, matched } = highlightStory("어제 학교에 갔어요.", ["가다"]);
  assert.match(html, /<mark>갔어요<\/mark>/);
  assert.deepEqual(matched, ["가다"]);
});

test("관형사형 endings obey their rule: 갈/있을 match, 가을/나를 do not", () => {
  const go = highlightStory("갈 곳이 있어요.", ["가다"]);
  assert.match(go.html, /<mark>갈<\/mark>/);
  const have = highlightStory("있을 거예요.", ["있다"]);
  assert.match(have.html, /<mark>있을<\/mark>/);
  const autumn = highlightStory("가을에 단풍이 예뻐요.", ["가다"]);
  assert.doesNotMatch(autumn.html, /<mark>/);
  assert.deepEqual(autumn.matched, []);
  const me = highlightStory("나를 봐요.", ["나다"]);
  assert.doesNotMatch(me.html, /<mark>/);
  assert.deepEqual(me.matched, []);
});

test("없다 matches 없어요 and 않다 matches 않아요", () => {
  const { html, matched } = highlightStory("시간이 없어요. 저는 가지 않아요.", ["없다", "않다"]);
  assert.match(html, /<mark>없어요<\/mark>/);
  assert.match(html, /<mark>않아요<\/mark>/);
  assert.deepEqual(matched, ["없다", "않다"]);
});

test("dictionary form + ending matches: 없다고/있다고/한다고/간다고", () => {
  // Reported gap (2026-12-06): "친구는 빵이 없다고 말해요。" did not highlight
  // 없다, because the matcher never handled stem + 다 + ending.
  const no = highlightStory("친구는 빵이 없다고 말해요.", ["없다"]);
  assert.match(no.html, /<mark>없다고<\/mark>/);
  assert.deepEqual(no.matched, ["없다"]);
  const have = highlightStory("그가 있다고 말해요.", ["있다"]);
  assert.match(have.html, /<mark>있다고<\/mark>/);
  assert.deepEqual(have.matched, ["있다"]);
  const go = highlightStory("그는 학교에 간다고 했어요.", ["가다"]);
  assert.match(go.html, /<mark>간다고<\/mark>/);
  assert.deepEqual(go.matched, ["가다"]);
  const does = highlightStory("그가 공부한다고 해요.", ["하다"]);
  assert.match(does.html, /<mark>공부한다고<\/mark>/);
  assert.deepEqual(does.matched, ["하다"]);
});

test("다+ending branch does not loosen the guards: 가을/나를/학교/가방 still do not match", () => {
  const autumn = highlightStory("가을에 단풍이 예뻐요.", ["가다"]);
  assert.doesNotMatch(autumn.html, /<mark>/);
  assert.deepEqual(autumn.matched, []);
  const me = highlightStory("나를 봐요.", ["나다"]);
  assert.doesNotMatch(me.html, /<mark>/);
  assert.deepEqual(me.matched, []);
  const school = highlightStory("저는 학교에 가요.", ["하다"]);
  assert.doesNotMatch(school.html, /<mark>/);
  assert.deepEqual(school.matched, []);
  const bag = highlightStory("가방이 있어요.", ["가다"]);
  assert.doesNotMatch(bag.html, /<mark>/);
  assert.deepEqual(bag.matched, []);
});

test("dictionary forms still match", () => {
  const { html, matched } = highlightStory("시간이 있다. 밥을 주다.", ["있다", "주다"]);
  assert.match(html, /<mark>있다<\/mark>/);
  assert.match(html, /<mark>주다<\/mark>/);
  assert.deepEqual(matched, ["있다", "주다"]);
});

test("학교 does not highlight for 하다 and 가방 does not highlight for 가다", () => {
  const school = highlightStory("저는 학교에 가요.", ["하다"]);
  assert.doesNotMatch(school.html, /<mark>/);
  assert.deepEqual(school.matched, []);
  const bag = highlightStory("가방이 있어요.", ["가다"]);
  assert.doesNotMatch(bag.html, /<mark>/);
  assert.deepEqual(bag.matched, []);
});

test("English keeps exact case-insensitive match, no substring match", () => {
  const { html, matched } = highlightStory("The Cat sat.", ["cat"]);
  assert.match(html, /<mark>Cat<\/mark>/);
  assert.deepEqual(matched, ["cat"]);
  const sub = highlightStory("Please concatenate the words.", ["cat"]);
  assert.doesNotMatch(sub.html, /<mark>/);
  assert.deepEqual(sub.matched, []);
});

test("matched lists only words that actually appear", () => {
  const { matched } = highlightStory("저는 학교에 있어요.", ["있다", "없다", "주다"]);
  assert.deepEqual(matched, ["있다"]);
});

test("Korean noun targets match with particles, not inside longer words", () => {
  const { html, matched } = highlightStory("저는 딸기 빵을 좋아해요.", ["빵"]);
  assert.match(html, /<mark>빵을<\/mark>/);
  assert.deepEqual(matched, ["빵"]);
  const shop = highlightStory("빵집에 가요.", ["빵"]);
  assert.doesNotMatch(shop.html, /<mark>/);
  assert.deepEqual(shop.matched, []);
});

test("ㅡ-drop stems match: 크다 → 커요, 예쁘다 → 예뻐요", () => {
  const big = highlightStory("이 옷은 너무 커요.", ["크다"]);
  assert.match(big.html, /<mark>커요<\/mark>/);
  const pretty = highlightStory("이 꽃은 정말 예뻐요.", ["예쁘다"]);
  assert.match(pretty.html, /<mark>예뻐요<\/mark>/);
});

test("trailing punctuation stays outside the mark", () => {
  const { html } = highlightStory("저는 학교에 있어요.", ["있다"]);
  assert.match(html, /<mark>있어요<\/mark>\./);
});

test("Korean prompt asks for natural conjugations, not dictionary forms", () => {
  const prompt = storyPrompt("ko", "日常故事", "TOPIK 1", ["있다", "주다"]);
  assert.match(prompt, /活用形/);
  assert.doesNotMatch(prompt, /保持原形书写/);
  const en = storyPrompt("en", "Daily story", "A1 入门", ["cat"]);
  assert.match(en, /exactly as written/);
});

test("story page renders conjugated highlights", () => {
  ui.story = {
    text: "안녕하세요. 저는 김민지예요.\n저는 학교 앞 작은 카페에 가요.\n오늘 날씨가 정말 좋아요.\n카페에는 맛있는 빵이 많이 있어요.\n저는 딸기 빵을 좋아해요.\n친구가 저에게 딸기 빵을 하나 줘요.",
    words: ["주다", "없다", "않다", "있다", "하다"],
    lang: "ko", type: "日常故事", level: "TOPIK 1", status: "",
  };
  const html = render(route("#/story"));
  assert.match(html, /<mark>있어요<\/mark>/);
  assert.match(html, /<mark>줘요<\/mark>/);
  ui.story = { text: "", words: [], lang: "", type: "日常故事", level: "", status: "" };
});
