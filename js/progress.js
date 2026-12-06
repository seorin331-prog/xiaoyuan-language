export const CEFR = ["A1", "A2", "B1", "B2", "C1", "C2"];

export function prevDay(key) {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() - 1);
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

// Grading a word no longer schedules anything: there is no due date and
// no interval. Grade 2 （认识）: streak +1. Grade 1 （模糊）: streak resets.
// Grade 0 （不认识）: streak resets, counts as a miss. Reviews and
// lastReviewed are still recorded (the week report uses them).
// streak counts consecutive correct (grade 2) answers: 1 = 眼熟， 2+ = 掌握.
export function applyGrade(word, grade, today) {
  const next = { ...word, reviews: (word.reviews || 0) + 1, lastGrade: grade, lastReviewed: today };
  if (grade === 0) {
    next.lapses = (word.lapses || 0) + 1;
    next.wrongCount = (word.wrongCount || 0) + 1;
    next.streak = 0;
    next.unstable = true;
    return next;
  }
  if (grade === 1) {
    next.unstable = true;
    next.streak = 0;
    if ((next.lapses || 0) >= 2) next.unstable = true;
    return next;
  }
  next.streak = (word.streak || 0) + 1;
  next.unstable = (next.lapses || 0) >= 2;
  return next;
}

export function familiarity(word) {
  const streak = word?.streak || 0;
  if (streak >= 2) return "掌握";
  if (streak === 1) return "眼熟";
  return "新词";
}

export function isMastered(word) {
  return familiarity(word) === "掌握";
}

export function dayDone(state, day) {
  const prog = state.diaryDays?.[day];
  if (prog?.completedAt) return true;
  // Repair for records whose completedAt was lost in an account merge:
  // step 5 only ever enters a diary day's steps via finishDay (which
  // also stamps completedAt), so all six steps present means the day
  // was finished even when the timestamp is gone.
  return diaryDone(prog);
}

export function dayUnlocked(state, day) {
  if (day < 1 || day > 90) return false;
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
  return words.filter((word) => familiarity(word) === "掌握").length;
}

export function parseCefr(text) {
  const match = String(text || "").toUpperCase().match(/\b(C2|C1|B2|B1|A2|A1)\b/);
  return match ? match[1] : "";
}
