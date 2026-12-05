import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanArticleText,
  extractBbcTranscript,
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
