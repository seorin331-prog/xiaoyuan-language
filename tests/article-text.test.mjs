import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanArticleText,
  extractBbcTranscript,
  extractNaverArticle,
  extractParagraphs,
  extractTedTranscript,
  parseArticleUrl,
  parseWikipediaExtract,
} from "../api/article-text.js";

test("article urls are allowlisted by host", () => {
  assert.equal(parseArticleUrl("https://learningenglish.voanews.com/a/test/123.html").source, "voa");
  assert.equal(parseArticleUrl("https://www.bbc.co.uk/learningenglish/english/features/6-minute-english/ep-170629").source, "bbc");
  assert.equal(parseArticleUrl("https://www.bbc.com/learningenglish/english/features/6-minute-english/ep-170629").source, "bbc");
  assert.equal(parseArticleUrl("https://www.ted.com/talks/ken_robinson_do_schools_kill_creativity").source, "ted");
  assert.equal(parseArticleUrl("https://en.wikipedia.org/wiki/Albert_Einstein").source, "wikipedia");
  assert.equal(parseArticleUrl("https://en.wikipedia.org/wiki/Albert_Einstein").lang, "en");
  assert.equal(parseArticleUrl("https://ko.wikipedia.org/wiki/%ED%95%9C%EA%B5%AD").lang, "ko");
  assert.equal(parseArticleUrl("https://ko.wikipedia.org/wiki/%ED%95%9C%EA%B5%AD").title, "한국");
  // Off the allowlist, or a Wikipedia language the site does not teach.
  assert.equal(parseArticleUrl("https://www.bilibili.com/video/BV1xx411c7mD"), null);
  assert.equal(parseArticleUrl("https://fr.wikipedia.org/wiki/Paris"), null);
  assert.equal(parseArticleUrl("https://en.wikipedia.org/wiki/Special:Search"), null);
  assert.equal(parseArticleUrl("not a link"), null);
  assert.equal(parseArticleUrl(""), null);
});

test("wikipedia extracts parse, missing pages give nothing", () => {
  const data = { query: { pages: { 736: { pageid: 736, title: "Albert Einstein", extract: "Albert Einstein was a physicist." } } } };
  assert.equal(parseWikipediaExtract(data), "Albert Einstein was a physicist.");
  assert.equal(parseWikipediaExtract({ query: { pages: { "-1": { missing: "" } } } }), "");
  assert.equal(parseWikipediaExtract({}), "");
});

test("generic paragraph extraction keeps long article text only", () => {
  const html = `<html><head><title>Test - VOA</title></head><body>
    <script>var x = 1;</script>
    <main><p>Short.</p>
    <p>This is a long article paragraph with more than forty characters in it, so it counts.</p>
    <p>Subscribe to our newsletter for more stories every week, thank you.</p>
    <p>Another long article paragraph, also well over forty characters long, stays too.</p></main>
    <footer><p>Copyright 2026, all rights reserved by the publisher here.</p></footer></body></html>`;
  const paragraphs = extractParagraphs(html);
  assert.equal(paragraphs.length, 2);
  assert.match(paragraphs[0], /long article paragraph/);
});

test("bbc transcript extraction starts after the Transcript heading", () => {
  const html = `<h2>Introduction</h2><p>This is a long introductory paragraph that is over forty characters long.</p>
    <h3>Transcript</h3><p><em>Note: This is not a word for word transcript</em></p>
    <p><strong>Neil<br /></strong>Welcome to 6 Minute English, the programme where we explore a topic.</p>
    <p><strong>Rob<br /></strong>And I'm Rob. Today we're talking about first impressions.</p>
    <h3>Vocabulary</h3><p>This vocabulary paragraph is also long enough to count as text.</p>`;
  const paragraphs = extractBbcTranscript(html);
  assert.ok(paragraphs.length >= 2);
  assert.match(paragraphs.join(" "), /Welcome to 6 Minute English/);
  assert.match(paragraphs.join(" "), /first impressions/);
  assert.doesNotMatch(paragraphs.join(" "), /Vocabulary paragraph/);
  assert.equal(extractBbcTranscript("<p>No transcript heading here at all.</p>").length, 0);
});

test("ted transcript extraction reads embedded page data", () => {
  const data = JSON.stringify({ props: { pageProps: { videoData: { transcript: { paragraphs: [{ text: "Short." }, { text: "This is a real transcript sentence from the talk." }] } } } } });
  const html = `<script id="__NEXT_DATA__" type="application/json">${data}</script>`;
  const paragraphs = extractTedTranscript(html);
  assert.deepEqual(paragraphs, ["This is a real transcript sentence from the talk."]);
  assert.equal(extractTedTranscript("<p>No embedded data.</p>").length, 0);
});

test("article text is capped so one huge article cannot blow up the import", () => {
  assert.equal(cleanArticleText("a".repeat(40000)).length, 30000);
  assert.equal(cleanArticleText("  hello   world  "), "hello world");
});

// 今日热点 (2026-12-07):Naver 文章页的正文在 <article id="dic_area">
// 里,按 <br> 分段(不是 <p>);摘要、标题、图片 div 和加粗导语先去掉。
// 标题取 <title>(og:title 会被截断),日期取 입력 时间。
test("naver urls are allowlisted, other hosts are not", () => {
  assert.equal(parseArticleUrl("https://n.news.naver.com/article/011/0004689952").source, "naver");
  assert.equal(parseArticleUrl("https://news.naver.com/section/103").source, "naver");
  assert.equal(parseArticleUrl("https://www.naver.com/").source, "naver");
});

test("naver extraction reads dic_area, drops summary/photo/lead, keeps long paragraphs", () => {
  const html = `<html><head><title>섬유유연제 이렇게 쓰면 안 된다 - 서울신문</title></head><body>
    <article id="dic_area">
      <div class="navernews_end_summary">이것은 요약입니다. 짧은 요약 문장입니다.</div>
      <div class="navernews_end_title"><h2>제목입니다</h2></div>
      <strong>이것은 굵은 글씨로 된 리드 문장입니다. 길이가 꽤 깁니다.</strong><br>
      첫 번째 본문 단락입니다. 섬유유연제를 과도하게 사용하면 옷의 기능이 떨어질 수 있습니다.<br>
      <div class="end_photo_org"><img src="x.jpg"><span>사진 설명입니다. 사진 기자의 설명 문장입니다.</span></div>
      두 번째 본문 단락입니다. 전문가들은 적정량을 사용할 것을 권장하고 있습니다.<br>
      클립아트코리아<br>짧은 문장.
    </article></body></html>`;
  const naver = extractNaverArticle(html);
  assert.ok(naver, "dic_area found");
  assert.equal(naver.title, "섬유유연제 이렇게 쓰면 안 된다");
  assert.equal(naver.paras.length, 2);
  assert.match(naver.paras[0], /첫 번째 본문 단락/);
  assert.match(naver.paras[1], /두 번째 본문 단락/);
  assert.doesNotMatch(naver.paras.join(" "), /요약|리드 문장|사진 설명|클립아트/);
  assert.equal(extractNaverArticle("<p>No dic_area here.</p>"), null);
});

test("naver extraction reads the publish date from the 입력 timestamp", () => {
  const html = `<html><head><title>제목 - 매체</title></head><body>
    <article id="dic_area">이것은 본문 단락입니다. 길이가 충분한 본문 내용입니다.<br>두 번째 단락입니다. 내용도 충분히 길게 써서 기준을 넘깁니다.</article>
    <span>2026.12.06. 오후 5:01</span></body></html>`;
  const naver = extractNaverArticle(html);
  assert.equal(naver.date, "2026-12-06");
  assert.equal(naver.paras.length, 2);
});
