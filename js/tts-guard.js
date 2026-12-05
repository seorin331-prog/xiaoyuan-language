export const TTS_QUOTA_KEY = "xyTtsQuotaGone";

export function isTtsLatched(storage) {
  try {
    return storage?.getItem(TTS_QUOTA_KEY) === "1";
  } catch {
    return false;
  }
}

export function latchTts(storage) {
  try {
    storage?.setItem(TTS_QUOTA_KEY, "1");
  } catch {
    /* private mode */
  }
}
