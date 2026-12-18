export type BlogNote = {
  id: string;
  title: string;
  folder: string;
  fileName: string;
  fileSize: number | string;
  updatedAt: string;
  markdown: string;
};

export type NotesResponse = {
  notes: BlogNote[];
  syncedAt: string | null;
  commit: string | null;
};

export function formatFileSize(value: number | string): string {
  if (typeof value === "string") return value;
  if (!Number.isFinite(value) || value < 0) return "0 B";

  const units = ["B", "KB", "MB", "GB"];
  let size = value;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }

  const rounded = index === 0 ? size : Math.round(size * 10) / 10;
  return `${rounded} ${units[index]}`;
}

export function formatSyncTime(value: string | null): string {
  if (!value) return "尚未同步";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN", { hour12: false });
}
