import React from "react";
import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";

/**
 * Booklet page switcher bar with question-tag assignment, add-page, and delete-page controls.
 */
export default function PageNavigationBar({
  pages,
  currentPage,
  activeQuestionLabel,
  questions,
  readOnly,
  maxPages,
  onSelectPage,
  onAssignPageQuestion,
  onAddPage,
  onRequestDelete,
}) {
  return (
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
            value={activeQuestionLabel || ""}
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
          onClick={onRequestDelete}
          title="Delete current page"
        >
          <Trash2 size={15} /> Delete
        </button>
      </div>
    </div>
  );
}
