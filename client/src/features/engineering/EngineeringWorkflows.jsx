import React from "react";
import ExamRunner from "../exams/pages/ExamRunner.jsx";

export { FacultyAllocation } from "./components/FacultyAllocation.jsx";
export { PaperSubmission } from "./components/PaperSubmission.jsx";
export { PaperReview } from "./components/PaperReview.jsx";

export function TabletExam(props) {
  return <ExamRunner {...props} />;
}
