export const DEFAULT_CHAR_LIMIT = 20_000;

export const ALLOWED_SPEAKERS = [
  "ko_female_bv546_uranus_bigtts",
  "en_female_dacey_uranus_bigtts",
  "zh_female_vv_uranus_bigtts",
];

export function charLimit(raw) {
  const limit = Number(raw);
  return Number.isFinite(limit) && limit > 0 ? limit : DEFAULT_CHAR_LIMIT;
}

export function isQuotaError(message, code) {
  const text = `${code || ""} ${message || ""}`;
  return /额度|配额|quota|exceed|insufficient|欠费|余额不足|用尽|耗尽|overdue|not enough credit|package.*exhaust|resource exhausted|out of credit/i.test(text);
}

export function assessTtsQuota({ disabled, exhausted, used, needed, limit }) {
  if (disabled || exhausted || Number(used) + Number(needed) > Number(limit)) {
    return { ok: false, exhausted: true };
  }
  return { ok: true, exhausted: false, used: Number(used) + Number(needed) };
}

export function publicError(message) {
  const cleaned = String(message || "")
    .replace(/bearer\s+\S+/gi, "")
    .replace(/\b(ark_[a-z0-9_]*|sk-[a-z0-9_-]+)\b/gi, "")
    .replace(/[A-Za-z0-9_-]{32,}/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  return cleaned || "语音合成暂时不可用。";
}

export function pickAllowedSpeaker(lang, requested, fallbacks) {
  const fallback = lang === "ko" ? fallbacks.ko : lang === "zh" ? fallbacks.zh : fallbacks.en;
  if (requested && (ALLOWED_SPEAKERS.includes(requested) || Object.values(fallbacks).includes(requested))) return requested;
  return fallback;
}
