import React, { useEffect, useRef, useState } from "react";
import { getStoredToken } from "../../../api/http";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock3,
  Eraser,
  Eye,
  EyeOff,
  FileText,
  Highlighter,
  Maximize,
  Maximize2,
  MessageSquarePlus,
  Minimize,
  MousePointer,
  Pen,
  Redo2,
  ShieldCheck,
  Square,
  Type,
  Underline,
  Undo2,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { tabletSheetsApi } from "../../../api/tabletSheets.api";
import {
  BOOKLET_HEIGHT,
  BOOKLET_WIDTH,
  drawBookletPaper,
  renderStrokesToInkCanvas,
} from "../utils/strokeRenderer";
import AnnotationCanvas from "../components/AnnotationCanvas";
import LoadingState from "../../../components/common/LoadingState";
import EmptyState from "../../../components/common/EmptyState";

const API_BASE = import.meta.env.VITE_API_URL || "/api";

const ANNOTATION_TOOLS = [
  { id: "none", label: "Pan / Read", icon: MousePointer },
  { id: "pen", label: "Pen", icon: Pen },
  { id: "highlighter", label: "Highlight", icon: Highlighter },
  { id: "text", label: "Text", icon: Type },
  { id: "check", label: "Check ✓", icon: Check },
  { id: "cross", label: "Cross ✕", icon: X },
  { id: "underline", label: "Underline", icon: Underline },
  { id: "rect", label: "Rectangle", icon: Square },
  { id: "circle", label: "Circle", icon: Circle },
  { id: "comment", label: "Comment", icon: MessageSquarePlus },
  { id: "eraser", label: "Erase", icon: Eraser },
];

const ANNOTATION_COLORS = ["#dc2626", "#2563eb", "#16a34a", "#7c3aed"];

function PageThumbnail({ page, exam, active, onClick }) {
  const thumbRef = useRef(null);
  useEffect(() => {
    const c = thumbRef.current;
    if (!c) return;
    c.width = 180;
    c.height = 248;
    const ctx = c.getContext("2d");
    ctx.setTransform(0.2, 0, 0, 0.2, 0, 0);
    drawBookletPaper(ctx, {
      pageNumber: page.pageNumber,
      questionLabel: page.questionLabel,
      examTitle: exam?.title,
      subject: exam?.subject,
    });
    if (Array.isArray(page.strokes) && page.strokes.length > 0) {
      for (const s of page.strokes) {
        if (!s.points?.length) continue;
        ctx.save();
        ctx.strokeStyle = s.tool === "eraser" ? "#fff" : s.color || "#1e3a8a";
        ctx.globalAlpha = s.alpha ?? 1;
        ctx.lineWidth = Math.max(1.5, s.width || 2.5);
        ctx.beginPath();
        ctx.moveTo(s.points[0][0], s.points[0][1]);
        for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i][0], s.points[i][1]);
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [page, exam?.title, exam?.subject]);

  return (
    <button type="button" className={`viewer-thumb-btn ${active ? "active" : ""}`} onClick={onClick}>
      <canvas ref={thumbRef} className="viewer-thumb-canvas" />
      <span>
        P{page.pageNumber} {page.questionLabel ? `· ${page.questionLabel}` : ""}
      </span>
    </button>
  );
}

function VectorAnswerPage({
  page,
  exam,
  zoom,
  annotations,
  annotationTool,
  annotationColor,
  annotationsVisible,
  readOnlyAnnotations,
  onAddAnnotation,
  onRemoveAnnotation,
}) {
  const paperRef = useRef(null);
  const inkRef = useRef(null);
  const [blobSrc, setBlobSrc] = useState("");
  const hasVectorStrokes = Array.isArray(page?.strokes) && page.strokes.length > 0;

  useEffect(() => {
    if (!hasVectorStrokes) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const paper = paperRef.current;
    const ink = inkRef.current;
    if (!paper || !ink) return;

    paper.width = BOOKLET_WIDTH * dpr;
    paper.height = BOOKLET_HEIGHT * dpr;
    const pCtx = paper.getContext("2d");
    pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBookletPaper(pCtx, {
      pageNumber: page.pageNumber,
      questionLabel: page.questionLabel,
      examTitle: exam?.title,
      subject: exam?.subject,
    });

    ink.width = BOOKLET_WIDTH * dpr;
    ink.height = BOOKLET_HEIGHT * dpr;
    renderStrokesToInkCanvas(ink, page.strokes, dpr);
  }, [hasVectorStrokes, page, exam?.title, exam?.subject]);

  useEffect(() => {
    if (hasVectorStrokes || page?.imageData || !page?.snapshotUrl) return;
    let revoked = "";
    let alive = true;
    const token = getStoredToken();
    const url = page.snapshotUrl.startsWith("/api")
      ? `${API_BASE}${page.snapshotUrl.replace(/^\/api/, "")}`
      : page.snapshotUrl;
    fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (blob && alive) {
          revoked = URL.createObjectURL(blob);
          setBlobSrc(revoked);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [hasVectorStrokes, page?.imageData, page?.snapshotUrl]);

  const widthPx = Math.round(BOOKLET_WIDTH * zoom);
  const heightPx = Math.round(BOOKLET_HEIGHT * zoom);
  const src = page?.imageData || blobSrc;

  return (
    <div
      className="viewer-image-frame vector-frame"
      style={{ width: widthPx, height: heightPx, position: "relative" }}
    >
      {hasVectorStrokes ? (
        <>
          <canvas
            ref={paperRef}
            style={{
              position: "absolute",
              inset: 0,
              width: widthPx,
              height: heightPx,
              display: "block",
              zIndex: 1,
            }}
          />
          <canvas
            ref={inkRef}
            style={{
              position: "absolute",
              inset: 0,
              width: widthPx,
              height: heightPx,
              display: "block",
              zIndex: 2,
            }}
          />
        </>
      ) : src ? (
        <img
          src={src}
          alt={`Answer sheet page ${page.pageNumber}`}
          style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
        />
      ) : (
        <div style={{ padding: 40, textAlign: "center", color: "#64748b" }}>
          No handwriting strokes on this page.
        </div>
      )}

      <AnnotationCanvas
        pageNumber={page.pageNumber}
        annotations={annotations}
        tool={annotationTool}
        color={annotationColor}
        widthPx={widthPx}
        heightPx={heightPx}
        visible={annotationsVisible}
        readOnly={readOnlyAnnotations}
        onAddAnnotation={onAddAnnotation}
        onRemoveAnnotation={onRemoveAnnotation}
      />
    </div>
  );
}

export default function AnswerSheetViewer({
  attemptId = "",
  attempt: propAttempt = null,
  exam: propExam = null,
  sheet: propSheet = null,
  questions = [],
  currentPage: controlledPage,
  onPageChange,
  filterQuestionLabel = "",
  annotations = [],
  enableAnnotations = false,
  readOnlyAnnotations = false,
  onAnnotationsChange,
}) {
  const [loaded, setLoaded] = useState(null);
  const [loading, setLoading] = useState(Boolean(attemptId && !propSheet));
  const [error, setError] = useState("");
  const [internalPage, setInternalPage] = useState(1);
  const [zoom, setZoom] = useState(0.85);
  const [fullscreen, setFullscreen] = useState(false);
  const [showThumbnails, setShowThumbnails] = useState(true);
  const [annotationsVisible, setAnnotationsVisible] = useState(true);
  const [annotationTool, setAnnotationTool] = useState("none");
  const [annotationColor, setAnnotationColor] = useState(ANNOTATION_COLORS[0]);
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const stageRef = useRef(null);

  useEffect(() => {
    if (!attemptId || propSheet) return;
    let alive = true;
    setLoading(true);
    setError("");
    tabletSheetsApi
      .getForReview(attemptId)
      .then((res) => {
        if (alive) setLoaded(res);
      })
      .catch((err) => {
        if (alive) setError(err.message || "Could not load answer sheet.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [attemptId, propSheet]);

  const attempt = propAttempt || loaded?.attempt;
  const exam = propExam || loaded?.exam;
  const sheet = propSheet || loaded?.sheet;
  const pages = sheet?.pages || [];

  const activePageNum = controlledPage ?? internalPage;
  const setActivePageNum = (p) => {
    setInternalPage(p);
    onPageChange?.(p);
  };

  const fitToScreen = () => {
    const el = stageRef.current;
    if (!el) return;
    const fit = Math.max(0.45, Math.min(1.3, Number(((el.clientWidth - 36) / BOOKLET_WIDTH).toFixed(2))));
    setZoom(fit);
  };

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = Math.max(0.48, Math.min(0.95, Number(((el.clientWidth - 36) / BOOKLET_WIDTH).toFixed(2))));
    setZoom(fit);
  }, [pages.length]);

  const handleAddAnnotation = (ann) => {
    setUndoStack((prev) => [...prev.slice(-29), annotations]);
    setRedoStack([]);
    onAnnotationsChange?.([...annotations, ann]);
  };

  const handleRemoveAnnotation = (annId) => {
    setUndoStack((prev) => [...prev.slice(-29), annotations]);
    setRedoStack([]);
    onAnnotationsChange?.(annotations.filter((a) => a.id !== annId));
  };

  const handleUndoAnnotation = () => {
    if (!undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, annotations]);
    setUndoStack((u) => u.slice(0, -1));
    onAnnotationsChange?.(prev);
  };

  const handleRedoAnnotation = () => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, annotations]);
    setRedoStack((r) => r.slice(0, -1));
    onAnnotationsChange?.(next);
  };

  if (loading) return <LoadingState label="Loading handwritten answer sheet…" />;
  if (error)
    return (
      <div className="error" role="alert">
        {error}
      </div>
    );
  if (!sheet || pages.length === 0) {
    return (
      <EmptyState
        title="No handwritten pages saved"
        description="This attempt has no saved answer-sheet pages available to preview."
      />
    );
  }

  const displayedPages = filterQuestionLabel
    ? pages.filter((p) => p.questionLabel === filterQuestionLabel)
    : pages;
  const activePage = pages.find((p) => p.pageNumber === activePageNum) || displayedPages[0] || pages[0];
  const pageAnnotationCount = annotations.filter(
    (a) => Number(a.pageNumber) === Number(activePage.pageNumber)
  ).length;

  return (
    <div className={`answer-viewer-shell ${fullscreen ? "viewer-fullscreen" : ""}`}>
      <div className="viewer-meta-bar">
        <div className="viewer-meta-items">
          <span>
            <User size={14} /> <strong>{attempt?.student?.name || "Student"}</strong>{" "}
            <small>{attempt?.student?.email || ""}</small>
          </span>
          <span>
            <FileText size={14} /> {exam?.title || "Examination"} ({exam?.subject || ""})
          </span>
          <span>
            <Clock3 size={14} /> Submitted:{" "}
            {attempt?.submittedAt ? new Date(attempt.submittedAt).toLocaleString() : "In Progress"}
          </span>
          <span>
            <ShieldCheck size={14} /> Sheet Rev #{sheet?.revision || activePage?.revision || 1} (Read-Only
            Original)
          </span>
        </div>

        <div className="viewer-zoom-controls">
          <button
            type="button"
            className="tool-btn icon-only"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
            title="Zoom out"
          >
            <ZoomOut size={16} />
          </button>
          <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="tool-btn icon-only"
            onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
            title="Zoom in"
          >
            <ZoomIn size={16} />
          </button>
          <button type="button" className="tool-btn" onClick={fitToScreen} title="Fit to screen">
            <Maximize2 size={14} /> <span>Fit</span>
          </button>
          <button
            type="button"
            className="tool-btn icon-only"
            onClick={() => setFullscreen((f) => !f)}
            title={fullscreen ? "Exit full screen" : "Full screen"}
          >
            {fullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
          </button>
        </div>
      </div>

      {/* Digital Annotation Toolbar */}
      {enableAnnotations && (
        <div className="annotation-toolbar" role="toolbar" aria-label="Teacher annotation tools">
          <div className="toolbar-group">
            {ANNOTATION_TOOLS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                disabled={readOnlyAnnotations && id !== "none"}
                className={`tool-btn ${annotationTool === id ? "active" : ""}`}
                onClick={() => setAnnotationTool(id)}
                title={label}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="toolbar-divider" />

          <div className="toolbar-group">
            {ANNOTATION_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`color-swatch ${annotationColor === c ? "active" : ""}`}
                style={{ backgroundColor: c }}
                disabled={readOnlyAnnotations}
                onClick={() => setAnnotationColor(c)}
                title="Annotation color"
              />
            ))}
          </div>

          <div className="toolbar-divider" />

          <div className="toolbar-group">
            <button
              type="button"
              className="tool-btn icon-only"
              disabled={readOnlyAnnotations || undoStack.length === 0}
              onClick={handleUndoAnnotation}
              title="Undo annotation"
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              className="tool-btn icon-only"
              disabled={readOnlyAnnotations || redoStack.length === 0}
              onClick={handleRedoAnnotation}
              title="Redo annotation"
            >
              <Redo2 size={14} />
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => setAnnotationsVisible((v) => !v)}
              title="Toggle annotations visibility"
            >
              {annotationsVisible ? <Eye size={14} /> : <EyeOff size={14} />}
              <span>{pageAnnotationCount} ann</span>
            </button>
          </div>
        </div>
      )}

      {(sheet?.questionStates?.length > 0 || questions.length > 0) && (
        <div className="viewer-question-strip">
          <small>Jump to question pages:</small>
          {(sheet.questionStates || []).map((qs) => (
            <button
              key={qs.questionKey}
              type="button"
              className={`viewer-q-pill ${activePage?.questionLabel === qs.questionLabel ? "active" : ""}`}
              disabled={!qs.linkedPages?.length}
              onClick={() => qs.linkedPages?.[0] && setActivePageNum(qs.linkedPages[0])}
            >
              {qs.questionLabel}:{" "}
              {qs.linkedPages?.length ? qs.linkedPages.map((p) => `P${p}`).join(",") : "—"}
            </button>
          ))}
        </div>
      )}

      <div className="viewer-page-strip">
        <button
          type="button"
          className="page-nav-btn"
          disabled={activePage.pageNumber <= 1}
          onClick={() => setActivePageNum(Math.max(1, activePage.pageNumber - 1))}
        >
          <ChevronLeft size={15} /> Prev
        </button>

        <div className="page-pills">
          {pages.map((pg) => (
            <button
              key={pg.pageId || pg.pageNumber}
              type="button"
              className={`page-pill ${pg.pageNumber === activePage.pageNumber ? "active" : ""}`}
              onClick={() => setActivePageNum(pg.pageNumber)}
            >
              <span>P{pg.pageNumber}</span>
              {pg.questionLabel && <small>{pg.questionLabel}</small>}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button type="button" className="page-nav-btn" onClick={() => setShowThumbnails((v) => !v)}>
            {showThumbnails ? "Hide Thumbs" : "Thumbs"}
          </button>
          <button
            type="button"
            className="page-nav-btn"
            disabled={activePage.pageNumber >= pages.length}
            onClick={() => setActivePageNum(Math.min(pages.length, activePage.pageNumber + 1))}
          >
            Next <ChevronRight size={15} />
          </button>
        </div>
      </div>

      <div className={`viewer-stage-layout ${showThumbnails && pages.length > 1 ? "with-thumbs" : ""}`}>
        {showThumbnails && pages.length > 1 && (
          <div className="viewer-thumbs-rail" aria-label="Page thumbnails">
            {pages.map((pg) => (
              <PageThumbnail
                key={pg.pageId || pg.pageNumber}
                page={pg}
                exam={exam}
                active={pg.pageNumber === activePage.pageNumber}
                onClick={() => setActivePageNum(pg.pageNumber)}
              />
            ))}
          </div>
        )}

        <div className="viewer-image-stage" ref={stageRef}>
          <VectorAnswerPage
            page={activePage}
            exam={exam}
            zoom={zoom}
            annotations={annotations}
            annotationTool={enableAnnotations ? annotationTool : "none"}
            annotationColor={annotationColor}
            annotationsVisible={annotationsVisible}
            readOnlyAnnotations={readOnlyAnnotations || !enableAnnotations}
            onAddAnnotation={handleAddAnnotation}
            onRemoveAnnotation={handleRemoveAnnotation}
          />
        </div>
      </div>
    </div>
  );
}
