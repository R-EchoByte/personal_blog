import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import type { BlogNote } from "./blogData";
import { fetchNoteAsset } from "./blogNotesApi";
import { resolveRepoPath } from "./blogPath";

type MarkdownNoteProps = {
  note: BlogNote;
  notesById: Map<string, BlogNote>;
  token: string | null;
  onSelectNote: (noteId: string) => void;
};

export function MarkdownNote({ note, notesById, token, onSelectNote }: MarkdownNoteProps) {
  const folder = note.id.includes("/") ? note.id.slice(0, note.id.lastIndexOf("/")) : "";
  const components = useMemo<Components>(
    () => buildComponents(folder, notesById, token, onSelectNote),
    [folder, notesById, token, onSelectNote],
  );

  return (
    <div className="blog-markdown">
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {note.markdown}
      </Markdown>
    </div>
  );
}

function buildComponents(
  folder: string,
  notesById: Map<string, BlogNote>,
  token: string | null,
  onSelectNote: (noteId: string) => void,
): Components {
  return {
    a({ node: _node, href, children, ...rest }) {
      const resolved = resolveRepoPath(folder, href ?? "");
      if (resolved) {
        const targetNote = notesById.get(resolved);
        if (targetNote) {
          return (
            <button
              type="button"
              className="blog-md-note-link"
              onClick={() => onSelectNote(targetNote.id)}
            >
              {children}
            </button>
          );
        }
        return (
          <NoteAttachmentLink repoPath={resolved} token={token}>
            {children}
          </NoteAttachmentLink>
        );
      }

      const external = /^https?:\/\//i.test(href ?? "");
      return (
        <a
          href={href}
          {...(external ? { target: "_blank", rel: "noreferrer noopener" } : {})}
          {...rest}
        >
          {children}
        </a>
      );
    },
    img({ node: _node, src, alt, ...rest }) {
      const resolved = src ? resolveRepoPath(folder, src) : null;
      if (!resolved) {
        return <img src={src} alt={alt ?? ""} loading="lazy" {...rest} />;
      }
      return <NoteImage repoPath={resolved} alt={alt ?? ""} token={token} />;
    },
  };
}

function useAssetBlob(repoPath: string, token: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!token) {
      setUrl(null);
      setFailed(true);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setUrl(null);
    setFailed(false);

    fetchNoteAsset(token, repoPath)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [repoPath, token]);

  return { url, failed };
}

function NoteImage({
  repoPath,
  alt,
  token,
}: {
  repoPath: string;
  alt: string;
  token: string | null;
}) {
  const { url, failed } = useAssetBlob(repoPath, token);
  if (failed) {
    return <span className="blog-md-image-failed">图片无法加载：{repoPath}</span>;
  }
  if (!url) {
    return <span className="blog-md-image-loading">正在加载图片…</span>;
  }
  return <img className="blog-md-image" src={url} alt={alt} loading="lazy" />;
}

function NoteAttachmentLink({
  repoPath,
  token,
  children,
}: {
  repoPath: string;
  token: string | null;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleClick = async (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (!token || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const blob = await fetchNoteAsset(token, repoPath);
      const objectUrl = URL.createObjectURL(blob);
      const fileName = repoPath.split("/").pop() ?? "download";
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <a
      href="#"
      className={`blog-md-asset-link${failed ? " is-failed" : ""}`}
      onClick={handleClick}
    >
      {children}
    </a>
  );
}
