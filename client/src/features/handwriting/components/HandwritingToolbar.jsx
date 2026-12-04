import React from "react";
import {
  Eraser,
  Hand,
  Highlighter,
  Maximize2,
  Pen,
  Pencil,
  Redo2,
  RotateCcw,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { WIDTH_PRESETS } from "../constants/drawingConstants";

/**
 * Top handwriting toolbar for tool selection, ink palette, brush thickness, undo/redo, palm rejection, and zoom.
 */
export default function HandwritingToolbar({
  tool,
  setTool,
  activeColors,
  selectedColor,
  onSelectColor,
  strokeWidth,
  setStrokeWidth,
  stylusOnly,
  onToggleStylusOnly,
  zoom,
  onZoomOut,
  onZoomIn,
  onFitWidth,
  undoCount,
  redoCount,
  onUndo,
  onRedo,
  onRequestClear,
  readOnly,
}) {
  return (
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
            onClick={() => onSelectColor(c.value)}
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
          onClick={onUndo}
          disabled={readOnly || undoCount === 0}
          title="Undo"
          aria-label="Undo"
        >
          <Undo2 size={16} />
        </button>
        <button
          type="button"
          className="tool-btn icon-only"
          onClick={onRedo}
          disabled={readOnly || redoCount === 0}
          title="Redo"
          aria-label="Redo"
        >
          <Redo2 size={16} />
        </button>
        <button
          type="button"
          className="tool-btn danger-subtle"
          onClick={onRequestClear}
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
          onClick={onToggleStylusOnly}
          title="Stylus-only mode (palm rejection)"
        >
          <Hand size={15} />
          <span>{stylusOnly ? "Stylus Only" : "Stylus + Touch"}</span>
        </button>

        <button
          type="button"
          className="tool-btn icon-only"
          onClick={onZoomOut}
          title="Zoom out"
          aria-label="Zoom out"
        >
          <ZoomOut size={16} />
        </button>
        <span className="zoom-readout">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="tool-btn icon-only"
          onClick={onZoomIn}
          title="Zoom in"
          aria-label="Zoom in"
        >
          <ZoomIn size={16} />
        </button>
        <button
          type="button"
          className="tool-btn icon-only"
          onClick={onFitWidth}
          title="Fit page width"
          aria-label="Fit width"
        >
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  );
}
