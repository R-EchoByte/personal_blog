import type { PublishedResource, ToolCategory } from "./types";

export type UploadFormState = {
  kind: "script" | "tool";
  name: string;
  summary: string;
  category: Exclude<ToolCategory, "全部">;
  platforms: string;
  tags: string;
  note: string;
  software_id: string;
  version: string;
  architecture: string;
  developer: string;
  homepage_url: string;
  license: string;
  description: string;
  icon_url: string;
  screenshots: string;
  changelog: string;
  featured: boolean;
  file: File | null;
};

export const initialUploadForm: UploadFormState = {
  kind: "script",
  name: "",
  summary: "",
  category: "系统",
  platforms: "Linux,Web",
  tags: "脚本,wget",
  note: "",
  software_id: "",
  version: "",
  architecture: "",
  developer: "",
  homepage_url: "",
  license: "",
  description: "",
  icon_url: "",
  screenshots: "",
  changelog: "",
  featured: false,
  file: null,
};

export function resourceToUploadForm(item: PublishedResource): UploadFormState {
  return { ...initialUploadForm, kind: item.kind, name: item.name, summary: item.summary, note: item.note,
    category: item.category as UploadFormState["category"],
    software_id: item.software_id || item.id, version: item.version || "", architecture: item.architecture || "",
    developer: item.developer || "", homepage_url: item.homepage_url || "", license: item.license || "",
    description: item.description || "", icon_url: item.icon_url || "", changelog: item.changelog || "",
    featured: item.featured || false, platforms: item.platforms.join(","), tags: item.tags.join(","),
    screenshots: (item.screenshots || []).join("\n"), file: null };
}
