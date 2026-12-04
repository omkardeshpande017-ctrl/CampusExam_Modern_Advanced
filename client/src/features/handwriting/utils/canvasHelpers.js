/**
 * Geometry, pressure response, and canvas context helpers for digital ink rendering.
 */

import { BOOKLET_HEIGHT, BOOKLET_WIDTH } from "../utils/strokeRenderer";

export function round1(value) {
  return Math.round(value * 10) / 10;
}

export function round3(value) {
  return Math.round(value * 1000) / 1000;
}

/**
 * Generates a unique client-side identifier for an individual handwriting stroke.
 */
export function createStrokeId() {
  return `st-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Maps a DOM pointer event into normalized logical booklet coordinates + stylus pressure.
 */
export function getBookletCanvasPoint(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  const x = round1(((event.clientX - rect.left) / rect.width) * BOOKLET_WIDTH);
  const y = round1(((event.clientY - rect.top) / rect.height) * BOOKLET_HEIGHT);
  const pressure = event.pointerType === "pen" && event.pressure > 0 ? round3(event.pressure) : 0.5;
  return { x, y, pressure, time: event.timeStamp || Date.now() };
}

/**
 * Computes tool-scaled brush thickness from base stroke width.
 */
export function getEffectiveStrokeWidth(tool, strokeWidth) {
  if (tool === "eraser") return round1(strokeWidth * 5.2);
  if (tool === "highlighter") return round1(strokeWidth * 5.5);
  if (tool === "pencil") return round1(strokeWidth * 0.78);
  return strokeWidth;
}

/**
 * Applies tool composite mode, opacity, and ink color to a 2D canvas context.
 */
export function configureLiveStrokeStyle(ctx, { tool, penColor, highlightColor }) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (tool === "eraser") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(0,0,0,1)";
    ctx.fillStyle = "rgba(0,0,0,1)";
  } else if (tool === "highlighter") {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = highlightColor;
    ctx.fillStyle = highlightColor;
  } else if (tool === "pencil") {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 0.78;
    ctx.strokeStyle = penColor;
    ctx.fillStyle = penColor;
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.strokeStyle = penColor;
    ctx.fillStyle = penColor;
  }
}

/**
 * Computes smoothed velocity/pressure-modulated line width between consecutive pointer samples.
 */
export function computeSmoothedStrokeWidth({ event, prevPt, nextPt, baseWidth, previousWidth, tool }) {
  if (tool === "eraser" || tool === "highlighter") return baseWidth;
  const distance = Math.hypot(nextPt.x - prevPt.x, nextPt.y - prevPt.y);
  const elapsed = Math.max(1, nextPt.time - prevPt.time);
  const factor =
    event.pointerType === "pen" && nextPt.pressure > 0 && nextPt.pressure !== 0.5
      ? 0.48 + Math.min(1, nextPt.pressure) * 0.95
      : Math.max(0.72, Math.min(1.18, 1.12 - (distance / elapsed) * 0.12));
  const target = baseWidth * factor;
  return previousWidth * 0.65 + target * 0.35;
}

/**
 * Draws either a quadratic Bezier curve or fallback line segment onto the live ink canvas.
 */
export function drawInkSegment(ctx, pts, prevPt, nextPt) {
  const len = pts.length;
  if (len >= 3) {
    const p0 = pts[len - 3];
    const p1 = pts[len - 2];
    const p2 = pts[len - 1];
    ctx.beginPath();
    ctx.moveTo((p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
    ctx.quadraticCurveTo(p1.x, p1.y, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2);
    ctx.stroke();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(prevPt.x, prevPt.y);
  ctx.lineTo(nextPt.x, nextPt.y);
  ctx.stroke();
}

/**
 * Calculates responsive zoom factor to fit the booklet sheet within a container width.
 */
export function computeFitZoom(containerWidth, padding = 28, maxZoom = 1) {
  const available = containerWidth - padding;
  if (available > 260 && available < BOOKLET_WIDTH) {
    return Math.max(0.45, Math.min(maxZoom, Number((available / BOOKLET_WIDTH).toFixed(2))));
  }
  if (available >= BOOKLET_WIDTH) return 1;
  return null;
}
