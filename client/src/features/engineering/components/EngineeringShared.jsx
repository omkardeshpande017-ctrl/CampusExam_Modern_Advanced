import React from "react";

export const panelStyle = {
  background: "#fff",
  border: "1px solid #e7eaf1",
  borderRadius: 16,
  padding: 20,
  boxShadow: "0 4px 18px #17255408",
};

export const fieldStyle = {
  width: "100%",
  padding: "11px 12px",
  border: "1px solid #d9deea",
  borderRadius: 9,
  marginTop: 6,
  marginBottom: 14,
  background: "#fff",
  fontSize: 14,
};

export const buttonStyle = {
  border: 0,
  borderRadius: 9,
  padding: "10px 14px",
  fontWeight: 650,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
};

export function WorkflowNotice({ message, error }) {
  if (!message) return null;
  return (
    <div
      style={{
        padding: 12,
        borderRadius: 10,
        marginBottom: 14,
        background: error ? "#fff1f2" : "#ecfdf5",
        color: error ? "#be123c" : "#047857",
      }}
    >
      {message}
    </div>
  );
}

export function WorkflowHeading({ eyebrow, title, description }) {
  return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.3, color: "#64748b", marginBottom: 7 }}>
        {eyebrow}
      </div>
      <h2 style={{ margin: "0 0 7px", fontSize: 26, color: "#172554" }}>{title}</h2>
      <p style={{ margin: 0, color: "#64748b" }}>{description}</p>
    </div>
  );
}
