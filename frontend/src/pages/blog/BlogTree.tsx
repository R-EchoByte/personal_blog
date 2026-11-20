import type { BlogNote } from "./blogData";
import { FILE_TYPE_LABEL, type TreeNode } from "./blogUi";

type BlogTreeProps = {
  notesCount: number;
  tree: TreeNode;
  expandedPaths: Set<string>;
  activeNoteId: string;
  onToggleFolder: (path: string) => void;
  onSelectNote: (noteId: string) => void;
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
            >
              <span className={`blog-tree-caret${isExpanded ? " is-open" : ""}`}>⌄</span>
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
    >
      <span className="blog-tree-note-type">{FILE_TYPE_LABEL[note.fileType]}</span>
      <span className="blog-tree-note-text">
        <strong>{note.fileName}</strong>
        <span>{note.title}</span>
      </span>
    </button>
  );
}

export function BlogTree(props: BlogTreeProps) {
  return (
    <aside className="blog-sidebar">
      <div className="blog-sidebar-head">
        <p>文章与笔记</p>
        <span>{props.notesCount} 个文件</span>
      </div>
      <div className="blog-sidebar-scroll">
        <TreeBranch {...props} node={props.tree} />
      </div>
    </aside>
  );
}
