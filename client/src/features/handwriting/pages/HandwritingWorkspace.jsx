import React, { useCallback, useEffect, useRef, useState } from "react";
import ConfirmDialog from "../../../components/common/ConfirmDialog";
import HandwritingToolbar from "../components/HandwritingToolbar";
import PageNavigationBar from "../components/PageNavigationBar";
import { HIGHLIGHTER_COLORS, MAX_UNDO_STEPS, PEN_COLORS } from "../constants/drawingConstants";
import {
  computeFitZoom,
  computeSmoothedStrokeWidth,
  configureLiveStrokeStyle,
  createStrokeId,
  drawInkSegment,
  getBookletCanvasPoint,
  getEffectiveStrokeWidth,
} from "../utils/canvasHelpers";
import {
  BOOKLET_HEIGHT,
  BOOKLET_WIDTH,
  computeStrokesHash,
  drawBookletPaper,
  exportCompositeImage,
  renderStrokesToInkCanvas,
} from "../utils/strokeRenderer";

export { BOOKLET_WIDTH, BOOKLET_HEIGHT, exportCompositeImage, computeStrokesHash };

/**
 * Digital answer-booklet handwriting surface supporting stylus pressure, touch,
 * palm-rejection mode, vector undo/redo, page management, and composite export.
 */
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

  const undoStacksRef = useRef(new Map());
  const redoStacksRef = useRef(new Map());

  const activePointerIdRef = useRef(null);
  const activeStrokeRef = useRef(null);
  const livePointsRef = useRef([]);
  const lastWidthRef = useRef(2.8);
  const currentPageRef = useRef(currentPage);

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

  useEffect(() => {
    onToolSettingsChange?.({ tool, penColor, highlightColor, strokeWidth, stylusOnly, zoom });
  }, [tool, penColor, highlightColor, strokeWidth, stylusOnly, zoom, onToolSettingsChange]);

  const manualZoomRef = useRef(Boolean(initialToolSettings?.zoom));
  useEffect(() => {
    const recomputeFit = () => {
      if (manualZoomRef.current || !viewportRef.current) return;
      const nextZoom = computeFitZoom(viewportRef.current.clientWidth, 28, 1);
      if (nextZoom !== null) setZoom(nextZoom);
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

  const pushUndoSnapshot = (strokesSnapshot) => {
    const undoList = [...(undoStacksRef.current.get(activePageKey) || []), strokesSnapshot];
    if (undoList.length > MAX_UNDO_STEPS) undoList.shift();
    undoStacksRef.current.set(activePageKey, undoList);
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

    const pt = getBookletCanvasPoint(e, canvas);
    const effectiveW = getEffectiveStrokeWidth(tool, strokeWidth);
    lastWidthRef.current = effectiveW;
    livePointsRef.current = [pt];

    activeStrokeRef.current = {
      id: createStrokeId(),
      tool,
      color: tool === "highlighter" ? highlightColor : tool === "eraser" ? "#000000" : penColor,
      width: effectiveW,
      alpha: tool === "highlighter" ? 0.28 : tool === "pencil" ? 0.78 : 1,
      points: [[pt.x, pt.y, pt.pressure]],
    };

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    configureLiveStrokeStyle(ctx, { tool, penColor, highlightColor });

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
    configureLiveStrokeStyle(ctx, { tool, penColor, highlightColor });

    const rawEvents = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [e];
    const eventsToProcess = rawEvents.length ? rawEvents : [e];

    for (const ev of eventsToProcess) {
      const nextPt = getBookletCanvasPoint(ev, canvas);
      const pts = livePointsRef.current;
      const prevPt = pts[pts.length - 1];
      if (!prevPt || Math.hypot(nextPt.x - prevPt.x, nextPt.y - prevPt.y) < 0.5) continue;

      pts.push(nextPt);
      activeStrokeRef.current.points.push([nextPt.x, nextPt.y, nextPt.pressure]);

      const nextWidth = computeSmoothedStrokeWidth({
        event: ev,
        prevPt,
        nextPt,
        baseWidth: activeStrokeRef.current.width,
        previousWidth: lastWidthRef.current,
        tool,
      });
      lastWidthRef.current = nextWidth;
      ctx.lineWidth = nextWidth;

      drawInkSegment(ctx, pts, prevPt, nextPt);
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
    pushUndoSnapshot(currentStrokes);
    redoStacksRef.current.set(activePageKey, []);
    syncHistoryCounts(activePageKey);

    emitPageStrokes([...currentStrokes, finishedStroke], { captureImage: true });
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

    renderStrokesToInkCanvas(inkCanvasRef.current, prevStrokes, Math.min(window.devicePixelRatio || 1, 2));
    emitPageStrokes(prevStrokes, { captureImage: true });
  };

  const handleRedo = () => {
    if (readOnly) return;
    const redoList = [...(redoStacksRef.current.get(activePageKey) || [])];
    if (!redoList.length) return;

    const currentStrokes = Array.isArray(activePageMeta.strokes) ? activePageMeta.strokes : [];
    pushUndoSnapshot(currentStrokes);

    const nextStrokes = redoList.pop();
    redoStacksRef.current.set(activePageKey, redoList);
    syncHistoryCounts(activePageKey);

    renderStrokesToInkCanvas(inkCanvasRef.current, nextStrokes, Math.min(window.devicePixelRatio || 1, 2));
    emitPageStrokes(nextStrokes, { captureImage: true });
  };

  const handleClearPage = () => {
    setConfirmClear(false);
    if (readOnly) return;
    const currentStrokes = Array.isArray(activePageMeta.strokes) ? activePageMeta.strokes : [];
    pushUndoSnapshot(currentStrokes);
    redoStacksRef.current.set(activePageKey, []);
    syncHistoryCounts(activePageKey);

    renderStrokesToInkCanvas(inkCanvasRef.current, [], Math.min(window.devicePixelRatio || 1, 2));
    emitPageStrokes([], { captureImage: true });
  };

  const handleFitWidth = () => {
    manualZoomRef.current = false;
    const el = viewportRef.current;
    if (!el) return;
    const fit = Math.max(0.45, Math.min(1.4, Number(((el.clientWidth - 36) / BOOKLET_WIDTH).toFixed(2))));
    setZoom(fit);
  };

  const activeColors = tool === "highlighter" ? HIGHLIGHTER_COLORS : PEN_COLORS;
  const selectedColor = tool === "highlighter" ? highlightColor : penColor;

  return (
    <div className="booklet-workspace">
      <HandwritingToolbar
        tool={tool}
        setTool={setTool}
        activeColors={activeColors}
        selectedColor={selectedColor}
        onSelectColor={(color) => (tool === "highlighter" ? setHighlightColor(color) : setPenColor(color))}
        strokeWidth={strokeWidth}
        setStrokeWidth={setStrokeWidth}
        stylusOnly={stylusOnly}
        onToggleStylusOnly={() => setStylusOnly((s) => !s)}
        zoom={zoom}
        onZoomOut={() => {
          manualZoomRef.current = true;
          setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))));
        }}
        onZoomIn={() => {
          manualZoomRef.current = true;
          setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))));
        }}
        onFitWidth={handleFitWidth}
        undoCount={undoCount}
        redoCount={redoCount}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onRequestClear={() => setConfirmClear(true)}
        readOnly={readOnly}
      />

      <PageNavigationBar
        pages={pages}
        currentPage={currentPage}
        activeQuestionLabel={activePageMeta.questionLabel}
        questions={questions}
        readOnly={readOnly}
        maxPages={maxPages}
        onSelectPage={onSelectPage}
        onAssignPageQuestion={onAssignPageQuestion}
        onAddPage={onAddPage}
        onRequestDelete={() => setConfirmDelete(true)}
      />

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
