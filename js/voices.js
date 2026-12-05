export const VOICES = {
  ko: [{ id: "ko_female_bv546_uranus_bigtts", name: "우란", note: "韩语" }],
  en: [{ id: "en_female_dacey_uranus_bigtts", name: "Dacey", note: "英语" }],
  zh: [{ id: "zh_female_vv_uranus_bigtts", name: "薇薇", note: "中文" }],
};

export function voiceId(settings, lang) {
  const chosen = settings?.voices?.[lang]?.id;
  const list = VOICES[lang] || VOICES.en;
  return list.some((voice) => voice.id === chosen) ? chosen : list[0].id;
}
