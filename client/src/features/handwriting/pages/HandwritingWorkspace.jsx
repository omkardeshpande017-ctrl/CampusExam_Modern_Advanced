import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  Hand,
  Highlighter,
  Maximize2,
  Pen,
  Pencil,
  Plus,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import ConfirmDialog from "../../../components/common/ConfirmDialog";
import {
  BOOKLET_HEIGHT,
  BOOKLET_WIDTH,
  computeStrokesHash,
  drawBookletPaper,
  exportCompositeImage,
  renderStrokesToInkCanvas,
} from "../utils/strokeRenderer";

export { BOOKLET_WIDTH, BOOKLET_HEIGHT, exportCompositeImage, computeStrokesHash };

const MAX_UNDO_STEPS = 40;

const PEN_COLORS = [
  { label: "Deep Ink Blue", value: "#1e3a8a" },
  { label: "Carbon Black", value: "#111827" },
  { label: "Royal Blue", value: "#2563eb" },
  { label: "Crimson", value: "#be123c" },
  { label: "Emerald", value: "#047857" },
];

const HIGHLIGHTER_COLORS = [
  { label: "Amber", value: "#facc15" },
  { label: "Mint", value: "#4ade80" },
  { label: "Sky", value: "#38bdf8" },
  { label: "Rose", value: "#f472b6" },
];

const WIDTH_PRESETS = [
  { label: "Fine", value: 1.8 },
  { label: "Normal", value: 2.8 },
  { label: "Medium", value: 4.2 },
  { label: "Bold", value: 6.2 },
];

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

export default function HandwritingWorkspace({
  exam = {},
  pages = [],
  currentPage = 1,
  questions = [],
  currentQuestion = null,
  initialToolSettings = null,
  readOnly = false,
  onSelectPage,
  onAddPage,
  onDeletePage,
  onAssignPageQuestion,
  onPageChanged,
  onToolSettingsChange,
  maxPages = 40,
}) {
  const paperCanvasRef = useRef(null);
  const inkCanvasRef = useRef(null);
  const viewportRef = useRef(null);

  // Per-page undo/redo stacks storing compact stroke arrays
  const undoStacksRef = useRef(new Map()); // pageId -> Stroke[][]
  const redoStacksRef = useRef(new Map()); // pageId -> Stroke[][]

  // Live stroke state
  const activePointerIdRef = useRef(null);
  const activeStrokeRef = useRef(null);
  const livePointsRef = useRef([]);
  const lastWidthRef = useRef(2.8);
  const currentPageRef = useRef(currentPage);

  // Tool states (recoverable across refresh)
  const [tool, setTool] = useState(initialToolSettings?.tool || "pen");
  const [penColor, setPenColor] = useState(initialToolSettings?.penColor || PEN_COLORS[0].value);
  const [highlightColor, setHighlightColor] = useState(
    initialToolSettings?.highlightColor || HIGHLIGHTER_COLORS[0].value
  );
  const [strokeWidth, setStrokeWidth] = useState(initialToolSettings?.strokeWidth || 2.8);
  const [stylusOnly, setStylusOnly] = useState(Boolean(initialToolSettings?.stylusOnly));
  const [zoom, setZoom] = useState(initialToolSettings?.zoom || 1);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const activePageMeta = pages.find((p) => p.pageNumber === currentPage) || {
    pageId: `page-${currentPage}`,
    pageNumber: currentPage,
    questionId: currentQuestion?.questionId || null,
    questionLabel: currentQuestion?.label || "",
    strokes: [],
    hasInk: false,
  };
  const activePageKey = activePageMeta.pageId || `page-${currentPage}`;

  // Apply recovered tool settings if hydrated asynchronously
  const appliedSettingsRef = useRef(false);
  useEffect(() => {
    if (!initialToolSettings || appliedSettingsRef.current) return;
    appliedSettingsRef.current = true;
    if (initialToolSettings.tool) setTool(initialToolSettings.tool);
    if (initialToolSettings.penColor) setPenColor(initialToolSettings.penColor);
    if (initialToolSettings.highlightColor) setHighlightColor(initialToolSettings.highlightColor);
    if (initialToolSettings.strokeWidth) setStrokeWidth(initialToolSettings.strokeWidth);
    if (typeof initialToolSettings.stylusOnly === "boolean") setStylusOnly(initialToolSettings.stylusOnly);
    if (initialToolSettings.zoom) setZoom(initialToolSettings.zoom);
  }, [initialToolSettings]);

  // Persist tool settings changes to parent/IndexedDB
  useEffect(() => {
    onToolSettingsChange?.({ tool, penColor, highlightColor, strokeWidth, stylusOnly, zoom });
  }, [tool, penColor, highlightColor, strokeWidth, stylusOnly, zoom, onToolSettingsChange]);

  // Auto-fit zoom on initial mount and device rotation/resize if no explicit user zoom override
  const manualZoomRef = useRef(Boolean(initialToolSettings?.zoom));
  useEffect(() => {
    const recomputeFit = () => {
      if (manualZoomRef.current) return;
      const el = viewportRef.current;
      if (!el) return;
      const available = el.clientWidth - 28;
      if (available > 260 && available < BOOKLET_WIDTH) {
        setZoom(Math.max(0.45, Math.min(1, Number((available / BOOKLET_WIDTH).toFixed(2)))));
      } else if (available >= BOOKLET_WIDTH) {
        setZoom(1);
      }
    };
    recomputeFit();
    let timer = null;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(recomputeFit, 150);
    };
    window.addEventListener("resize", onResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, [initialToolSettings?.zoom]);

  // Safety cleanup: release active pointer capture on window blur
  useEffect(() => {
    const onBlur = () => {
      if (activePointerIdRef.current !== null && inkCanvasRef.current) {
        try {
          inkCanvasRef.current.releasePointerCapture(activePointerIdRef.current);
        } catch {}
        activePointerIdRef.current = null;
        activeStrokeRef.current = null;
        livePointsRef.current = [];
      }
    };
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, []);

  const syncHistoryCounts = useCallback((pageKey) => {
    setUndoCount((undoStacksRef.current.get(pageKey) || []).length);
    setRedoCount((redoStacksRef.current.get(pageKey) || []).length);
  }, []);

  // Draw Paper Layer
  useEffect(() => {
    const canvas = paperCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = BOOKLET_WIDTH * dpr;
    canvas.height = BOOKLET_HEIGHT * dpr;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBookletPaper(ctx, {
      pageNumber: currentPage,
      questionLabel: activePageMeta.questionLabel,
      examTitle: exam?.title,
      subject: exam?.subject,
    });
  }, [currentPage, activePageMeta.questionLabel, exam?.title, exam?.subject]);

  // Render vector strokes onto Ink Layer whenever active page or strokes change
  useEffect(() => {
    currentPageRef.current = currentPage;
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== BOOKLET_WIDTH * dpr || canvas.height !== BOOKLET_HEIGHT * dpr) {
      canvas.width = BOOKLET_WIDTH * dpr;
      canvas.height = BOOKLET_HEIGHT * dpr;
    }

    const strokes = Array.isArray(activePageMeta.strokes) ? activePageMeta.strokes : [];
    if (strokes.length > 0) {
      renderStrokesToInkCanvas(canvas, strokes, dpr);
    } else if (activePageMeta.imageData || activePageMeta.snapshotUrl) {
      const ctx = canvas.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const img = new Image();
      img.onload = () => {
        if (currentPageRef.current !== currentPage) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        ctx.clearRect(0, 0, canvas.width, Math.floor((94 / BOOKLET_HEIGHT) * canvas.height));
      };
      img.src = activePageMeta.imageData || activePageMeta.snapshotUrl;
    } else {
      renderStrokesToInkCanvas(canvas, [], dpr);
    }

    syncHistoryCounts(activePageKey);
  }, [
    currentPage,
    activePageKey,
    activePageMeta.strokes,
    activePageMeta.imageData,
    activePageMeta.snapshotUrl,
    syncHistoryCounts,
  ]);

  const emitPageStrokes = useCallback(
    (nextStrokes, { captureImage = false } = {}) => {
      const pageNum = currentPageRef.current;
      const hasInk = nextStrokes.some((s) => s.tool !== "eraser" && s.points?.length > 0);
      const contentHash = computeStrokesHash(nextStrokes, activePageMeta.questionLabel);
      let imageData = "";
      if (captureImage && inkCanvasRef.current) {
        imageData = exportCompositeImage(inkCanvasRef.current, {
          pageNumber: pageNum,
          questionLabel: activePageMeta.questionLabel,
          examTitle: exam?.title,
          subject: exam?.subject,
        });
      }
      onPageChanged?.({
        pageId: activePageKey,
        pageNumber: pageNum,
        strokes: nextStrokes,
        strokeCount: nextStrokes.length,
        hasInk,
        contentHash,
        imageData,
        dimensions: { width: BOOKLET_WIDTH, height: BOOKLET_HEIGHT },
        canvasMeta: { dpr: Math.min(window.devicePixelRatio || 1, 2), engine: "vector_v2" },
        clientModifiedAt: new Date().toISOString(),
      });
    },
    [activePageKey, activePageMeta.questionLabel, exam?.title, exam?.subject, onPageChanged]
  );

  const getCanvasPoint = (e) => {
    const canvas = inkCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = round1(((e.clientX - rect.left) / rect.width) * BOOKLET_WIDTH);
    const y = round1(((e.clientY - rect.top) / rect.height) * BOOKLET_HEIGHT);
    const pressure = e.pointerType === "pen" && e.pressure > 0 ? round3(e.pressure) : 0.5;
    return { x, y, pressure, time: e.timeStamp || Date.now() };
  };

  const getEffectiveWidth = () => {
    if (tool === "eraser") return round1(strokeWidth * 5.2);
    if (tool === "highlighter") return round1(strokeWidth * 5.5);
    if (tool === "pencil") return round1(strokeWidth * 0.78);
    return strokeWidth;
  };

  const configureLiveStrokeStyle = (ctx) => {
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
  };

  const handlePointerDown = (e) => {
    if (readOnly) return;
    if (stylusOnly && e.pointerType === "touch") return;
    if (activePointerIdRef.current !== null) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;

    e.preventDefault();
    const canvas = inkCanvasRef.current;
    if (!canvas) return;

    activePointerIdRef.current = e.pointerId;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}

    const pt = getCanvasPoint(e);
    const effectiveW = getEffectiveWidth();
    lastWidthRef.current = effectiveW;
    livePointsRef.current = [pt];

    activeStrokeRef.current = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tool,
      color: tool === "highlighter" ? highlightColor : tool === "eraser" ? "#000000" : penColor,
      width: effectiveW,
      alpha: tool === "highlighter" ? 0.28 : tool === "pencil" ? 0.78 : 1,
      points: [[pt.x, pt.y, pt.pressure]],
    };

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    configureLiveStrokeStyle(ctx);

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(0.7, effectiveW / 2), 0, Math.PI * 2);
    ctx.fill();
  };

  const handlePointerMove = (e) => {
    if (readOnly || activePointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
    e.preventDefault();

    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    configureLiveStrokeStyle(ctx);

    const rawEvents = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [e];
    const eventsToProcess = rawEvents.length ? rawEvents : [e];

    for (const ev of eventsToProcess) {
      const nextPt = getCanvasPoint(ev);
      const pts = livePointsRef.current;
      const prevPt = pts[pts.length - 1];
      if (!prevPt || Math.hypot(nextPt.x - prevPt.x, nextPt.y - prevPt.y) < 0.5) continue;

      pts.push(nextPt);
      activeStrokeRef.current.points.push([nextPt.x, nextPt.y, nextPt.pressure]);

      if (tool === "eraser" || tool === "highlighter") {
        ctx.lineWidth = activeStrokeRef.current.width;
      } else {
        const factor =
          ev.pointerType === "pen" && nextPt.pressure > 0 && nextPt.pressure !== 0.5
            ? 0.48 + Math.min(1, nextPt.pressure) * 0.95
            : Math.max(
                0.72,
                Math.min(
                  1.18,
                  1.12 -
                    (Math.hypot(nextPt.x - prevPt.x, nextPt.y - prevPt.y) /
                      Math.max(1, nextPt.time - prevPt.time)) *
                      0.12
                )
              );
        const target = activeStrokeRef.current.width * factor;
        lastWidthRef.current = lastWidthRef.current * 0.65 + target * 0.35;
        ctx.lineWidth = lastWidthRef.current;
      }

      const len = pts.length;
      if (len >= 3) {
        const p0 = pts[len - 3];
        const p1 = pts[len - 2];
        const p2 = pts[len - 1];
        const mid1x = (p0.x + p1.x) / 2;
        const mid1y = (p0.y + p1.y) / 2;
        const mid2x = (p1.x + p2.x) / 2;
        const mid2y = (p1.y + p2.y) / 2;
        ctx.beginPath();
        ctx.moveTo(mid1x, mid1y);
        ctx.quadraticCurveTo(p1.x, p1.y, mid2x, mid2y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(prevPt.x, prevPt.y);
        ctx.lineTo(nextPt.x, nextPt.y);
        ctx.stroke();
      }
    }
  };

  const finishStroke = (e) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    const canvas = inkCanvasRef.current;
    if (canvas) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {}
      const ctx = canvas.getContext("2d");
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }

    const finishedStroke = activeStrokeRef.current;
    activeStrokeRef.current = null;
    livePointsRef.current = [];
    if (!finishedStroke) return;

    const currentStrokes = Array.isArray(activePageMeta.strokes) ? activePageMeta.strokes : [];
    const undoList = [...(undoStacksRef.current.get(activePageKey) || []), currentStrokes];
    if (undoList.length > MAX_UNDO_STEPS) undoList.shift();
    undoStacksRef.current.set(activePageKey, undoList);
    redoStacksRef.current.set(activePageKey, []);
    syncHistoryCounts(activePageKey);

    const nextStrokes = [...currentStrokes, finishedStroke];
    emitPageStrokes(nextStrokes, { captureImage: true });
  };

  const handleUndo = () => {
    if (readOnly) return;
    const undoList = [...(undoStacksRef.current.get(activePageKey) || [])];
    if (!undoList.length) return;

    const currentStrokes = Array.isArray(activePageMeta.strokes) ? activePageMeta.strokes : [];
    const redoList = [...(redoStacksRef.current.get(activePageKey) || []), currentStrokes];
    if (redoList.length > MAX_UNDO_STEPS) redoList.shift();
    redoStacksRef.current.set(activePageKey, redoList);

    const prevStrokes = undoList.pop();
    undoStacksRef.current.set(activePageKey, undoList);
    syncHistoryCounts(activePageKey);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderStrokesToInkCanvas(inkCanvasRef.current, prevStrokes, dpr);
    emitPageStrokes(prevStrokes, { captureImage: true });
  };

  const handleRedo = () => {
    if (readOnly) return;
    const redoList = [...(redoStacksRef.current.get(activePageKey) || [])];
    if (!redoList.length) return;

    const currentStrokes = Array.isArray(activePageMeta.strokes) ? activePageMeta.strokes : [];
    const undoList = [...(undoStacksRef.current.get(activePageKey) || []), currentStrokes];
    if (undoList.length > MAX_UNDO_STEPS) undoList.shift();
    undoStacksRef.current.set(activePageKey, undoList);

    const nextStrokes = redoList.pop();
    redoStacksRef.current.set(activePageKey, redoList);
    syncHistoryCounts(activePageKey);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderStrokesToInkCanvas(inkCanvasRef.current, nextStrokes, dpr);
    emitPageStrokes(nextStrokes, { captureImage: true });
  };

  const handleClearPage = () => {
    setConfirmClear(false);
    if (readOnly) return;
    const currentStrokes = Array.isArray(activePageMeta.strokes) ? activePageMeta.strokes : [];
    const undoList = [...(undoStacksRef.current.get(activePageKey) || []), currentStrokes];
    if (undoList.length > MAX_UNDO_STEPS) undoList.shift();
    undoStacksRef.current.set(activePageKey, undoList);
    redoStacksRef.current.set(activePageKey, []);
    syncHistoryCounts(activePageKey);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderStrokesToInkCanvas(inkCanvasRef.current, [], dpr);
    emitPageStrokes([], { captureImage: true });
  };

  const handleFitWidth = () => {
    const el = viewportRef.current;
    if (!el) return;
    const fit = Math.max(0.45, Math.min(1.4, Number(((el.clientWidth - 36) / BOOKLET_WIDTH).toFixed(2))));
    setZoom(fit);
  };

  const activeColors = tool === "highlighter" ? HIGHLIGHTER_COLORS : PEN_COLORS;
  const selectedColor = tool === "highlighter" ? highlightColor : penColor;

  return (
    <div className="booklet-workspace">
      <div className="booklet-toolbar" role="toolbar" aria-label="Handwriting tools">
        <div className="toolbar-group">
          <button
            type="button"
            aria-pressed={tool === "pen"}
            className={`tool-btn ${tool === "pen" ? "active" : ""}`}
            onClick={() => setTool("pen")}
            disabled={readOnly}
            title="Pen (pressure sensitive)"
          >
            <Pen size={16} />
            <span>Pen</span>
          </button>
          <button
            type="button"
            aria-pressed={tool === "pencil"}
            className={`tool-btn ${tool === "pencil" ? "active" : ""}`}
            onClick={() => setTool("pencil")}
            disabled={readOnly}
            title="Pencil"
          >
            <Pencil size={16} />
            <span>Pencil</span>
          </button>
          <button
            type="button"
            aria-pressed={tool === "highlighter"}
            className={`tool-btn ${tool === "highlighter" ? "active" : ""}`}
            onClick={() => setTool("highlighter")}
            disabled={readOnly}
            title="Highlighter"
          >
            <Highlighter size={16} />
            <span>Highlight</span>
          </button>
          <button
            type="button"
            aria-pressed={tool === "eraser"}
            className={`tool-btn ${tool === "eraser" ? "active" : ""}`}
            onClick={() => setTool("eraser")}
            disabled={readOnly}
            title="Eraser (erases ink only)"
          >
            <Eraser size={16} />
            <span>Eraser</span>
          </button>
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group" aria-label="Ink colors">
          {activeColors.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-pressed={selectedColor === c.value}
              className={`color-swatch ${selectedColor === c.value ? "active" : ""}`}
              style={{ backgroundColor: c.value }}
              title={c.label}
              aria-label={c.label}
              disabled={readOnly || tool === "eraser"}
              onClick={() => (tool === "highlighter" ? setHighlightColor(c.value) : setPenColor(c.value))}
            />
          ))}
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group" aria-label="Stroke thickness">
          {WIDTH_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className={`width-btn ${Math.abs(strokeWidth - preset.value) < 0.3 ? "active" : ""}`}
              disabled={readOnly}
              onClick={() => setStrokeWidth(preset.value)}
              title={`${preset.label} stroke`}
            >
              <span
                className="width-dot"
                style={{ width: Math.max(5, preset.value * 2.2), height: Math.max(5, preset.value * 2.2) }}
              />
            </button>
          ))}
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group">
          <button
            type="button"
            className="tool-btn icon-only"
            onClick={handleUndo}
            disabled={readOnly || undoCount === 0}
            title="Undo"
            aria-label="Undo"
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            className="tool-btn icon-only"
            onClick={handleRedo}
            disabled={readOnly || redoCount === 0}
            title="Redo"
            aria-label="Redo"
          >
            <Redo2 size={16} />
          </button>
          <button
            type="button"
            className="tool-btn danger-subtle"
            onClick={() => setConfirmClear(true)}
            disabled={readOnly}
            title="Clear current page"
          >
            <RotateCcw size={15} />
            <span>Clear</span>
          </button>
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group">
          <button
            type="button"
            aria-pressed={stylusOnly}
            className={`tool-btn ${stylusOnly ? "active" : ""}`}
            onClick={() => setStylusOnly((s) => !s)}
            title="Stylus-only mode (palm rejection)"
          >
            <Hand size={15} />
            <span>{stylusOnly ? "Stylus Only" : "Stylus + Touch"}</span>
          </button>

          <button
            type="button"
            className="tool-btn icon-only"
            onClick={() => {
              manualZoomRef.current = true;
              setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))));
            }}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut size={16} />
          </button>
          <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="tool-btn icon-only"
            onClick={() => {
              manualZoomRef.current = true;
              setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))));
            }}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn size={16} />
          </button>
          <button
            type="button"
            className="tool-btn icon-only"
            onClick={() => {
              manualZoomRef.current = false;
              handleFitWidth();
            }}
            title="Fit page width"
            aria-label="Fit width"
          >
            <Maximize2 size={15} />
          </button>
        </div>
      </div>

      <div className="booklet-pagebar">
        <div className="pagebar-left">
          <button
            type="button"
            className="page-nav-btn"
            disabled={currentPage <= 1}
            onClick={() => onSelectPage(currentPage - 1)}
          >
            <ChevronLeft size={16} /> Prev
          </button>
          <div className="page-pills" role="tablist" aria-label="Answer booklet pages">
            {pages.map((pg) => (
              <button
                key={pg.pageId || pg.pageNumber}
                type="button"
                className={`page-pill ${pg.pageNumber === currentPage ? "active" : ""} ${pg.hasInk ? "has-ink" : ""} ${pg.dirty ? "unsynced" : ""}`}
                onClick={() => onSelectPage(pg.pageNumber)}
                title={`Page ${pg.pageNumber}${pg.questionLabel ? ` · ${pg.questionLabel}` : ""}${pg.serverRevision ? ` · Rev ${pg.serverRevision}` : ""}`}
              >
                <span>P{pg.pageNumber}</span>
                {pg.questionLabel && <small>{pg.questionLabel}</small>}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="page-nav-btn"
            disabled={currentPage >= pages.length}
            onClick={() => onSelectPage(currentPage + 1)}
          >
            Next <ChevronRight size={16} />
          </button>
        </div>

        <div className="pagebar-right">
          <label className="page-question-link">
            <span>Page {currentPage} for:</span>
            <select
              disabled={readOnly}
              value={activePageMeta.questionLabel || ""}
              onChange={(e) => {
                const label = e.target.value;
                const matched = questions.find((q) => q.label === label);
                onAssignPageQuestion?.(currentPage, matched?.questionId || null, label);
              }}
            >
              <option value="">General / Unassigned</option>
              {questions.map((q) => (
                <option key={q.questionKey} value={q.label}>
                  {q.label} {q.marks ? `(${q.marks}m)` : ""}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="page-action-btn add"
            disabled={readOnly || pages.length >= maxPages}
            onClick={onAddPage}
            title="Add new answer page"
          >
            <Plus size={15} /> Add Page
          </button>
          <button
            type="button"
            className="page-action-btn delete"
            disabled={readOnly || pages.length <= 1}
            onClick={() => setConfirmDelete(true)}
            title="Delete current page"
          >
            <Trash2 size={15} /> Delete
          </button>
        </div>
      </div>

      <div className="booklet-viewport" ref={viewportRef}>
        <div
          className="booklet-sheet-frame"
          style={{
            width: Math.round(BOOKLET_WIDTH * zoom),
            height: Math.round(BOOKLET_HEIGHT * zoom),
          }}
        >
          <canvas
            ref={paperCanvasRef}
            className="booklet-canvas paper-layer"
            style={{ width: Math.round(BOOKLET_WIDTH * zoom), height: Math.round(BOOKLET_HEIGHT * zoom) }}
          />
          <canvas
            ref={inkCanvasRef}
            aria-label={`Handwriting answer canvas page ${currentPage}`}
            tabIndex={0}
            className={`booklet-canvas ink-layer tool-${tool}`}
            style={{
              width: Math.round(BOOKLET_WIDTH * zoom),
              height: Math.round(BOOKLET_HEIGHT * zoom),
              touchAction: "none",
              userSelect: "none",
              WebkitUserSelect: "none",
              WebkitTouchCallout: "none",
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
                e.preventDefault();
                if (e.shiftKey) handleRedo();
                else handleUndo();
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
                e.preventDefault();
                handleRedo();
              }
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            onContextMenu={(e) => e.preventDefault()}
          />
        </div>
      </div>

      <ConfirmDialog
        open={confirmClear}
        danger
        title={`Clear Page ${currentPage}?`}
        message="This will erase all handwritten strokes on this page. You can still use Undo if you change your mind."
        confirmLabel="Clear Page"
        onConfirm={handleClearPage}
        onCancel={() => setConfirmClear(false)}
      />

      <ConfirmDialog
        open={confirmDelete}
        danger
        title={`Delete Page ${currentPage}?`}
        message="Deleting this page will permanently remove its handwriting and renumber the remaining pages in your answer booklet."
        confirmLabel="Delete Page"
        onConfirm={() => {
          setConfirmDelete(false);
          undoStacksRef.current.delete(activePageKey);
          redoStacksRef.current.delete(activePageKey);
          onDeletePage?.(currentPage);
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
