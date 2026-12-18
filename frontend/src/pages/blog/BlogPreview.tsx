import type { BlogNote } from "./blogData";
import { formatFileSize } from "./blogData";
import { MarkdownNote } from "./MarkdownNote";
import type { FontScaleKey } from "./blogUi";
import { NoteIcon } from "./NoteIcon";

type BlogPreviewProps = {
  note: BlogNote;
  notesById: Map<string, BlogNote>;
  token: string | null;
  fontScale: FontScaleKey;
  fontScaleIndex: number;
  isDefaultScale: boolean;
  onFontScaleChange: (direction: "down" | "reset" | "up") => void;
  onSelectNote: (noteId: string) => void;
};

export function BlogPreview({
  note,
  notesById,
  token,
  fontScale,
  fontScaleIndex,
  isDefaultScale,
  onFontScaleChange,
  onSelectNote,
}: BlogPreviewProps) {
  return (
    <main className="blog-preview">
      <div className="blog-note-tabbar">
        <div className="blog-note-tab"><NoteIcon name="file" /><span>{note.fileName}</span></div>
        <span className="blog-reading-mode">阅读模式</span>
      </div>
      <div className="blog-preview-head">
        <div className="blog-preview-title" title={note.id}>
          <span>{note.folder}</span><span className="blog-path-separator">/</span><strong>{note.fileName}</strong>
        </div>
        <div className="blog-preview-meta">
          <div className="blog-font-toolbar" aria-label="预览字号控制">
            <div className="blog-font-controls">
              <button
                type="button"
                className={`blog-font-btn${fontScaleIndex < 2 ? " is-active" : ""}`}
                aria-label="缩小字号"
                title="缩小字号，可连续点击两次"
                onClick={() => onFontScaleChange("down")}
              >
                <span>A-</span>
              </button>
              <button
                type="button"
                className={`blog-font-btn${isDefaultScale ? " is-active" : ""}`}
                aria-label="恢复标准字号"
                title="恢复标准字号"
                onClick={() => onFontScaleChange("reset")}
              >
                <span>A</span>
              </button>
              <button
                type="button"
                className={`blog-font-btn${fontScaleIndex > 2 ? " is-active" : ""}`}
                aria-label="放大字号"
                title="放大字号，可连续点击两次"
                onClick={() => onFontScaleChange("up")}
              >
                <span>A+</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="blog-preview-scroll">
        <div className={`blog-note-sheet is-font-${fontScale}`}>
          <div className="blog-note-sheet-head">
            <span>MARKDOWN</span>
            <h1>{note.fileName.replace(/\.(md|markdown)$/i, "")}</h1>
          </div>
          <MarkdownNote
            note={note}
            notesById={notesById}
            token={token}
            onSelectNote={onSelectNote}
          />
        </div>
      </div>
      <footer className="blog-reader-status">
        <span><NoteIcon name="file" />{note.folder}</span>
        <span>{formatFileSize(note.fileSize)}<i />同步于 {note.updatedAt}</span>
      </footer>
    </main>
  );
}
