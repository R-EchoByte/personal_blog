import type { BlogNote } from "./blogData";
import { FILE_TYPE_LABEL, type FontScaleKey, getPreviewTone } from "./blogUi";

type BlogPreviewProps = {
  note: BlogNote;
  fontScale: FontScaleKey;
  fontScaleIndex: number;
  isDefaultScale: boolean;
  onFontScaleChange: (direction: "down" | "reset" | "up") => void;
};

export function BlogPreview({
  note,
  fontScale,
  fontScaleIndex,
  isDefaultScale,
  onFontScaleChange,
}: BlogPreviewProps) {
  return (
    <main className="blog-preview">
      <div className="blog-preview-head">
        <div className="blog-preview-title">
          <span>{getPreviewTone(note.fileType)}</span>
          <h1>{note.fileName}</h1>
          <p>{note.title}</p>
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
          <span>{FILE_TYPE_LABEL[note.fileType]}</span>
          <span>{note.fileSize}</span>
          <span>{note.updatedAt}</span>
        </div>
      </div>

      <div className="blog-preview-scroll">
        <div className={`blog-note-sheet is-${note.fileType} is-font-${fontScale}`}>
          <div className="blog-note-sheet-head">
            <span>{note.summary}</span>
          </div>

          {note.fileType === "image" ? (
            <div className="blog-note-asset">
              <div className="blog-note-asset-box">
                <span>图片占位预览</span>
                <strong>{note.fileName}</strong>
              </div>
            </div>
          ) : null}

          {note.fileType === "pdf" ? (
            <div className="blog-note-asset">
              <div className="blog-note-asset-box">
                <span>PDF 占位预览</span>
                <strong>{note.fileName}</strong>
              </div>
            </div>
          ) : null}

          <div className="blog-note-content">
            {note.content.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
