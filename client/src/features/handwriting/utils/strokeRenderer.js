export const BOOKLET_WIDTH = 900;
export const BOOKLET_HEIGHT = 1240;

export function drawBookletPaper(ctx, { pageNumber, questionLabel, examTitle, subject }) {
  const w = BOOKLET_WIDTH;
  const h = BOOKLET_HEIGHT;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  // Header band
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, w, 92);

  ctx.strokeStyle = "#93c5fd";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 92);
  ctx.lineTo(w, 92);
  ctx.stroke();

  ctx.strokeStyle = "#bfdbfe";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 96);
  ctx.lineTo(w, 96);
  ctx.stroke();

  ctx.fillStyle = "#1e3a8a";
  ctx.font = "700 13px Manrope, DM Sans, sans-serif";
  ctx.fillText("CAMPUS UNIVERSITY · DIGITAL ANSWER BOOKLET", 28, 30);

  ctx.fillStyle = "#475569";
  ctx.font = "500 12px DM Sans, sans-serif";
  const subtitle = [subject, examTitle].filter(Boolean).join(" — ").slice(0, 68);
  if (subtitle) ctx.fillText(subtitle, 28, 52);

  ctx.fillStyle = "#1e293b";
  ctx.font = "700 14px Manrope, DM Sans, sans-serif";
  const pageText = `Page ${String(pageNumber).padStart(2, "0")}`;
  ctx.fillText(pageText, w - 108, 32);

  if (questionLabel) {
    ctx.fillStyle = "#eef2ff";
    ctx.strokeStyle = "#c7d2fe";
    ctx.lineWidth = 1;
    const badgeW = Math.max(88, questionLabel.length * 9 + 24);
    const badgeX = w - 28 - badgeW;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(badgeX, 46, badgeW, 28, 6);
    } else {
      ctx.rect(badgeX, 46, badgeW, 28);
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#3730a3";
    ctx.font = "700 12px DM Sans, sans-serif";
    ctx.fillText(`Ans: ${questionLabel}`, badgeX + 10, 64);
  }

  ctx.fillStyle = "#64748b";
  ctx.font = "700 11px DM Sans, sans-serif";
  ctx.fillText("Q.No", 28, 82);

  // Light blue horizontal ruled lines
  ctx.strokeStyle = "#dbeafe";
  ctx.lineWidth = 1;
  for (let y = 128; y <= h - 48; y += 34) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(w - 24, y);
    ctx.stroke();
  }

  // Vertical rose double margin line
  ctx.strokeStyle = "#fca5a5";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(86, 66);
  ctx.lineTo(86, h - 36);
  ctx.stroke();

  ctx.strokeStyle = "#fecaca";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(91, 66);
  ctx.lineTo(91, h - 36);
  ctx.stroke();

  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 11px DM Sans, sans-serif";
  ctx.fillText("Write clearly inside the ruled area. Do not write outside margins.", 98, h - 18);
  ctx.fillText(pageText, w - 82, h - 18);
}

export function drawStroke(ctx, stroke) {
  const pts = stroke?.points;
  if (!Array.isArray(pts) || pts.length === 0) return;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const tool = stroke.tool || "pen";
  const baseWidth = Number(stroke.width || 2.8);

  if (tool === "eraser") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(0,0,0,1)";
    ctx.fillStyle = "rgba(0,0,0,1)";
  } else if (tool === "highlighter") {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = Number(stroke.alpha ?? 0.28);
    ctx.strokeStyle = stroke.color || "#facc15";
    ctx.fillStyle = stroke.color || "#facc15";
  } else if (tool === "pencil") {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = Number(stroke.alpha ?? 0.78);
    ctx.strokeStyle = stroke.color || "#1e3a8a";
    ctx.fillStyle = stroke.color || "#1e3a8a";
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = Number(stroke.alpha ?? 1);
    ctx.strokeStyle = stroke.color || "#1e3a8a";
    ctx.fillStyle = stroke.color || "#1e3a8a";
  }

  if (pts.length === 1) {
    const [x, y] = pts[0];
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.7, baseWidth / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (pts.length === 2 || tool === "highlighter" || tool === "eraser") {
    ctx.lineWidth = baseWidth;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      if (i < pts.length - 1) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      } else {
        ctx.lineTo(pts[i][0], pts[i][1]);
      }
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Variable-pressure smooth quadratic segments for pen & pencil
  let prevW = baseWidth;
  for (let i = 1; i < pts.length; i++) {
    const p0 = i >= 2 ? pts[i - 2] : pts[i - 1];
    const p1 = pts[i - 1];
    const p2 = pts[i];
    const pressure = Number(p2[2] ?? 0.5);
    const factor = pressure > 0 && pressure !== 0.5 ? 0.48 + Math.min(1, pressure) * 0.95 : 1;
    const targetW = baseWidth * factor;
    const segW = prevW * 0.65 + targetW * 0.35;
    prevW = segW;

    const mid1x = (p0[0] + p1[0]) / 2;
    const mid1y = (p0[1] + p1[1]) / 2;
    const mid2x = (p1[0] + p2[0]) / 2;
    const mid2y = (p1[1] + p2[1]) / 2;

    ctx.lineWidth = segW;
    ctx.beginPath();
    ctx.moveTo(mid1x, mid1y);
    ctx.quadraticCurveTo(p1[0], p1[1], mid2x, mid2y);
    ctx.stroke();
  }

  ctx.restore();
}

export function renderStrokesToInkCanvas(canvas, strokes = [], dpr = 1) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (const s of strokes) {
    drawStroke(ctx, s);
  }
}

export function exportCompositeImage(inkCanvas, meta) {
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = BOOKLET_WIDTH;
  exportCanvas.height = BOOKLET_HEIGHT;
  const ctx = exportCanvas.getContext("2d");
  drawBookletPaper(ctx, meta);
  if (inkCanvas) {
    ctx.drawImage(inkCanvas, 0, 0, BOOKLET_WIDTH, BOOKLET_HEIGHT);
  }
  const webp = exportCanvas.toDataURL("image/webp", 0.78);
  if (webp.startsWith("data:image/webp")) return webp;
  return exportCanvas.toDataURL("image/jpeg", 0.78);
}

export function computeStrokesHash(strokes = [], questionLabel = "") {
  let hash = 2166136261;
  const feed = (str) => {
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  };
  feed(`${questionLabel}|${strokes.length}|`);
  for (const s of strokes) {
    feed(`${s.id}:${s.tool}:${s.color}:${s.width}:${s.points?.length || 0};`);
    if (s.points?.length) {
      const first = s.points[0];
      const last = s.points[s.points.length - 1];
      feed(`${first[0]},${first[1]}->${last[0]},${last[1]};`);
    }
  }
  return `v2:${strokes.length}:${(hash >>> 0).toString(16)}`;
}
