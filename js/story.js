export function storyLevels(lang) {
  return lang === "ko"
    ? [["TOPIK 1", "TOPIK 1 入门"], ["TOPIK 2", "TOPIK 2 初级"], ["TOPIK 3", "TOPIK 3 中级"], ["TOPIK 4", "TOPIK 4 中高级"], ["TOPIK 5", "TOPIK 5 高级"], ["TOPIK 6", "TOPIK 6 最高级"]]
    : [["A1 入门", "A1 入门"], ["A2 初级", "A2 初级"], ["B1 中级", "B1 中级"], ["B2 进阶", "B2 进阶"]];
}

export function mapStoryLevel(level, lang) {
  if (lang === "ko") {
    if (/^TOPIK/.test(level || "")) return level;
    return { "A1 入门": "TOPIK 1", "A2 初级": "TOPIK 2", "B1 中级": "TOPIK 3", "B2 进阶": "TOPIK 4" }[level] || "TOPIK 1";
  }
  if (/^A1|^A2|^B1|^B2/.test(level || "")) return level;
  return { "TOPIK 1": "A1 入门", "TOPIK 2": "A2 初级", "TOPIK 3": "B1 中级", "TOPIK 4": "B2 进阶", "TOPIK 5": "B2 进阶", "TOPIK 6": "B2 进阶" }[level] || "A1 入门";
}

export function storyPrompt(lang, type, level, words) {
  const list = words.join(", ");
  if (lang === "ko") {
    const rules = {
      "TOPIK 1": `目标等级：TOPIK 1（입문）。必须严格是入门水平，绝不能写成 TOPIK 2 及以上。
- 只用 해요체。每句尽量不超过 8–10 个词，结构简单。
- 时态以现在时为主，偶可用简单过去时 았/었어요。
- 只允许基础助词：은/는, 이/가, 을/를, 에, 에서, 하고, 의。
- 词汇仅限入门日常：问候、自我介绍、家庭、食物、天气、学校、数字、时间、地点、简单心情。
- 禁止：公司、项目、会议、面试、新闻评论、抽象议论、书面语、长定语、被动、使役、间接引语、-(으)ㄴ/는 것 같다、겠、합니다体长句。
- 即使体裁是职场或面试，也只用 TOPIK 1 能说的话（点餐、问路、简单自我介绍），不要用专业职场韩语。`,
      "TOPIK 2": `目标等级：TOPIK 2（초급）。比入门稍难，但仍是初级，不要写成中级。
- 해요체为主。可用 고, 지만, 아서/어서, 고 싶다, 을 수 있다, 기 때문에 等初级连接。
- 词汇为日常生活、旅行、学校、简单计划；避免专业新闻和抽象论述。
- 句子可稍长，但仍要清楚好懂。`,
      "TOPIK 3": `目标等级：TOPIK 3（중급）。中级日常，可有简单看法，但不要用高级书面语或专业术语堆砌。
- 可用 는데, 기 위해, 기로 하다, 게 되다, 아/어 보이다 等中级语法。
- 词汇覆盖社会生活、校园、基础职场日常，但仍要自然口语化。`,
      "TOPIK 4": "目标等级：TOPIK 4（중고급）。可以讨论工作、社会话题和较完整的叙事，语法更丰富，但避免 TOPIK 5–6 的高度书面或学术表达。",
      "TOPIK 5": "目标等级：TOPIK 5（고급）。可用较正式的书面表达和抽象词汇，论述清楚，接近高级，但不要过分生僻。",
      "TOPIK 6": "目标等级：TOPIK 6（최상급）。自然、地道，可含细腻语气和较复杂从句，仍要适合朗读学习，不要故意用生僻汉字词堆砌。",
    };
    const rule = rules[level] || rules["TOPIK 1"];
    return `你是韩语教材作者。请写一篇原创韩语学习短文。
体裁：${type}
${rule}
硬性要求：
- 全文只用韩语。第一行是短标题，后面 8–12 句。不要 Markdown，不要中文翻译或注释。
- 每个目标词至少出现一次，用自然的活用形（如 있어요、줘요、해요），不要只写原形：${list}
- 如果某个目标词明显高于该等级，请仍用该等级能理解的句式把词放进简单句子里，不要为了这些词升高整篇难度。`;
  }
  const en = {
    "A1 入门": "CEFR A1 beginner. Use only very short, present-tense everyday sentences. Basic words only. No workplace jargon, news commentary, or complex clauses.",
    "A2 初级": "CEFR A2 elementary. Simple past and future are fine. Everyday topics only; keep sentences clear and short.",
    "B1 中级": "CEFR B1 intermediate. Natural connected sentences and simple opinions are fine, but avoid advanced academic style.",
    "B2 进阶": "CEFR B2 upper-intermediate. More detailed narrative and viewpoint are fine, still clear enough for a learner to hear aloud.",
  };
  return `Write an original language-learning text in English. Genre: ${type}. ${en[level] || en["A1 入门"]} Use every target word exactly as written at least once: ${list}. Make it 8-12 natural sentences. First line is a short title. No markdown, no Chinese translation. If a target word is above this level, still keep the rest of the text at the required level.`;
}
