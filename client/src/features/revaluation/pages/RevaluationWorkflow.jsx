import React from "react";
import RevaluationControl from "../../admin/pages/RevaluationControl";
import RevaluationApplications from "../../student/pages/RevaluationApplications";
import RevaluationReviews from "../../teacher/pages/RevaluationReviews";

export default function RevaluationWorkflow({ role = "Student" }) {
  if (role === "Student") return <RevaluationApplications />;
  if (role === "Teacher") return <RevaluationReviews />;
  return <RevaluationControl role={role} />;
}
