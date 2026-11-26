/**
 * Parses structured Question bank records or approved paperText into
 * sections, grouped questions, subquestions, compulsory/optional flags, and marks.
 */
export function buildExamQuestionModel(exam, structuredQuestions = []) {
  if (Array.isArray(structuredQuestions) && structuredQuestions.length > 0) {
    const items = structuredQuestions.map((q, index) => ({
      questionKey: String(q._id),
      questionId: q._id,
      number: index + 1,
      label: `Q${index + 1}`,
      section: q.section || "Official Questions",
      prompt: q.prompt || q.questionText || q.text || `Question ${index + 1}`,
      instructions: q.instructions || "",
      subquestions: Array.isArray(q.subquestions) ? q.subquestions : [],
      optional: Boolean(q.optional),
      type: q.type || "DESCRIPTIVE",
      marks: Number(q.marks || 0),
      options: Array.isArray(q.options) ? q.options : [],
      rubric: Array.isArray(q.rubric) ? q.rubric : [],
      difficulty: q.difficulty || "MEDIUM",
    }));

    const sectionMap = new Map();
    for (const item of items) {
      if (!sectionMap.has(item.section)) {
        sectionMap.set(item.section, { title: item.section, instructions: "", optionalRule: "", items: [] });
      }
      sectionMap.get(item.section).items.push(item);
    }

    const totalMarks = items.reduce((sum, item) => sum + (item.marks || 0), 0);
    return {
      source: "question_bank",
      sections: [...sectionMap.values()],
      questions: items,
      totalMarks: exam?.maxMarks || totalMarks || 100,
    };
  }

  const rawText = String(exam?.questionPaperText || exam?.paperText || "").trim();
  if (rawText) {
    const parsed = parsePaperText(rawText);
    if (parsed.questions.length > 0) {
      const sumMarks = parsed.questions.reduce((s, q) => s + (q.marks || 0), 0);
      return {
        source: "paper_text",
        sections: parsed.sections,
        questions: parsed.questions,
        totalMarks: exam?.maxMarks || sumMarks || 100,
      };
    }
  }

  const fallbackMarks = Number(exam?.maxMarks || 100);
  const fallback = [
    {
      questionKey: "Q1",
      questionId: null,
      number: 1,
      label: "Q1",
      section: "Examination",
      prompt:
        rawText ||
        exam?.paperInstructions ||
        exam?.instructions ||
        "Write your answers in the digital answer booklet.",
      instructions: "",
      subquestions: [],
      optional: false,
      type: "DESCRIPTIVE",
      marks: fallbackMarks,
      options: [],
      rubric: [],
    },
  ];
  return {
    source: "fallback",
    sections: [{ title: "Examination", instructions: "", optionalRule: "", items: fallback }],
    questions: fallback,
    totalMarks: fallbackMarks,
  };
}

function extractMarks(text) {
  const match =
    text.match(/\((\d+(?:\.\d+)?)\s*(?:marks?|m)\)/i) || text.match(/\[(\d+(?:\.\d+)?)\s*(?:marks?|m)?\]/i);
  return match ? Number(match[1]) : 0;
}

function parsePaperText(text) {
  const lines = text.split(/\r?\n/);
  const sections = [];
  const questions = [];
  let currentSection = { title: "Question Paper", instructions: "", optionalRule: "", items: [] };
  let currentQuestion = null;

  const flushQuestion = () => {
    if (!currentQuestion) return;
    currentQuestion.prompt = currentQuestion.lines.join("\n").trim();
    if (!currentQuestion.marks) {
      currentQuestion.marks = extractMarks(currentQuestion.prompt);
    }
    delete currentQuestion.lines;
    currentSection.items.push(currentQuestion);
    questions.push(currentQuestion);
    currentQuestion = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (currentQuestion) currentQuestion.lines.push("");
      continue;
    }

    const sectionMatch = line.match(/^(?:PART|SECTION)\s+[A-Z0-9]+.*$/i);
    if (sectionMatch) {
      flushQuestion();
      if (currentSection.items.length > 0) sections.push(currentSection);
      const isOptSec = /any\s+\d+|optional|choice/i.test(line);
      currentSection = {
        title: line,
        instructions: isOptSec
          ? "Attempt questions as per section choice instructions."
          : "All questions in this section are compulsory unless noted.",
        optionalRule: isOptSec ? "Choice / Optional Section" : "Compulsory Section",
        items: [],
      };
      continue;
    }

    const qMatch = line.match(/^(?:Q\.?\s*)?(\d{1,2})[.)]\s+(.+)$/i);
    if (qMatch) {
      flushQuestion();
      const num = questions.length + 1;
      const bodyText = qMatch[2];
      const isOptional = /\boptional\b|\bor\b/i.test(line) || /any\s+\d+/i.test(currentSection.title);
      currentQuestion = {
        questionKey: `Q${num}`,
        questionId: null,
        number: num,
        label: `Q${qMatch[1]}`,
        section: currentSection.title,
        lines: [bodyText],
        instructions: "",
        subquestions: [],
        optional: isOptional,
        type: "DESCRIPTIVE",
        marks: extractMarks(line),
        options: [],
        rubric: [],
      };
      continue;
    }

    if (currentQuestion) {
      const subMatch = line.match(/^([a-z]|[ivx]{1,4})[.)]\s+(.+)$/i);
      if (subMatch) {
        currentQuestion.subquestions.push({
          label: `${subMatch[1]})`,
          text: subMatch[2],
          marks: extractMarks(line),
        });
      }
      currentQuestion.lines.push(line);
    } else if (/answer|note|instruction/i.test(line)) {
      currentSection.instructions = currentSection.instructions
        ? `${currentSection.instructions}\n${line}`
        : line;
    }
  }

  flushQuestion();
  if (currentSection.items.length > 0) sections.push(currentSection);

  return { sections, questions };
}
