import assert from "node:assert/strict";
import test from "node:test";
import { mergeSentences, parseInnertubeCaptionTracks, parseInvidiousCaptions, parseJson3Transcript, parseTrackList, parseTranscriptXml, parseVttTranscript, parseYouTubeId, pickTrack } from "../api/youtube-transcript.js";

test("youtube ids are parsed from every link shape", () => {
  assert.equal(parseYouTubeId("https://youtu.be/-C3M4OBabU8?si=UFf8qOFlqQZ2nnXA"), "-C3M4OBabU8");
  assert.equal(parseYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s"), "dQw4w9WgXcQ");
  assert.equal(parseYouTubeId("https://www.youtube.com/shorts/aqz-KE-bpKQ"), "aqz-KE-bpKQ");
  assert.equal(parseYouTubeId("https://www.youtube.com/embed/aqz-KE-bpKQ"), "aqz-KE-bpKQ");
  assert.equal(parseYouTubeId("aqz-KE-bpKQ"), "aqz-KE-bpKQ");
  assert.equal(parseYouTubeId("https://www.youtube.com/watch?v=short"), "");
  assert.equal(parseYouTubeId("not a link"), "");
});

test("track list prefers manual captions over auto-generated", () => {
  const xml = `<transcript_list><track id="0" name="" lang_code="en" kind="asr"/><track id="1" name="" lang_code="en" kind=""/><track id="2" name="" lang_code="ko" kind=""/></transcript_list>`;
  const tracks = parseTrackList(xml);
  assert.equal(tracks.length, 3);
  assert.equal(pickTrack(tracks, "en").kind, "");
  assert.equal(pickTrack(tracks, "ko").lang_code, "ko");
  assert.equal(pickTrack(tracks, "ja"), null);
  const autoOnly = parseTrackList(`<transcript_list><track id="0" name="" lang_code="ko" kind="asr"/></transcript_list>`);
  assert.equal(pickTrack(autoOnly, "ko").kind, "asr");
});

test("innertube caption tracks parse and prefer manual over auto-generated", () => {
  const player = {
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [
          { baseUrl: "https://example.com/en-asr?x=1", languageCode: "en", kind: "asr", name: { simpleText: "English (auto-generated)" } },
          { baseUrl: "https://example.com/en-manual?x=1", languageCode: "en", name: { simpleText: "English" } },
          { baseUrl: "https://example.com/ko?x=1", languageCode: "ko", name: { simpleText: "한국어" } },
          { languageCode: "ja" }, // no baseUrl — dropped
        ],
      },
    },
  };
  const tracks = parseInnertubeCaptionTracks(player);
  assert.equal(tracks.length, 3);
  assert.equal(tracks[0].kind, "asr");
  assert.equal(tracks[1].name, "English");
  assert.equal(pickTrack(tracks, "en").kind, "");
  assert.equal(pickTrack(tracks, "ko").lang_code, "ko");
  assert.equal(pickTrack(tracks, "ja"), null);
  assert.deepEqual(parseInnertubeCaptionTracks({}), []);
  assert.deepEqual(parseInnertubeCaptionTracks(null), []);
});

test("json3 transcript parses cues, drops music cues, merges into sentences", () => {
  const data = {
    events: [
      { tStartMs: 500, segs: [{ utf8: "[Music]" }] },
      { tStartMs: 1000, segs: [{ utf8: "Hello " }, { utf8: "&amp; welcome" }] },
      { tStartMs: 3000, segs: [{ utf8: "to the show." }] },
      { tStartMs: 5000, segs: [{ utf8: "Let's go!" }] },
      { tStartMs: 7000, segs: [] },
    ],
  };
  const cues = parseJson3Transcript(data);
  assert.equal(cues.length, 3);
  assert.equal(cues[0].text, "Hello & welcome");
  assert.equal(cues[0].start, 1);
  const lines = mergeSentences(cues);
  assert.deepEqual(lines.map((line) => line.text), ["Hello & welcome to the show.", "Let's go!"]);
  assert.deepEqual(parseJson3Transcript({}), []);
  assert.deepEqual(parseJson3Transcript(null), []);
});

test("invidious captions list parses and prefers manual over auto-generated", () => {
  const data = {
    captions: [
      { label: "English (auto-generated)", languageCode: "en", url: "/api/v1/captions/x?label=English+%28auto-generated%29" },
      { label: "English", languageCode: "en", url: "/api/v1/captions/x?label=English" },
      { label: "한국어", languageCode: "ko", url: "/api/v1/captions/x?label=%ED%95%9C%EA%B5%AD%EC%96%B4" },
      { label: "Japanese" }, // no languageCode/url — dropped
    ],
  };
  const tracks = parseInvidiousCaptions(data);
  assert.equal(tracks.length, 3);
  assert.equal(tracks[0].kind, "asr");
  assert.equal(pickTrack(tracks, "en").kind, "");
  assert.equal(pickTrack(tracks, "ko").lang_code, "ko");
  assert.equal(pickTrack(tracks, "ja"), null);
  assert.deepEqual(parseInvidiousCaptions({}), []);
  assert.deepEqual(parseInvidiousCaptions(null), []);
});

test("invidious webvtt parses cues, strips word timings and drops rolling duplicates", () => {
  const vtt = `WEBVTT
Kind: captions
Language: en

00:00:00.320 --> 00:00:18.790

[Music]

00:00:18.800 --> 00:00:21.790
We're<00:00:19.039><c> no</c> strangers

00:00:21.800 --> 00:00:25.950
We're no strangers to
love.<00:00:22.800><c> You</c> know the rules

00:00:25.960 --> 00:00:29.109
We're no strangers to
love. You know the rules and so do
I.`;
  const cues = parseVttTranscript(vtt);
  // Both earlier cues are strict prefixes of the next one, so only the
  // fullest version survives the rolling-duplicate filter.
  assert.equal(cues.length, 1);
  assert.equal(cues[0].text, "We're no strangers to love. You know the rules and so do I.");
  assert.equal(cues[0].start, 25.96);
  const lines = mergeSentences(cues);
  assert.deepEqual(lines.map((line) => line.text), ["We're no strangers to love. You know the rules and so do I."]);
  assert.deepEqual(parseVttTranscript(""), []);
  assert.deepEqual(parseVttTranscript("WEBVTT\n\n"), []);
});

test("caption xml decodes entities, drops music cues, merges into sentences", () => {
  const xml = `<transcript><text start="0.5" dur="1.5">[Music]</text><text start="1.0" dur="2.0">Hello &amp; welcome</text><text start="3.0" dur="2.0">to the show.</text><text start="5.0" dur="2.0">Let&#39;s go!</text><text start="7.0" dur="2.0">안녕하세요</text><text start="9.0" dur="2.0">반갑습니다.</text></transcript>`;
  const cues = parseTranscriptXml(xml);
  assert.equal(cues.length, 5);
  assert.equal(cues[0].text, "Hello & welcome");
  assert.equal(cues[2].text, "Let's go!");
  const lines = mergeSentences(cues);
  assert.deepEqual(lines.map((line) => line.text), ["Hello & welcome to the show.", "Let's go!", "안녕하세요 반갑습니다."]);
  assert.equal(lines[0].start, 1);
  assert.equal(lines[2].start, 7);
});
