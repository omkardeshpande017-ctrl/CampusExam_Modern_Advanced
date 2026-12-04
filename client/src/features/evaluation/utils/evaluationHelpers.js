/**
 * Pure calculation and serialization helpers for the teacher evaluation workspace.
 */

export function previewGrade(awarded, maxMarks) {
  if (!maxMarks || maxMarks <= 0) return { pct: 0, grade: "—", resultStatus: "Pending" };
  const pct = Math.round((awarded / maxMarks) * 10000) / 100;
  const grade =
    pct >= 90
      ? "O"
      : pct >= 80
        ? "A+"
        : pct >= 70
          ? "A"
          : pct >= 60
            ? "B+"
            : pct >= 50
              ? "B"
              : pct >= 40
                ? "C"
                : "F";
  return { pct, grade, resultStatus: pct >= 40 ? "Pass" : "Fail" };
}

export function mapInitialQuestionMarks(parsedQuestions, existingMarks, examMax) {
  const promptMap = new Map(parsedQuestions.map((q) => [q.questionKey, q]));
  if (existingMarks.length > 0) {
    return existingMarks.map((m) => ({
      questionId: m.questionId || null,
      questionKey: m.questionKey,
      questionLabel: m.questionLabel,
      section: m.section || promptMap.get(m.questionKey)?.section || "General",
      prompt: promptMap.get(m.questionKey)?.prompt || "",
      maxMarks: Number(m.maxMarks || 0),
      awardedMarks: Number(m.awardedMarks || 0),
      status: m.status || "pending",
      markedForRecheck: Boolean(m.markedForRecheck),
      note: m.note || "",
    }));
  }

  const defaultPerQ = parsedQuestions.length === 1 && !parsedQuestions[0].marks ? examMax : 0;
  return parsedQuestions.map((q) => ({
    questionId: q.questionId || null,
    questionKey: q.questionKey,
    questionLabel: q.label,
    section: q.section || "General",
    prompt: q.prompt,
    maxMarks: Number(q.marks || defaultPerQ || Math.round((examMax / parsedQuestions.length) * 10) / 10),
    awardedMarks: 0,
    status: "pending",
    markedForRecheck: false,
    note: "",
  }));
}

export function computeSectionSummary(questionMarks) {
  const map = new Map();
  for (const q of questionMarks) {
    const sec = q.section || "General";
    const cur = map.get(sec) || { section: sec, awarded: 0, max: 0 };
    cur.awarded = Math.round((cur.awarded + Number(q.awardedMarks || 0)) * 100) / 100;
    cur.max = Math.round((cur.max + Number(q.maxMarks || 0)) * 100) / 100;
    map.set(sec, cur);
  }
  return [...map.values()];
}

export function buildEvaluationPayload({
  questionMarks,
  annotations,
  structuredFeedback,
  generalNotes,
  maxMarks,
  extra = {},
}) {
  return {
    questionMarks: questionMarks.map(
      ({
        questionId,
        questionKey,
        questionLabel,
        section,
        maxMarks: m,
        awardedMarks: a,
        status,
        markedForRecheck,
        note,
      }) => ({
        questionId,
        questionKey,
        questionLabel,
        section: section || "General",
        maxMarks: Number(m || 0),
        awardedMarks: Number(a || 0),
        status: status || "pending",
        markedForRecheck: Boolean(markedForRecheck),
        note: note || "",
      })
    ),
    annotations,
    structuredFeedback,
    generalNotes,
    maxMarks: Number(maxMarks),
    ...extra,
  };
}
