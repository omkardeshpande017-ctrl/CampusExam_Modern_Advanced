import { Router } from "express";
import Exam from "../models/Exam.js";
import Result from "../models/Result.js";
import { RevaluationApplication } from "../models/Revaluation.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";
const router=Router();router.use(requireAuth);
router.get("/overview",allowRoles("Admin","HOD","Teacher"),async(req,res,next)=>{try{const [exams,results,revaluations]=await Promise.all([Exam.countDocuments(),Result.countDocuments(),RevaluationApplication.countDocuments({status:{$in:["Pending","In Review"]}})]);const published=await Result.countDocuments({status:{$in:["Published","Revised"]}});res.json({exams,results,pendingRevaluations:revaluations,publishedResults:published})}catch(e){next(e)}});
router.get("/results.csv",allowRoles("Admin","HOD"),async(req,res,next)=>{try{const results=await Result.find().populate("student","name email").populate("exam","title").limit(5000).lean();const escape=v=>{const s=String(v??"");return /[",\n]/.test(s)?`"${s.replaceAll('"','""')}"`:s};const rows=[["Student","Email","Exam","Subject","Marks","Maximum","Status"],...results.map(r=>[r.student?.name,r.student?.email,r.exam?.title,r.subject,r.marksObtained,r.maxMarks,r.status])];res.setHeader("Content-Type","text/csv; charset=utf-8");res.setHeader("Content-Disposition",'attachment; filename="campusexam-results.csv"');res.send(rows.map(row=>row.map(escape).join(",")).join("\n"))}catch(e){next(e)}});
export default router;
