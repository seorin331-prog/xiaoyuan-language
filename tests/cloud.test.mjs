import assert from "node:assert/strict";
import test from "node:test";
import {
  decideSync,
  formatSyncTime,
  isEmptyState,
  mergeNickname,
  syncStatusText,
  translateAuthError,
  translateSyncError,
  validateEmail,
  validatePassword,
} from "../js/cloud.js";
import { snapshotState } from "../js/store.js";

test("isEmptyState: only real learning counts as non-empty", () => {
  assert.equal(isEmptyState(null), true);
  assert.equal(isEmptyState({}), true);
  assert.equal(isEmptyState({ diaryDays: {}, lessons: {}, words: { ko: [], en: [] }, checkins: [] }), true);
  assert.equal(isEmptyState({ diaryDays: { 1: { steps: [0] } }, lessons: {}, words: { ko: [], en: [] }, checkins: [] }), false);
  assert.equal(isEmptyState({ diaryDays: {}, lessons: { abc: { steps: [0] } }, words: { ko: [], en: [] }, checkins: [] }), false);
  assert.equal(isEmptyState({ diaryDays: {}, lessons: {}, words: { ko: [{ word: "안녕" }], en: [] }, checkins: [] }), false);
  assert.equal(isEmptyState({ diaryDays: {}, lessons: {}, words: { ko: [], en: [] }, checkins: [{ date: "2026-12-06" }] }), false);
  // Settings alone (e.g. just switching language) do not count as learning.
  assert.equal(isEmptyState({ diaryDays: {}, lessons: {}, words: { ko: [], en: [] }, checkins: [], activeLang: "en" }), true);
});

test("decideSync: no cloud row uploads local, empty local downloads cloud", () => {
  assert.deepEqual(
    decideSync({ localEmpty: false, localUpdatedAt: 1000, cloudRow: null }),
    { action: "push", reason: "no-cloud-row" },
  );
  assert.deepEqual(
    decideSync({ localEmpty: true, localUpdatedAt: 0, cloudRow: null }),
    { action: "push", reason: "no-cloud-row" },
  );
  assert.deepEqual(
    decideSync({ localEmpty: true, localUpdatedAt: 1000, cloudRow: { data: {}, updated_at: "2026-12-05T00:00:00Z" } }),
    { action: "pull", reason: "local-empty" },
  );
});

test("decideSync: newer side wins, equal means in sync", () => {
  const cloudNewer = { data: {}, updated_at: "2026-12-06T12:00:00Z" };
  const cloudOlder = { data: {}, updated_at: "2026-12-05T12:00:00Z" };
  const localMs = Date.parse("2026-12-06T00:00:00Z");
  assert.deepEqual(
    decideSync({ localEmpty: false, localUpdatedAt: localMs, cloudRow: cloudNewer }),
    { action: "pull", reason: "cloud-newer" },
  );
  assert.deepEqual(
    decideSync({ localEmpty: false, localUpdatedAt: localMs, cloudRow: cloudOlder }),
    { action: "push", reason: "local-newer" },
  );
  assert.deepEqual(
    decideSync({ localEmpty: false, localUpdatedAt: localMs, cloudRow: { data: {}, updated_at: "2026-12-06T00:00:00Z" } }),
    { action: "none", reason: "in-sync" },
  );
  // An unreadable cloud timestamp is treated as "very old", so local wins.
  assert.deepEqual(
    decideSync({ localEmpty: false, localUpdatedAt: localMs, cloudRow: { data: {}, updated_at: "not-a-date" } }),
    { action: "push", reason: "local-newer" },
  );
});

test("snapshotState: deep copy without upload blob URLs", () => {
  const source = {
    version: 2,
    imports: [{ id: "a", blobUrl: "blob:https://example/1", title: "t" }],
    words: { ko: [], en: [] },
  };
  const copy = snapshotState(source);
  assert.equal(copy.imports[0].blobUrl, undefined);
  assert.equal(copy.imports[0].title, "t");
  copy.imports[0].title = "changed";
  assert.equal(source.imports[0].title, "t");
});

test("validateEmail / validatePassword", () => {
  assert.equal(validateEmail("xiao@example.com"), true);
  assert.equal(validateEmail("xiao@example"), false);
  assert.equal(validateEmail("not an email"), false);
  assert.equal(validateEmail(""), false);
  assert.equal(validateEmail("  xiao@example.com  "), true);
  assert.equal(validatePassword("123456"), true);
  assert.equal(validatePassword("12345"), false);
  assert.equal(validatePassword(""), false);
});

test("translateAuthError: Supabase English errors become plain Chinese", () => {
  assert.equal(translateAuthError({ message: "Invalid login credentials" }), "邮箱或密码不对，请再试一次。");
  assert.equal(translateAuthError({ message: "User already registered" }), "这个邮箱已经注册过了，请直接登录。");
  assert.equal(translateAuthError({ message: "Password should be at least 6 characters" }), "密码至少要 6 位。");
  assert.equal(translateAuthError({ message: "Email rate limit exceeded" }), "试得太频繁了，请过一会儿再试。");
  assert.equal(translateAuthError({ message: "Failed to fetch" }), "网络连不上云端，学习记录还保存在这台设备。");
  assert.equal(translateAuthError(null), "登录失败，请检查邮箱密码后重试。");
  assert.match(translateAuthError({ message: "Something odd happened" }), /登录失败/);
  assert.equal(translateAuthError({ message: "Something odd happened" }), "登录失败，请检查邮箱密码后重试。");
});

test("translateSyncError: sync failures stay plain Chinese, never raw DB text", () => {
  assert.equal(translateSyncError({ message: "Failed to fetch" }), "网络连不上云端，学习记录还保存在这台设备。");
  assert.equal(
    translateSyncError({ message: 'insert or update on table "user_progress" violates foreign key constraint "user_progress_user_id_fkey"' }),
    "账号出了点问题，请退出后重新登录，学习记录还保存在这台设备。",
  );
  assert.equal(translateSyncError({ message: "42501 permission denied" }), "账号出了点问题，请退出后重新登录，学习记录还保存在这台设备。");
  const fallback = translateSyncError({ message: "Something odd happened" });
  assert.equal(fallback, "同步失败，学习记录还保存在这台设备，稍后再试。");
  assert.doesNotMatch(fallback, /user_progress|foreign key|登录失败/);
});

test("syncStatusText: every status has a plain-Chinese line", () => {
  assert.equal(syncStatusText("logged-out", 0), "未登录 · 学习记录只保存在这台设备");
  assert.equal(syncStatusText("syncing", 0), "同步中…");
  assert.match(syncStatusText("synced", Date.parse("2026-12-06T11:05:00+08:00")), /^已同步 · \d{2}:\d{2}$/);
  assert.equal(syncStatusText("synced", 0), "已同步");
  assert.equal(syncStatusText("failed", 0), "同步失败，已保留本地记录");
  assert.equal(syncStatusText("offline", 0), "连不上云端，学习记录还保存在这台设备");
  assert.match(formatSyncTime(Date.parse("2026-12-06T09:04:00+08:00")), /^\d{2}:\d{2}$/);
  assert.equal(formatSyncTime(0), "");
});

test("isEmptyState: a changed nickname counts as content", () => {
  const empty = { diaryDays: {}, lessons: {}, words: { ko: [], en: [] }, checkins: [] };
  assert.equal(isEmptyState({ ...empty, user: { nickname: "小源的同学" } }), true, "the default nickname is not content");
  assert.equal(isEmptyState({ ...empty, user: { nickname: "" } }), true);
  assert.equal(isEmptyState({ ...empty, user: { nickname: "弋杨" } }), false, "a nickname-only record is no longer 'empty', so login will not force a pull over it");
});

test("mergeNickname: a local nickname survives a pull over a default cloud one", () => {
  assert.equal(mergeNickname("弋杨", "小源的同学"), "弋杨");
  assert.equal(mergeNickname("弋杨", ""), "弋杨");
  assert.equal(mergeNickname("弋杨", "小源"), "小源", "a cloud nickname set somewhere deliberately wins");
  assert.equal(mergeNickname("小源的同学", "小源"), "小源");
  assert.equal(mergeNickname("小源的同学", "小源的同学"), "小源的同学");
  assert.equal(mergeNickname("", ""), "小源的同学");
});

test("decideSync: a nickname-only local record is pushed when local is newer, not pulled", () => {
  // isEmptyState now returns false for it, so the timestamp comparison runs.
  assert.deepEqual(
    decideSync({ localEmpty: false, localUpdatedAt: Date.parse("2026-12-06T00:00:00Z"), cloudRow: { data: {}, updated_at: "2026-12-05T00:00:00Z" } }),
    { action: "push", reason: "local-newer" },
  );
});
