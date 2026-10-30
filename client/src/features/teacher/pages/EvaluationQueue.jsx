import PageHeader from "../../../components/common/PageHeader";
import StatCard from "../../../components/common/StatCard";
import EmptyState from "../../../components/common/EmptyState";

const metrics = ["Student", "Exam", "Submitted at", "Status"];
export default function EvaluationQueue() {
  return <section className="feature-page">
    <PageHeader eyebrow="TEACHER WORKSPACE" title="Evaluation queue" description="Review assigned answers and record marks with feedback." />
    <div className="stat-grid">
      {metrics.map((label, index) => <StatCard key={label} label={label} value="—" detail="Connect authorized API records" icon={["◈","◷","✓","↗"][index]} />)}
    </div>
    <section className="panel">
      <div className="panel-heading"><div><h2>Workspace records</h2><p>Only records authorized for your role should appear here.</p></div></div>
      <EmptyState title="No records loaded" description="Connect this workspace to the API and load real records to enable this view." />
    </section>
  </section>;
}
