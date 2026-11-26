import React, { useEffect, useRef, useState } from "react";
import { BOOKLET_HEIGHT, BOOKLET_WIDTH } from "../utils/strokeRenderer";

function drawSingleAnnotation(ctx, ann, indexForComments = 1) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = ann.color || "#dc2626";
  ctx.fillStyle = ann.color || "#dc2626";
  ctx.globalAlpha = Number(ann.alpha ?? 1);
  ctx.lineWidth = Number(ann.width || 2.5);

  if (ann.type === "pen" || ann.type === "highlighter") {
    const pts = ann.points || [];
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0][0], pts[0][1], Math.max(1, ctx.lineWidth / 2), 0, Math.PI * 2);
      ctx.fill();
    } else if (pts.length > 1) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0], pts[i][1]);
      }
      ctx.stroke();
    }
  } else if (ann.type === "underline") {
    ctx.beginPath();
    ctx.moveTo(ann.x, ann.y);
    ctx.lineTo(ann.x + (ann.w || 0), ann.y + (ann.h || 0));
    ctx.stroke();
  } else if (ann.type === "rect") {
    ctx.strokeRect(ann.x, ann.y, ann.w || 0, ann.h || 0);
  } else if (ann.type === "circle") {
    const cx = ann.x + (ann.w || 0) / 2;
    const cy = ann.y + (ann.h || 0) / 2;
    const rx = Math.max(4, Math.abs(ann.w || 0) / 2);
    const ry = Math.max(4, Math.abs(ann.h || 0) / 2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (ann.type === "check") {
    ctx.lineWidth = Math.max(3, ctx.lineWidth + 1);
    ctx.beginPath();
    ctx.moveTo(ann.x - 10, ann.y + 2);
    ctx.lineTo(ann.x - 2, ann.y + 11);
    ctx.lineTo(ann.x + 15, ann.y - 11);
    ctx.stroke();
  } else if (ann.type === "cross") {
    ctx.lineWidth = Math.max(3, ctx.lineWidth + 1);
    ctx.beginPath();
    ctx.moveTo(ann.x - 10, ann.y - 10);
    ctx.lineTo(ann.x + 10, ann.y + 10);
    ctx.moveTo(ann.x + 10, ann.y - 10);
    ctx.lineTo(ann.x - 10, ann.y + 10);
    ctx.stroke();
  } else if (ann.type === "text") {
    ctx.font = "700 17px DM Sans, sans-serif";
    const text = ann.text || "";
    const metrics = ctx.measureText(text);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillRect(ann.x - 4, ann.y - 18, metrics.width + 10, 24);
    ctx.strokeStyle = ann.color || "#dc2626";
    ctx.lineWidth = 1;
    ctx.strokeRect(ann.x - 4, ann.y - 18, metrics.width + 10, 24);
    ctx.fillStyle = ann.color || "#dc2626";
    ctx.fillText(text, ann.x + 1, ann.y);
  } else if (ann.type === "comment") {
    ctx.fillStyle = ann.color || "#4f46e5";
    ctx.beginPath();
    ctx.arc(ann.x, ann.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "800 12px DM Sans, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(indexForComments), ann.x, ann.y + 0.5);
  }

  ctx.restore();
}

function isNearAnnotation(ann, px, py) {
  const pad = 18;
  if (ann.type === "pen" || ann.type === "highlighter") {
    return (ann.points || []).some(([x, y]) => Math.hypot(x - px, y - py) <= pad);
  }
  if (ann.type === "check" || ann.type === "cross" || ann.type === "comment") {
    return Math.hypot(ann.x - px, ann.y - py) <= 20;
  }
  if (ann.type === "text") {
    return px >= ann.x - 10 && px <= ann.x + 180 && py >= ann.y - 24 && py <= ann.y + 10;
  }
  const x1 = Math.min(ann.x, ann.x + (ann.w || 0)) - pad;
  const x2 = Math.max(ann.x, ann.x + (ann.w || 0)) + pad;
  const y1 = Math.min(ann.y, ann.y + (ann.h || 0)) - pad;
  const y2 = Math.max(ann.y, ann.y + (ann.h || 0)) + pad;
  return px >= x1 && px <= x2 && py >= y1 && py <= y2;
}

export default function AnnotationCanvas({
  pageNumber,
  annotations = [],
  tool = "none", // none | pen | highlighter | text | check | cross | underline | rect | circle | comment | eraser
  color = "#dc2626",
  widthPx,
  heightPx,
  readOnly = false,
  visible = true,
  onAddAnnotation,
  onRemoveAnnotation,
}) {
  const canvasRef = useRef(null);
  const activePtrRef = useRef(null);
  const draftRef = useRef(null);
  const [textPopover, setTextPopover] = useState(null); // { x, y, type: 'text' | 'comment', value }

  const pageAnnotations = annotations.filter((a) => Number(a.pageNumber) === Number(pageNumber));
  const commentsOnPage = pageAnnotations.filter((a) => a.type === "comment");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = BOOKLET_WIDTH * dpr;
    canvas.height = BOOKLET_HEIGHT * dpr;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, BOOKLET_WIDTH, BOOKLET_HEIGHT);

    if (!visible) return;
    let cIdx = 0;
    for (const ann of pageAnnotations) {
      if (ann.type === "comment") cIdx++;
      drawSingleAnnotation(ctx, ann, cIdx);
    }
    if (draftRef.current) {
      drawSingleAnnotation(ctx, draftRef.current, cIdx + 1);
    }
  }, [pageAnnotations, visible, widthPx, heightPx]);

  const toBookletCoords = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: Math.round(((e.clientX - rect.left) / rect.width) * BOOKLET_WIDTH * 10) / 10,
      y: Math.round(((e.clientY - rect.top) / rect.height) * BOOKLET_HEIGHT * 10) / 10,
    };
  };

  const redrawWithDraft = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, BOOKLET_WIDTH, BOOKLET_HEIGHT);
    let cIdx = 0;
    for (const ann of pageAnnotations) {
      if (ann.type === "comment") cIdx++;
      drawSingleAnnotation(ctx, ann, cIdx);
    }
    if (draftRef.current) drawSingleAnnotation(ctx, draftRef.current, cIdx + 1);
  };

  const handlePointerDown = (e) => {
    if (readOnly || tool === "none" || !visible) return;
    e.preventDefault();
    const pt = toBookletCoords(e);

    if (tool === "eraser") {
      activePtrRef.current = e.pointerId;
      const hit = [...pageAnnotations].reverse().find((a) => isNearAnnotation(a, pt.x, pt.y));
      if (hit) onRemoveAnnotation?.(hit.id);
      return;
    }

    if (tool === "check" || tool === "cross") {
      onAddAnnotation?.({
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageNumber,
        type: tool,
        color: tool === "check" ? "#16a34a" : "#dc2626",
        width: 3,
        alpha: 1,
        x: pt.x,
        y: pt.y,
      });
      return;
    }

    if (tool === "text" || tool === "comment") {
      setTextPopover({ x: pt.x, y: pt.y, type: tool, value: "" });
      return;
    }

    activePtrRef.current = e.pointerId;
    try {
      canvasRef.current.setPointerCapture(e.pointerId);
    } catch {}

    if (tool === "pen" || tool === "highlighter") {
      draftRef.current = {
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageNumber,
        type: tool,
        color: tool === "highlighter" ? "#facc15" : color,
        width: tool === "highlighter" ? 18 : 2.8,
        alpha: tool === "highlighter" ? 0.34 : 1,
        points: [[pt.x, pt.y]],
      };
    } else if (tool === "underline" || tool === "rect" || tool === "circle") {
      draftRef.current = {
        id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageNumber,
        type: tool,
        color,
        width: 2.6,
        alpha: 1,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
      };
    }
    redrawWithDraft();
  };

  const handlePointerMove = (e) => {
    if (activePtrRef.current !== e.pointerId) return;
    e.preventDefault();
    const pt = toBookletCoords(e);

    if (tool === "eraser") {
      const hit = [...pageAnnotations].reverse().find((a) => isNearAnnotation(a, pt.x, pt.y));
      if (hit) onRemoveAnnotation?.(hit.id);
      return;
    }

    if (!draftRef.current) return;
    if (tool === "pen" || tool === "highlighter") {
      draftRef.current.points.push([pt.x, pt.y]);
    } else if (tool === "underline") {
      draftRef.current.w = pt.x - draftRef.current.x;
      draftRef.current.h = 0;
    } else if (tool === "rect" || tool === "circle") {
      draftRef.current.w = pt.x - draftRef.current.x;
      draftRef.current.h = pt.y - draftRef.current.y;
    }
    redrawWithDraft();
  };

  const handlePointerUp = (e) => {
    if (activePtrRef.current !== e.pointerId) return;
    activePtrRef.current = null;
    try {
      canvasRef.current.releasePointerCapture(e.pointerId);
    } catch {}
    const done = draftRef.current;
    draftRef.current = null;
    if (done) {
      onAddAnnotation?.(done);
    }
  };

  const submitPopover = (e) => {
    e.preventDefault();
    if (!textPopover?.value?.trim()) {
      setTextPopover(null);
      return;
    }
    onAddAnnotation?.({
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pageNumber,
      type: textPopover.type,
      color: textPopover.type === "comment" ? "#4f46e5" : color,
      width: 2,
      alpha: 1,
      x: textPopover.x,
      y: textPopover.y,
      text: textPopover.value.trim(),
    });
    setTextPopover(null);
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        className={`annotation-overlay-canvas ${tool !== "none" && !readOnly ? "interactive" : ""}`}
        style={{
          position: "absolute",
          inset: 0,
          width: widthPx,
          height: heightPx,
          zIndex: 4,
          pointerEvents: tool !== "none" && !readOnly && visible ? "auto" : "none",
          touchAction: tool !== "none" && !readOnly ? "none" : "auto",
          cursor: tool === "eraser" ? "cell" : tool === "none" ? "default" : "crosshair",
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      {/* Comment badges tooltip list */}
      {visible && commentsOnPage.length > 0 && (
        <div className="annotation-comments-strip">
          {commentsOnPage.map((c, idx) => (
            <div key={c.id} className="annotation-comment-chip">
              <span className="comment-badge-num">{idx + 1}</span>
              <span>{c.text}</span>
              {!readOnly && (
                <button type="button" onClick={() => onRemoveAnnotation?.(c.id)} title="Remove comment">
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Inline floating text/comment popover */}
      {textPopover && (
        <form
          className="annotation-text-popover"
          style={{
            left: `${Math.min(72, (textPopover.x / BOOKLET_WIDTH) * 100)}%`,
            top: `${Math.min(84, (textPopover.y / BOOKLET_HEIGHT) * 100)}%`,
          }}
          onSubmit={submitPopover}
        >
          <input
            autoFocus
            type="text"
            placeholder={textPopover.type === "comment" ? "Enter pinned comment…" : "Enter annotation text…"}
            value={textPopover.value}
            onChange={(e) => setTextPopover((p) => ({ ...p, value: e.target.value }))}
          />
          <button type="submit" className="primary small-button">
            Add
          </button>
          <button type="button" className="secondary small-button" onClick={() => setTextPopover(null)}>
            Cancel
          </button>
        </form>
      )}
    </>
  );
}
