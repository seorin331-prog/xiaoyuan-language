const STRINGS = {
  zh: {
    home: "首页", study: "学习", vocab: "生词", review: "复习", me: "我的",
    today: "今天的学习", book: "生词本", progress: "进度与打卡", checkin: "打卡",
    start: "开始", continue: "继续", locked: "未解锁", passed: "已通过",
    add: "加入生词本", know: "认识", fuzzy: "模糊", dont: "不认识", flip: "翻面",
    play: "播放", stop: "停止", loop: "本句循环", speed: "语速",
    capOff: "关闭字幕", capSrc: "只看原文", capBi: "双语字幕",
    next: "下一步", prev: "上一步", done: "完成", save: "保存",
    shadow: "跟读", export: "导出", search: "搜索", settings: "设置",
    notConnected: "尚未连接", retry: "重试", upload: "上传", generate: "生成练习",
    library: "内容库", drama: "剧集", podcast: "播客", passive: "熏听",
    import: "导入", radio: "电台", cafe: "咖啡馆", owl: "解词屋",
    grammar: "语法库", shop: "词汇商店", reading: "书店", practice: "综合练习",
    hangul: "40音", diary: "韩语日记", stats: "统计", quotaTitle: "朗读额度已用完",
    micNeed: "跟读需要麦克风", aiDown: "AI 暂时不可用",
    tasks: "今天要做的", streak: "连续打卡", minutes: "学习分钟", words: "掌握的词",
  },
  en: {
    home: "Home", study: "Study", vocab: "Words", review: "Review", me: "Me",
    today: "Today", book: "Word book", progress: "Progress", checkin: "Check in",
    start: "Start", continue: "Continue", locked: "Locked", passed: "Passed",
    add: "Save word", know: "Know", fuzzy: "Fuzzy", dont: "Don't know", flip: "Flip",
    play: "Play", stop: "Stop", loop: "Loop line", speed: "Speed",
    capOff: "Subtitles off", capSrc: "Source", capBi: "Bilingual",
    next: "Next", prev: "Back", done: "Done", save: "Save",
    shadow: "Shadow", export: "Export", search: "Search", settings: "Settings",
    notConnected: "Not connected yet", retry: "Retry", upload: "Upload", generate: "Generate",
    library: "Library", drama: "Drama", podcast: "Podcasts", passive: "Passive",
    import: "Import", radio: "Radio", cafe: "Café", owl: "Owl notes",
    grammar: "Grammar", shop: "Word shop", reading: "Reading", practice: "Practice",
    hangul: "Hangul", diary: "Korean diary", stats: "Stats", quotaTitle: "Read-aloud quota used up",
    micNeed: "Shadowing needs the microphone", aiDown: "AI is unavailable",
    tasks: "Today", streak: "Streak", minutes: "Minutes", words: "Words mastered",
  },
  ko: {
    home: "홈", study: "학습", vocab: "단어", review: "복습", me: "내 정보",
    today: "오늘의 학습", book: "단어장", progress: "진도와 출석", checkin: "출석",
    start: "시작", continue: "계속", locked: "잠김", passed: "통과",
    add: "단어장에 넣기", know: "알아요", fuzzy: "아리송", dont: "몰라요", flip: "뒤집기",
    play: "재생", stop: "정지", loop: "이 문장 반복", speed: "속도",
    capOff: "자막 끄기", capSrc: "원문", capBi: "이중 자막",
    next: "다음", prev: "이전", done: "완료", save: "저장",
    shadow: "쉐도잉", export: "내보내기", search: "검색", settings: "설정",
    notConnected: "아직 연결되지 않음", retry: "다시 시도", upload: "올리기", generate: "연습 만들기",
    library: "자료", drama: "드라마", podcast: "팟캐스트", passive: "흘려듣기",
    import: "가져오기", radio: "라디오", cafe: "카페", owl: "풀이집",
    grammar: "문법", shop: "단어 상점", reading: "읽기", practice: "연습",
    hangul: "40음", diary: "한국어 일기", stats: "통계", quotaTitle: "읽기 한도를 모두 썼어요",
    micNeed: "따라 읽으려면 마이크가 필요해요", aiDown: "AI를 사용할 수 없어요",
    tasks: "오늘 할 일", streak: "연속 출석", minutes: "학습 분", words: "익힌 단어",
  },
};

export function t(key, lang = "zh") {
  return STRINGS[lang]?.[key] || STRINGS.zh[key] || key;
}

export function chrome(lang) {
  return STRINGS[lang] || STRINGS.zh;
}
