import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || "An unexpected interface error occurred.",
    };
  }

  componentDidCatch(error) {
    // Log sanitized client boundary message only; avoid dumping sensitive state
    if (typeof console !== "undefined") {
      console.error("[CampusExam UI ErrorBoundary]", error?.message || error);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            padding: 24,
            background: "#f7f8fb",
          }}
        >
          <section className="panel" style={{ maxWidth: 480, textAlign: "center" }} role="alert">
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: "#fef2f2",
                color: "#b91c1c",
                display: "grid",
                placeItems: "center",
                margin: "0 auto 14px",
              }}
            >
              <AlertTriangle size={24} />
            </div>
            <h2 style={{ margin: "0 0 8px" }}>Workspace recovery needed</h2>
            <p style={{ color: "#64748b", fontSize: 13, lineHeight: 1.6 }}>
              Any locally drafted handwritten pages remain safely stored in browser IndexedDB. Reload to
              restore your workspace.
            </p>
            <button
              type="button"
              className="primary"
              style={{ marginTop: 14 }}
              onClick={() => window.location.reload()}
            >
              <RefreshCw size={15} /> Reload CampusExam
            </button>
          </section>
        </div>
      );
    }
    return this.props.children;
  }
}
