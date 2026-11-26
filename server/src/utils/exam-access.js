import ExamPaperSubmission from "../models/ExamPaperSubmission.js";
import FacultyAssignment from "../models/FacultyAssignment.js";

export async function canAccessExamForEvaluation(user, exam) {
  if (!user || !exam) return false;
  if (user.role === "Admin") return true;
  if (user.role === "HOD") {
    return (
      !user.department ||
      !exam.department ||
      String(user.department).toLowerCase() === String(exam.department).toLowerCase()
    );
  }
  if (user.role !== "Teacher") return false;

  const userId = String(user._id);
  if (exam.assignedTeacher && String(exam.assignedTeacher) === userId) return true;
  if (exam.createdBy && String(exam.createdBy) === userId) return true;

  if (exam.paperSubmission) {
    const subId = exam.paperSubmission._id || exam.paperSubmission;
    if (exam.paperSubmission.teacher && String(exam.paperSubmission.teacher) === userId) return true;
    const sub = await ExamPaperSubmission.findById(subId)
      .select("teacher subject course semester section")
      .lean();
    if (sub && String(sub.teacher) === userId) return true;
    if (sub) {
      const assigned = await FacultyAssignment.exists({
        teacher: user._id,
        subject: sub.subject,
        course: sub.course,
        semester: sub.semester,
        section: sub.section || "A",
        active: true,
      });
      if (assigned) return true;
    }
  }

  if (exam.course && exam.semester) {
    const assigned = await FacultyAssignment.exists({
      teacher: user._id,
      course: exam.course,
      semester: exam.semester,
      section: exam.section || "A",
      active: true,
    });
    if (assigned) return true;
  }

  return false;
}

export function isStudentEligibleForExam(user, exam) {
  if (!user || !exam || user.role !== "Student" || user.active === false) return false;
  if (Array.isArray(exam.assignedStudents) && exam.assignedStudents.length > 0) {
    const uid = String(user._id);
    return exam.assignedStudents.some((sid) => String(sid?._id || sid) === uid);
  }
  return true;
}

export async function getAuthorizedTeacherExamIds(user) {
  if (!user) return [];
  const assignments = await FacultyAssignment.find({ teacher: user._id, active: true })
    .select("subject course semester section")
    .lean();
  const submissions = await ExamPaperSubmission.find({ teacher: user._id }).select("_id").lean();
  return {
    userId: user._id,
    assignmentPairs: assignments,
    submissionIds: submissions.map((s) => s._id),
  };
}

/**
 * Batch-filters a list of exams in O(2) DB queries instead of O(N) queries inside loops.
 */
export async function filterExamsAccessibleByUser(user, exams = []) {
  if (!user || !Array.isArray(exams) || exams.length === 0) return [];
  if (user.role === "Admin") return exams;
  if (user.role === "HOD") {
    if (!user.department) return exams;
    const deptLower = String(user.department).toLowerCase();
    return exams.filter((e) => !e?.department || String(e.department).toLowerCase() === deptLower);
  }
  if (user.role !== "Teacher") return [];

  const userId = String(user._id);
  const assignments = await FacultyAssignment.find({ teacher: user._id, active: true })
    .select("subject course semester section")
    .lean();

  const missingSubIds = exams
    .filter((e) => e?.paperSubmission && !e.paperSubmission.subject)
    .map((e) => e.paperSubmission._id || e.paperSubmission);

  const subDocs = missingSubIds.length
    ? await ExamPaperSubmission.find({ _id: { $in: missingSubIds } })
        .select("teacher subject course semester section")
        .lean()
    : [];
  const subMap = new Map(subDocs.map((s) => [String(s._id), s]));

  const hasAssignment = (courseId, semester, section = "A", subjectId = null) =>
    assignments.some(
      (a) =>
        (!subjectId || String(a.subject) === String(subjectId)) &&
        String(a.course) === String(courseId) &&
        Number(a.semester) === Number(semester) &&
        String(a.section || "A") === String(section || "A")
    );

  return exams.filter((exam) => {
    if (!exam) return false;
    if (exam.assignedTeacher && String(exam.assignedTeacher) === userId) return true;
    if (exam.createdBy && String(exam.createdBy) === userId) return true;
    if (exam.paperSubmission) {
      const sub = exam.paperSubmission.subject
        ? exam.paperSubmission
        : subMap.get(String(exam.paperSubmission._id || exam.paperSubmission));
      if (sub) {
        if (sub.teacher && String(sub.teacher) === userId) return true;
        if (hasAssignment(sub.course, sub.semester, sub.section, sub.subject)) return true;
      }
    }
    if (exam.course && exam.semester && hasAssignment(exam.course, exam.semester, exam.section)) {
      return true;
    }
    return false;
  });
}
