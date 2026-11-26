import React, { useState } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  GraduationCap,
  Layers,
  Lock,
  Mail,
  MapPin,
  Menu,
  PenTool,
  Phone,
  Save,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Secure Role-Based Access",
    description:
      "Server-enforced access boundaries isolate Administration, HOD, Teacher evaluations, and Student exam workspaces.",
  },
  {
    icon: PenTool,
    title: "Digital Handwritten Examinations",
    description:
      "Smooth stylus and touch canvas tailored for iPads, Android tablets, and laptops with zoom and palm rejection.",
  },
  {
    icon: BookOpen,
    title: "Smart Answer Booklets",
    description:
      "Multi-page ruled university answer sheets mapped per question with visit, answered, and review indicators.",
  },
  {
    icon: Save,
    title: "Automated Answer Saving",
    description:
      "Debounced vector autosave, local IndexedDB resilience, and conflict-safe background synchronization.",
  },
  {
    icon: ClipboardCheck,
    title: "Faculty Evaluation",
    description:
      "Dedicated script correction suite with red-ink annotations, question-wise scoring, rubrics, and locked submissions.",
  },
  {
    icon: CalendarClock,
    title: "Examination Scheduling",
    description:
      "Paper-approval gating, cohort conflict checks, eligible student allocation, and server-authoritative timers.",
  },
  {
    icon: FileCheck2,
    title: "Result Management",
    description:
      "Two-step approval and publication workflows with student transcripts, feedback access, and versioned revaluations.",
  },
  {
    icon: BarChart3,
    title: "Institutional Analytics",
    description:
      "Real-time exam participation monitoring, department reports, faculty workload tracking, and verifiable audit trails.",
  },
];

const WORKFLOW_STEPS = [
  {
    role: "01 · ADMIN",
    title: "Institutional Governance",
    detail:
      "Configures departments, courses, semesters, users, faculty allocations, exam schedules, and official result publication.",
  },
  {
    role: "02 · HOD",
    title: "Departmental Supervision",
    detail:
      "Reviews submitted faculty question papers within their department, monitors live exam turnout, and tracks course performance.",
  },
  {
    role: "03 · TEACHER",
    title: "Paper Setting & Correction",
    detail:
      "Authors question papers from allotted subjects, evaluates submitted handwritten scripts with digital annotations, and awards marks.",
  },
  {
    role: "04 · STUDENT",
    title: "Handwritten Tablet Exam",
    detail:
      "Reads verified question papers, writes multi-page handwritten answers offline-safe, submits on time, and reviews published results.",
  },
];

export default function LandingPage({ institution, onOpenAuth, onOpenLegal }) {
  const [mobileMenu, setMobileMenu] = useState(false);

  const brandName = institution?.institutionName || "CampusExam University Portal";
  const tagline = institution?.tagline || "One Campus. Every Exam, In Sync.";
  const aboutText =
    institution?.aboutText ||
    "CampusExam is a digital university examination and academic operations platform uniting academic governance, tablet handwriting assessments, faculty correction, and official result management.";

  const scrollTo = (id) => {
    setMobileMenu(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="portal-site">
      <header className="portal-header">
        <div className="portal-container portal-header-inner">
          <a
            href="#home"
            className="portal-logo"
            onClick={(e) => {
              e.preventDefault();
              scrollTo("home");
            }}
          >
            <span className="portal-logo-mark">
              <GraduationCap size={20} />
            </span>
            <span>
              <b>CampusExam</b>
              <small>{institution?.cellName || "Examination Portal"}</small>
            </span>
          </a>

          <nav className={`portal-nav ${mobileMenu ? "open" : ""}`} aria-label="Primary navigation">
            <a
              href="#home"
              onClick={(e) => {
                e.preventDefault();
                scrollTo("home");
              }}
            >
              Home
            </a>
            <a
              href="#features"
              onClick={(e) => {
                e.preventDefault();
                scrollTo("features");
              }}
            >
              Features
            </a>
            <a
              href="#how-it-works"
              onClick={(e) => {
                e.preventDefault();
                scrollTo("how-it-works");
              }}
            >
              How It Works
            </a>
            <a
              href="#about"
              onClick={(e) => {
                e.preventDefault();
                scrollTo("about");
              }}
            >
              About
            </a>
            <a
              href="#contact"
              onClick={(e) => {
                e.preventDefault();
                scrollTo("contact");
              }}
            >
              Contact
            </a>
            <button
              type="button"
              className="portal-btn portal-btn-primary"
              onClick={() => onOpenAuth("login")}
            >
              Sign In <ArrowRight size={15} />
            </button>
          </nav>

          <button
            type="button"
            className="portal-menu-toggle"
            aria-label="Toggle site navigation"
            onClick={() => setMobileMenu((v) => !v)}
          >
            {mobileMenu ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      <main>
        <section id="home" className="portal-hero">
          <div className="portal-container portal-hero-grid">
            <div className="portal-hero-copy">
              <div className="portal-eyebrow">{brandName}</div>
              <h1>{tagline}</h1>
              <p className="portal-hero-lead">
                Manage examinations, handwritten digital answer sheets, faculty evaluations and academic
                results through one connected campus platform.
              </p>
              <div className="portal-hero-actions">
                <button
                  type="button"
                  className="portal-btn portal-btn-primary portal-btn-lg"
                  onClick={() => onOpenAuth("login")}
                >
                  Sign In to Portal <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  className="portal-btn portal-btn-secondary portal-btn-lg"
                  onClick={() => scrollTo("features")}
                >
                  Explore Features
                </button>
              </div>
              <div className="portal-hero-pillars">
                <span>
                  <CheckCircle2 size={15} /> Admin · HOD · Teacher · Student
                </span>
                <span>
                  <CheckCircle2 size={15} /> Tablet Stylus &amp; Offline Sync
                </span>
                <span>
                  <CheckCircle2 size={15} /> Audited Marks &amp; Publication
                </span>
              </div>
            </div>

            <div
              className="portal-hero-visual"
              aria-label="Digital examination platform architecture preview"
            >
              <div className="portal-preview-window">
                <div className="portal-preview-bar">
                  <span className="preview-dot" />
                  <span className="preview-dot" />
                  <span className="preview-dot" />
                  <small>CampusExam · Examination Lifecycle</small>
                </div>
                <div className="portal-preview-body">
                  <div className="preview-stage-card">
                    <Layers size={18} />
                    <div>
                      <b>1. Approved Examination Cell Setup</b>
                      <small>Departments, Faculty Allocations &amp; Approved Question Papers</small>
                    </div>
                    <span className="preview-tag">Verified</span>
                  </div>
                  <div className="preview-stage-card active">
                    <PenTool size={18} />
                    <div>
                      <b>2. Live Tablet Answer Booklet</b>
                      <small>Vector Strokes · Question Palette · IndexedDB &amp; Server Sync</small>
                    </div>
                    <span className="preview-tag blue">Synced</span>
                  </div>
                  <div className="preview-stage-card">
                    <ClipboardCheck size={18} />
                    <div>
                      <b>3. Blind-Safe Evaluation &amp; Annotations</b>
                      <small>Question-wise Marks · Revision Audit Trail · Controlled Publication</small>
                    </div>
                    <span className="preview-tag">Published</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="portal-section">
          <div className="portal-container">
            <div className="portal-section-head">
              <span className="portal-eyebrow">CAPABILITIES</span>
              <h2>Built for End-to-End Academic Examination Operations</h2>
              <p>
                Every phase of the campus examination cycle runs through one role-aware institutional system.
              </p>
            </div>
            <div className="portal-feature-grid">
              {FEATURES.map((item) => {
                const Icon = item.icon;
                return (
                  <article key={item.title} className="portal-feature-card">
                    <span className="portal-feature-icon">
                      <Icon size={20} />
                    </span>
                    <h3>{item.title}</h3>
                    <p>{item.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="portal-section portal-section-alt">
          <div className="portal-container">
            <div className="portal-section-head">
              <span className="portal-eyebrow">WORKFLOW</span>
              <h2>How It Works Across Your Institution</h2>
              <p>
                Clear institutional handoffs from curriculum configuration to final student result sheets.
              </p>
            </div>
            <div className="portal-workflow-grid">
              {WORKFLOW_STEPS.map((step) => (
                <article key={step.role} className="portal-workflow-card">
                  <span className="portal-step-badge">{step.role}</span>
                  <h3>{step.title}</h3>
                  <p>{step.detail}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="about" className="portal-section">
          <div className="portal-container portal-about-grid">
            <div>
              <span className="portal-eyebrow">ABOUT THE PLATFORM</span>
              <h2>Digital Examination Operations for Universities &amp; Colleges</h2>
              <p className="portal-about-copy">{aboutText}</p>
              <div className="portal-about-points">
                <div>
                  <Users size={17} /> <span>Unified accounts managed by institutional administrators</span>
                </div>
                <div>
                  <Lock size={17} />{" "}
                  <span>Immutable submitted answer scripts &amp; auditable evaluation revisions</span>
                </div>
                <div>
                  <ShieldCheck size={17} />{" "}
                  <span>Controlled visibility: draft evaluations and papers stay private until release</span>
                </div>
              </div>
            </div>

            <div id="contact" className="portal-contact-card">
              <span className="portal-eyebrow">EXAMINATION CELL SUPPORT</span>
              <h3>Institutional Contact Information</h3>
              <p>
                For examination schedules, account activation, or password support, contact your
                institution&apos;s examination administrator.
              </p>
              <div className="portal-contact-list">
                <div>
                  <Mail size={16} />
                  <span>
                    <b>Support Email</b>
                    <small>{institution?.supportEmail || "Configured by institution administrator"}</small>
                  </span>
                </div>
                {institution?.supportPhone && (
                  <div>
                    <Phone size={16} />
                    <span>
                      <b>Helpdesk Phone</b>
                      <small>{institution.supportPhone}</small>
                    </span>
                  </div>
                )}
                {institution?.officeAddress && (
                  <div>
                    <MapPin size={16} />
                    <span>
                      <b>Examination Cell Office</b>
                      <small>{institution.officeAddress}</small>
                    </span>
                  </div>
                )}
                {institution?.officeHours && (
                  <div>
                    <CalendarClock size={16} />
                    <span>
                      <b>Support Hours</b>
                      <small>{institution.officeHours}</small>
                    </span>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="portal-btn portal-btn-primary full"
                onClick={() => onOpenAuth("login")}
              >
                Sign In to Your Account <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="portal-footer">
        <div className="portal-container portal-footer-inner">
          <div>
            <b>CampusExam</b>
            <p>Digital University Examination &amp; Academic Management Platform.</p>
          </div>
          <div className="portal-footer-links">
            <a
              href="#about"
              onClick={(e) => {
                e.preventDefault();
                scrollTo("about");
              }}
            >
              About
            </a>
            <a
              href="#contact"
              onClick={(e) => {
                e.preventDefault();
                scrollTo("contact");
              }}
            >
              Contact
            </a>
            <button type="button" onClick={() => onOpenLegal("privacy")}>
              Privacy Policy
            </button>
            <button type="button" onClick={() => onOpenLegal("terms")}>
              Terms of Use
            </button>
            <button type="button" onClick={() => onOpenAuth("login")}>
              Sign In
            </button>
          </div>
        </div>
        <div className="portal-container portal-footer-bottom">
          <span>© 2026 CampusExam · {brandName}</span>
          <span>
            {institution?.supportEmail
              ? `Support: ${institution.supportEmail}`
              : "Official Examination Portal"}
          </span>
        </div>
      </footer>
    </div>
  );
}
