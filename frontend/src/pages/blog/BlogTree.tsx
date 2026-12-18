import type { BlogNote } from "./blogData";
import { formatSyncTime } from "./blogData";
import type { TreeNode } from "./blogUi";
import { NoteIcon } from "./NoteIcon";

type BlogTreeProps = {
  notesCount: number;
  tree: TreeNode;
  expandedPaths: Set<string>;
  activeNoteId: string;
  syncedAt: string | null;
  syncBusy: boolean;
  syncError: string;
  onToggleFolder: (path: string) => void;
  onSelectNote: (noteId: string) => void;
  onSync: () => void;
};

type TreeBranchProps = {
  node: TreeNode;
  depth?: number;
  expandedPaths: Set<string>;
  activeNoteId: string;
  onToggleFolder: (path: string) => void;
  onSelectNote: (noteId: string) => void;
};

function TreeBranch({
  node,
  depth = 0,
  expandedPaths,
  activeNoteId,
  onToggleFolder,
  onSelectNote,
}: TreeBranchProps) {
  return (
    <div className="blog-tree-branch">
      {node.folders.map((folder) => {
        const isExpanded = expandedPaths.has(folder.path);
        return (
          <div className="blog-tree-group" key={folder.path}>
            <button
              type="button"
              className="blog-tree-folder"
              style={{ paddingLeft: `${14 + depth * 16}px` }}
              onClick={() => onToggleFolder(folder.path)}
              aria-expanded={isExpanded}
              title={folder.path}
            >
              <span className={`blog-tree-caret${isExpanded ? " is-open" : ""}`}><NoteIcon name="chevron" /></span>
              <NoteIcon name="folder" />
              <span className="blog-tree-folder-name">{folder.name}</span>
            </button>
            {isExpanded ? (
              <TreeBranch
                node={folder}
                depth={depth + 1}
                expandedPaths={expandedPaths}
                activeNoteId={activeNoteId}
                onToggleFolder={onToggleFolder}
                onSelectNote={onSelectNote}
              />
            ) : null}
          </div>
        );
      })}

      {node.notes.map((note) => (
        <TreeNote
          key={note.id}
          note={note}
          depth={depth}
          isActive={note.id === activeNoteId}
          onSelectNote={onSelectNote}
        />
      ))}
    </div>
  );
}

function TreeNote({
  note,
  depth,
  isActive,
  onSelectNote,
}: {
  note: BlogNote;
  depth: number;
  isActive: boolean;
  onSelectNote: (noteId: string) => void;
}) {
  return (
    <button
      type="button"
      className={`blog-tree-note${isActive ? " is-active" : ""}`}
      style={{ paddingLeft: `${38 + depth * 16}px` }}
      onClick={() => onSelectNote(note.id)}
      aria-current={isActive ? "page" : undefined}
      title={note.id}
    >
      <span className="blog-tree-note-type"><NoteIcon name="file" /></span>
      <span className="blog-tree-note-text">
        <strong>{note.fileName.replace(/\.(md|markdown)$/i, "")}</strong>
      </span>
    </button>
  );
}

export function BlogTree(props: BlogTreeProps) {
  return (
    <aside className="blog-sidebar">
      <div className="blog-sidebar-head">
        <div className="blog-vault-mark"><NoteIcon name="vault" /></div>
        <div className="blog-sidebar-head-text">
          <p>Resohub 笔记库</p>
          <span>{props.notesCount} 篇笔记 · 私人知识空间</span>
        </div>
        <a className="blog-home-link" href="/" aria-label="返回首页" title="返回首页"><NoteIcon name="home" /></a>
      </div>
      <div className="blog-explorer-toolbar">
        <span className="blog-explorer-label">文件列表</span>
        <button
          type="button"
          className="blog-sync-btn"
          onClick={props.onSync}
          disabled={props.syncBusy}
        >
          <NoteIcon name="sync" />
          {props.syncBusy ? "同步中…" : "同步文档"}
        </button>
      </div>
      <div className="blog-sidebar-scroll">
        {props.syncError ? <div className="blog-sync-error" role="alert">{props.syncError}</div> : null}
        <TreeBranch {...props} node={props.tree} />
      </div>
      <div className="blog-sidebar-foot" title={props.syncedAt ?? "尚未同步"}>
        <span />{props.syncedAt ? `上次同步 ${formatSyncTime(props.syncedAt)}` : "尚未同步"}
      </div>
    </aside>
  );
}
