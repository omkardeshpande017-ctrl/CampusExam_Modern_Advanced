import React from "react";

/**
 * Renders question descriptions cleanly with support for fenced programming code
 * blocks (```...```) and inline math expressions ($...$).
 */
export default function FormattedPrompt({ text = "", className = "pq-prompt" }) {
  const str = String(text || "");
  if (!str) return null;

  const segments = str.split(/(```[\s\S]*?```)/g);
  return (
    <div className={className}>
      {segments.map((seg, idx) => {
        if (seg.startsWith("```") && seg.endsWith("```")) {
          const inner = seg.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, "");
          return (
            <pre key={idx} className="pq-code-block">
              <code>{inner}</code>
            </pre>
          );
        }
        const mathParts = seg.split(/(\$[^$\n]+\$)/g);
        return (
          <span key={idx} style={{ whiteSpace: "pre-wrap" }}>
            {mathParts.map((part, mIdx) => {
              if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
                return (
                  <code key={mIdx} className="pq-math-inline">
                    {part.slice(1, -1)}
                  </code>
                );
              }
              return <React.Fragment key={mIdx}>{part}</React.Fragment>;
            })}
          </span>
        );
      })}
    </div>
  );
}
