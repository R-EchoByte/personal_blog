import { useCallback, useEffect, useMemo, useState } from "react";

import "./SoftwareAdminPage.css";
import "./blog/blog-layout.css";
import "./blog/blog-tree.css";
import "./blog/blog-preview.css";
import { BlogLoginGate } from "./blog/BlogLoginGate";
import { BlogPreview } from "./blog/BlogPreview";
import type { BlogNote } from "./blog/blogData";
import { BlogTree } from "./blog/BlogTree";
import { buildTree, getDefaultExpandedPaths, type FontScaleKey } from "./blog/blogUi";
import { useBlogNotes, type BlogNotesStatus } from "./blog/useBlogNotes";
import { useFontScale } from "./blog/useFontScale";
import { useResizableSidebar } from "./blog/useResizableSidebar";
import { getStoredAdminToken } from "./software/softwareAdminSupport";

export default function BlogPage() {
  return (
    <BlogLoginGate>
      <BlogWorkspace />
    </BlogLoginGate>
  );
}

function BlogWorkspace() {
  const { notes, syncedAt, status, error, syncError, syncBusy, load, sync } =
    useBlogNotes();
  const { fontScale, fontScaleIndex, changeFontScale, isDefaultScale } =
    useFontScale();
  const { pageRef, sidebarWidth, isDesktop, handleResizeStart } =
    useResizableSidebar();
  const [token] = useState(getStoredAdminToken);
  const [activeNoteId, setActiveNoteId] = useState("");
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(
    () => new Set<string>(),
  );

  const tree = useMemo(() => buildTree(notes), [notes]);

  const notesById = useMemo(() => {
    const map = new Map<string, BlogNote>();
    for (const note of notes) {
      map.set(note.id, note);
      if (note.folder) {
        map.set(`${note.folder}/${note.fileName}`, note);
      }
    }
    return map;
  }, [notes]);

  useEffect(() => {
    if (notes.length === 0) return;
    setActiveNoteId((previous) =>
      notes.some((note) => note.id === previous) ? previous : notes[0].id,
    );
    setExpandedPaths((previous) =>
      previous.size > 0 ? previous : getDefaultExpandedPaths(notes),
    );
  }, [notes]);

  const activeNote =
    notes.find((note) => note.id === activeNoteId) ?? notes[0] ?? null;

  const handleToggleFolder = (path: string) => {
    setExpandedPaths((previous) => {
      const next = new Set(previous);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const handleSelectNote = useCallback((noteId: string) => {
    setActiveNoteId(noteId);
  }, []);

  return (
    <section
      className="blog-page"
      ref={pageRef}
      style={
        isDesktop
          ? { gridTemplateColumns: `${sidebarWidth}px 10px minmax(0, 1fr)` }
          : undefined
      }
    >
      <BlogTree
        notesCount={notes.length}
        tree={tree}
        expandedPaths={expandedPaths}
        activeNoteId={activeNote?.id ?? ""}
        syncedAt={syncedAt}
        syncBusy={syncBusy}
        syncError={syncError}
        onToggleFolder={handleToggleFolder}
        onSelectNote={handleSelectNote}
        onSync={sync}
      />

      <button
        type="button"
        className="blog-resizer"
        aria-label="调整目录宽度"
        onPointerDown={handleResizeStart}
      />

      <BlogPreviewArea
        status={status}
        error={error}
        syncBusy={syncBusy}
        activeNote={activeNote}
        notesById={notesById}
        token={token}
        fontScale={fontScale}
        fontScaleIndex={fontScaleIndex}
        isDefaultScale={isDefaultScale}
        onFontScaleChange={changeFontScale}
        onSelectNote={handleSelectNote}
        onRetry={load}
        onSync={sync}
      />
    </section>
  );
}

type BlogPreviewAreaProps = {
  status: BlogNotesStatus;
  error: string;
  syncBusy: boolean;
  activeNote: BlogNote | null;
  notesById: Map<string, BlogNote>;
  token: string | null;
  fontScale: FontScaleKey;
  fontScaleIndex: number;
  isDefaultScale: boolean;
  onFontScaleChange: (direction: "down" | "reset" | "up") => void;
  onSelectNote: (noteId: string) => void;
  onRetry: () => void;
  onSync: () => void;
};

function BlogPreviewArea({
  status,
  error,
  syncBusy,
  activeNote,
  notesById,
  token,
  fontScale,
  fontScaleIndex,
  isDefaultScale,
  onFontScaleChange,
  onSelectNote,
  onRetry,
  onSync,
}: BlogPreviewAreaProps) {
  if (status === "loading") {
    return (
      <main className="blog-preview">
        <div className="blog-preview-scroll">
          <div className="blog-state">
            <span className="blog-state-spinner" aria-hidden="true" />
            <p>正在加载笔记…</p>
          </div>
        </div>
      </main>
    );
  }

  if (status === "error") {
    return (
      <main className="blog-preview">
        <div className="blog-preview-scroll">
          <div className="blog-state">
            <p className="blog-state-title">笔记加载失败</p>
            <p className="blog-state-detail">{error}</p>
            <div className="blog-state-actions">
              <button type="button" className="blog-state-btn" onClick={onRetry}>
                重试
              </button>
              <button
                type="button"
                className="blog-state-btn is-primary"
                onClick={onSync}
                disabled={syncBusy}
              >
                {syncBusy ? "同步中…" : "同步文档"}
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (!activeNote) {
    return (
      <main className="blog-preview">
        <div className="blog-preview-scroll">
          <div className="blog-state">
            <p className="blog-state-title">暂无笔记</p>
            <p className="blog-state-detail">
              点击「同步文档」从笔记仓库拉取内容。
            </p>
            <div className="blog-state-actions">
              <button
                type="button"
                className="blog-state-btn is-primary"
                onClick={onSync}
                disabled={syncBusy}
              >
                {syncBusy ? "同步中…" : "同步文档"}
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <BlogPreview
      note={activeNote}
      notesById={notesById}
      token={token}
      fontScale={fontScale}
      fontScaleIndex={fontScaleIndex}
      isDefaultScale={isDefaultScale}
      onFontScaleChange={onFontScaleChange}
      onSelectNote={onSelectNote}
    />
  );
}
