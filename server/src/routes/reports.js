import { Router } from "express";
import Exam from "../models/Exam.js";
import ExamAttempt from "../models/ExamAttempt.js";
import ExamPaperSubmission from "../models/ExamPaperSubmission.js";
import FacultyAssignment from "../models/FacultyAssignment.js";
import Department from "../models/Department.js";
import Course from "../models/Course.js";
import Subject from "../models/Subject.js";
import User from "../models/User.js";
import Result from "../models/Result.js";
import Evaluation from "../models/Evaluation.js";
import { RevaluationApplication } from "../models/Revaluation.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

router.get("/overview", allowRoles("Admin", "HOD", "Teacher"), async (req, res, next) => {
  try {
    const [exams, results, revaluations] = await Promise.all([
      Exam.countDocuments(),
      Result.countDocuments(),
      RevaluationApplication.countDocuments({ status: { $in: ["Pending", "In Review"] } }),
    ]);
    const published = await Result.countDocuments({ status: { $in: ["Published", "Revised"] } });
    res.json({ exams, results, pendingRevaluations: revaluations, publishedResults: published });
  } catch (e) {
    next(e);
  }
});

router.get("/institutional", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const deptFilter =
      req.user.role === "HOD" && req.user.department ? req.user.department : req.query.department || "";
    const courseFilterId = req.query.course || "";
    const semesterFilter = req.query.semester ? Number(req.query.semester) : null;
    const subjectFilter = req.query.subject || "";
    const fromDate = req.query.from ? new Date(req.query.from) : null;
    const toDate = req.query.to ? new Date(req.query.to) : null;

    const userDeptQuery = deptFilter ? { department: { $regex: deptFilter, $options: "i" } } : {};
    const examQuery = {};
    if (deptFilter) examQuery.department = { $regex: deptFilter, $options: "i" };
    if (courseFilterId) examQuery.course = courseFilterId;
    if (semesterFilter) examQuery.semester = semesterFilter;
    if (subjectFilter) examQuery.subject = { $regex: subjectFilter, $options: "i" };
    if (fromDate || toDate) {
      examQuery.scheduledAt = {};
      if (fromDate && Number.isFinite(fromDate.getTime())) examQuery.scheduledAt.$gte = fromDate;
      if (toDate && Number.isFinite(toDate.getTime())) examQuery.scheduledAt.$lte = toDate;
    }

    const [departments, courses, subjects, users, exams, allocations] = await Promise.all([
      Department.find(deptFilter ? { name: { $regex: deptFilter, $options: "i" } } : {})
        .populate("hod", "name email")
        .lean(),
      Course.find().populate("department", "name code").lean(),
      Subject.find().populate("course", "name code").lean(),
      User.find({ active: true, ...userDeptQuery })
        .select("role department course semester section")
        .lean(),
      Exam.find(examQuery)
        .populate("course", "name code")
        .populate("paperSubmission", "maxMarks status")
        .lean(),
      FacultyAssignment.find({ active: true })
        .populate("teacher", "name department")
        .populate("subject", "name code credits")
        .populate("course", "name code department")
        .lean(),
    ]);

    const scopedCourses = deptFilter
      ? courses.filter((c) => c.department?.name?.toLowerCase().includes(deptFilter.toLowerCase()))
      : courses;
    const scopedCourseIds = new Set(scopedCourses.map((c) => String(c._id)));
    const scopedSubjects = subjects.filter(
      (s) => !deptFilter || scopedCourseIds.has(String(s.course?._id || s.course))
    );
    const scopedAllocations = allocations.filter(
      (a) => !deptFilter || scopedCourseIds.has(String(a.course?._id || a.course))
    );

    const examIds = exams.map((e) => e._id);
    const [attempts, evals, results, pendingPapers] = await Promise.all([
      ExamAttempt.find({ exam: { $in: examIds } })
        .select("exam status submittedAt")
        .lean(),
      Evaluation.find({ exam: { $in: examIds } })
        .select("exam status")
        .lean(),
      Result.find({ exam: { $in: examIds } })
        .populate("exam", "title subject department semester course")
        .populate("student", "department")
        .lean(),
      ExamPaperSubmission.countDocuments({
        ...(deptFilter ? { course: { $in: [...scopedCourseIds] } } : {}),
        status: { $in: ["Submitted", "Under Review", "Changes Requested"] },
      }),
    ]);

    const now = Date.now();
    const activeExams = exams.filter((e) => {
      const s = new Date(e.scheduledAt).getTime();
      const end = s + Number(e.durationMinutes || 60) * 60000;
      return ["Scheduled", "Active"].includes(e.status) && now >= s && now <= end;
    }).length;
    const upcomingExams = exams.filter(
      (e) => ["Scheduled", "Active"].includes(e.status) && new Date(e.scheduledAt).getTime() > now
    ).length;
    const completedExams = exams.filter((e) => ["Completed", "Published"].includes(e.status)).length;
    const submittedAttempts = attempts.filter((a) => a.status === "Submitted").length;
    const pubResList = results.filter((r) => ["Published", "Revised"].includes(r.status));
    const publishedResults = pubResList.length;
    const avgPctAll = pubResList.length
      ? Math.round(
          (pubResList.reduce((s, r) => s + (r.maxMarks > 0 ? (r.marksObtained / r.maxMarks) * 100 : 0), 0) /
            pubResList.length) *
            10
        ) / 10
      : 0;
    const passPctAll = pubResList.length
      ? Math.round(
          (pubResList.filter((r) => r.maxMarks > 0 && (r.marksObtained / r.maxMarks) * 100 >= 40).length /
            pubResList.length) *
            1000
        ) / 10
      : 0;

    const totalTeachersCount = users.filter((u) => u.role === "Teacher").length;
    const totalHodsCount = users.filter((u) => u.role === "HOD").length;

    const kpis = {
      totalStudents: users.filter((u) => u.role === "Student").length,
      totalTeachers: totalTeachersCount,
      totalHods: totalHodsCount,
      totalFaculty: totalTeachersCount + totalHodsCount,
      totalDepartments: departments.length,
      totalCourses: scopedCourses.length,
      totalSubjects: scopedSubjects.length,
      totalExams: exams.length,
      scheduledExams: activeExams + upcomingExams,
      activeExams,
      upcomingExams,
      completedExams,
      pendingPaperApprovals: pendingPapers,
      pendingEvaluations: submittedAttempts,
      publishedResults,
      averagePercentage: avgPctAll,
      passPercentage: passPctAll,
    };

    // Academic breakdowns
    const deptCounts = new Map();
    const courseCounts = new Map();
    for (const u of users.filter((x) => x.role === "Student")) {
      const d = u.department || "Unassigned";
      deptCounts.set(d, (deptCounts.get(d) || 0) + 1);
      if (u.course) {
        const cid = String(u.course);
        courseCounts.set(cid, (courseCounts.get(cid) || 0) + 1);
      }
    }

    // Result aggregations (Published / Revised / Approved / Draft)
    const aggGroup = (items, keyFn) => {
      const map = new Map();
      for (const r of items) {
        const key = keyFn(r) || "General";
        const cur = map.get(key) || {
          label: key,
          appeared: 0,
          passed: 0,
          totalMarks: 0,
          totalMax: 0,
          highest: 0,
          lowest: 100,
        };
        const pct = r.maxMarks > 0 ? (r.marksObtained / r.maxMarks) * 100 : 0;
        cur.appeared++;
        if (pct >= 40) cur.passed++;
        cur.totalMarks += r.marksObtained;
        cur.totalMax += r.maxMarks;
        cur.highest = Math.max(cur.highest, Math.round(pct * 10) / 10);
        cur.lowest = Math.min(cur.lowest, Math.round(pct * 10) / 10);
        map.set(key, cur);
      }
      return [...map.values()].map((g) => ({
        label: g.label,
        appeared: g.appeared,
        passed: g.passed,
        passPct: g.appeared ? Math.round((g.passed / g.appeared) * 1000) / 10 : 0,
        avgPct: g.totalMax ? Math.round((g.totalMarks / g.totalMax) * 1000) / 10 : 0,
        highestPct: g.appeared ? g.highest : 0,
        lowestPct: g.appeared ? g.lowest : 0,
      }));
    };

    const courseNameById = new Map(courses.map((c) => [String(c._id), `${c.code} · ${c.name}`]));

    const examinationRows = exams.map((ex) => {
      const exAtt = attempts.filter((a) => String(a.exam) === String(ex._id));
      const exEvals = evals.filter((ev) => String(ev.exam) === String(ex._id));
      const assigned = ex.assignedStudents?.length || exAtt.length;
      const submitted = exAtt.filter((a) => ["Submitted", "Evaluated"].includes(a.status)).length;
      return {
        _id: ex._id,
        title: ex.title,
        subject: ex.subject,
        subjectCode: ex.subjectCode || "",
        department: ex.department || "",
        course: ex.course?.code || "",
        semester: ex.semester || "",
        section: ex.section || "A",
        scheduledAt: ex.scheduledAt,
        status: ex.status,
        assignedCount: assigned,
        startedCount: exAtt.length,
        submittedCount: submitted,
        evaluatedCount: exEvals.filter((e) => e.status === "Completed").length,
        participationPct: assigned > 0 ? Math.round((submitted / assigned) * 100) : 0,
      };
    });

    res.json({
      generatedAt: new Date().toISOString(),
      scope: deptFilter || "All Departments",
      kpis,
      academic: {
        departmentStudents: [...deptCounts.entries()].map(([department, count]) => ({ department, count })),
        courseEnrollment: scopedCourses.map((c) => ({
          course: c.name,
          code: c.code,
          count: courseCounts.get(String(c._id)) || 0,
        })),
        subjectCount: scopedSubjects.length,
        facultyAllocations: scopedAllocations.length,
      },
      examinations: examinationRows,
      results: {
        subjectPerformance: aggGroup(results, (r) => r.subject),
        coursePerformance: aggGroup(results, (r) => courseNameById.get(String(r.exam?.course)) || "General"),
        semesterPerformance: aggGroup(results, (r) =>
          r.exam?.semester ? `Semester ${r.exam.semester}` : "Unassigned"
        ),
        departmentPerformance: aggGroup(
          results,
          (r) => r.exam?.department || r.student?.department || "General"
        ),
      },
    });
  } catch (e) {
    next(e);
  }
});

router.get("/results.csv", allowRoles("Admin", "HOD"), async (req, res, next) => {
  try {
    const results = await Result.find()
      .populate("student", "studentId department")
      .populate("exam", "title department semester")
      .limit(5000)
      .lean();
    const scoped =
      req.user.role === "HOD" && req.user.department
        ? results.filter(
            (r) =>
              !r.exam?.department || r.exam.department.toLowerCase() === req.user.department.toLowerCase()
          )
        : results;

    const escape = (v) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
    };
    const rows = [
      ["Student ID", "Department", "Exam", "Subject", "Marks", "Maximum", "Grade", "Status"],
      ...scoped.map((r) => [
        r.student?.studentId ||
          String(r.student?._id || "")
            .slice(-8)
            .toUpperCase(),
        r.student?.department || r.exam?.department || "",
        r.exam?.title,
        r.subject,
        r.marksObtained,
        r.maxMarks,
        r.grade || "",
        r.status,
      ]),
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="campusexam-results-summary.csv"');
    res.send(rows.map((row) => row.map(escape).join(",")).join("\n"));
  } catch (e) {
    next(e);
  }
});

export default router;
