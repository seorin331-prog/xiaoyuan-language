export const INTERVALS = [1, 3, 7, 14, 30];
export const CEFR = ["A1", "A2", "B1", "B2", "C1", "C2"];

export function prevDay(key) {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() - 1);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${mm}-${dd}`;
}

export function nextDay(key, n = 1) {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + n);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${mm}-${dd}`;
}

export function weekCount(dates, today) {
  let start = today;
  for (let i = 0; i < 6; i++) start = prevDay(start);
  return dates.filter((date) => date >= start && date <= today).length;
}

export function streakFrom(dates, today) {
  const set = new Set(dates);
  let count = 0;
  let cursor = today;
  while (set.has(cursor)) {
    count += 1;
    cursor = prevDay(cursor);
  }
  return count;
}

export function scheduleWord(word, grade, today) {
  const next = { ...word, reviews: (word.reviews || 0) + 1, lastGrade: grade };
  let index = word.intervalIndex ?? -1;
  if (grade === 0) {
    index = 0;
    next.lapses = (word.lapses || 0) + 1;
    next.unstable = true;
    next.intervalIndex = index;
    next.intervalDays = INTERVALS[0];
    next.due = nextDay(today, INTERVALS[0]);
    return next;
  }
  if (grade === 1) {
    next.unstable = true;
    next.intervalIndex = Math.max(index, 0);
    next.intervalDays = 1;
    next.due = nextDay(today, 1);
    if ((next.lapses || 0) >= 2) next.unstable = true;
    return next;
  }
  index = Math.min(INTERVALS.length - 1, index + 1);
  next.intervalIndex = index;
  next.intervalDays = INTERVALS[index];
  next.due = nextDay(today, INTERVALS[index]);
  next.unstable = (next.lapses || 0) >= 2;
  return next;
}

export function dayDone(state, day) {
  return Boolean(state.diaryDays?.[day]?.completedAt);
}

export function dayUnlocked(state, day) {
  if (day < 1 || day > 7) return false;
  if (day === 1) return true;
  return dayDone(state, day - 1);
}

export function lessonDone(progress) {
  const steps = progress?.steps || [];
  return [0, 1, 2, 3].every((step) => steps.includes(step));
}

export function diaryDone(progress) {
  const steps = progress?.steps || [];
  return [0, 1, 2, 3, 4, 5].every((step) => steps.includes(step));
}

export function recommendLesson(lessons, progressById = {}) {
  let max = -1;
  for (const lesson of lessons) {
    if (lessonDone(progressById[lesson.id])) max = Math.max(max, CEFR.indexOf(lesson.cefr));
  }
  const want = max < 0 ? "A1" : CEFR[Math.min(max + 1, CEFR.length - 1)];
  return lessons.find((lesson) => lesson.cefr === want && !lessonDone(progressById[lesson.id]))
    || lessons.find((lesson) => !lessonDone(progressById[lesson.id]))
    || lessons[0];
}

export function masteredCount(words = []) {
  return words.filter((word) => (word.intervalIndex ?? -1) >= 3).length;
}

export function dueWords(words, today) {
  return words.filter((word) => !word.due || word.due <= today);
}

export function parseCefr(text) {
  const match = String(text || "").toUpperCase().match(/\b(C2|C1|B2|B1|A2|A1)\b/);
  return match ? match[1] : "";
}
