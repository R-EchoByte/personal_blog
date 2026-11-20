import { useMemo, useState } from "react";

import "./SoftwareAdminPage.css";
import "./blog/blog-layout.css";
import "./blog/blog-tree.css";
import "./blog/blog-preview.css";
import { BlogLoginGate } from "./blog/BlogLoginGate";
import { BlogPreview } from "./blog/BlogPreview";
import { BLOG_NOTES } from "./blog/blogData";
import { BlogTree } from "./blog/BlogTree";
import { buildTree, getDefaultExpandedPaths } from "./blog/blogUi";
import { useFontScale } from "./blog/useFontScale";
import { useResizableSidebar } from "./blog/useResizableSidebar";

export default function BlogPage() {
  const tree = useMemo(() => buildTree(BLOG_NOTES), []);
  const [activeNoteId, setActiveNoteId] = useState(BLOG_NOTES[0]?.id ?? "");
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() =>
    getDefaultExpandedPaths(BLOG_NOTES),
  );
  const { fontScale, fontScaleIndex, changeFontScale, isDefaultScale } =
    useFontScale();
  const { pageRef, sidebarWidth, isDesktop, handleResizeStart } =
    useResizableSidebar();

  const activeNote =
    BLOG_NOTES.find((note) => note.id === activeNoteId) ?? BLOG_NOTES[0] ?? null;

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

  const handleSelectNote = (noteId: string) => {
    setActiveNoteId(noteId);
  };

  if (!activeNote) {
    return (
      <section className="blog-page">
        <div className="blog-empty">没有可预览的笔记。</div>
      </section>
    );
  }

  return (
    <BlogLoginGate>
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
          notesCount={BLOG_NOTES.length}
          tree={tree}
          expandedPaths={expandedPaths}
          activeNoteId={activeNote.id}
          onToggleFolder={handleToggleFolder}
          onSelectNote={handleSelectNote}
        />

        <button
          type="button"
          className="blog-resizer"
          aria-label="调整目录宽度"
          onPointerDown={handleResizeStart}
        />

        <BlogPreview
          note={activeNote}
          fontScale={fontScale}
          fontScaleIndex={fontScaleIndex}
          isDefaultScale={isDefaultScale}
          onFontScaleChange={changeFontScale}
        />
      </section>
    </BlogLoginGate>
  );
}
