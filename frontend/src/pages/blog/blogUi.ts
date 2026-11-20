import type { BlogNote } from "./blogData";

export type TreeNode = {
  name: string;
  path: string;
  folders: TreeNode[];
  notes: BlogNote[];
};

export const FILE_TYPE_LABEL: Record<BlogNote["fileType"], string> = {
  md: "MD",
  pdf: "PDF",
  image: "IMG",
};

export const FONT_SCALE_STEPS = ["xs", "compact", "default", "large", "xl"] as const;
export const DEFAULT_FONT_SCALE = "default" as const;

export type FontScaleKey = (typeof FONT_SCALE_STEPS)[number];

export function buildTree(notes: BlogNote[]): TreeNode {
  const root: TreeNode = {
    name: "root",
    path: "",
    folders: [],
    notes: [],
  };

  for (const note of notes) {
    const segments = note.folder.split("/").filter(Boolean);
    let currentNode = root;
    let currentPath = "";

    for (const segment of segments) {
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;
      let child = currentNode.folders.find((folder) => folder.path === currentPath);
      if (!child) {
        child = {
          name: segment,
          path: currentPath,
          folders: [],
          notes: [],
        };
        currentNode.folders.push(child);
      }
      currentNode = child;
    }

    currentNode.notes.push(note);
  }

  const sortNode = (node: TreeNode) => {
    node.folders.sort((left, right) => left.name.localeCompare(right.name, "zh-CN"));
    node.notes.sort((left, right) => left.fileName.localeCompare(right.fileName, "zh-CN"));
    node.folders.forEach(sortNode);
  };

  sortNode(root);
  return root;
}

export function getDefaultExpandedPaths(notes: BlogNote[]) {
  const paths = new Set<string>();
  notes[0]?.folder
    .split("/")
    .filter(Boolean)
    .reduce((currentPath, segment) => {
      const nextPath = currentPath ? `${currentPath}/${segment}` : segment;
      paths.add(nextPath);
      return nextPath;
    }, "");
  return paths;
}

export function getPreviewTone(fileType: BlogNote["fileType"]) {
  if (fileType === "pdf") return "文档预览";
  if (fileType === "image") return "图像预览";
  return "Markdown 预览";
}
