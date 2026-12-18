import { useEffect, useMemo, useState } from "react";
import { resolveApiUrl } from "../../services/api";
import { CURATED_TOOLS } from "./softwareCatalog";
import { getPublishedResources } from "./softwareAdminApi";
import type { PublishedResource, ToolItem } from "./types";
import { SOFTWARE_ICONS } from "./softwareIcons";

export type StoreApp = {
  id: string; name: string; summary: string; category: string; platforms: string[];
  tags: string[]; description: string; developer: string; license: string;
  website: string; icon: string; screenshots: string[]; featured: boolean;
  updatedAt: string; releases: PublishedResource[]; officialDownload: string; serviceUrl: string;
};
const FEATURED = ["claude-code", "openai-codex", "dify", "openclaw"];

function curatedApp(tool: ToolItem): StoreApp {
  return { id: tool.id, name: tool.name, summary: tool.summary, category: tool.category,
    platforms: tool.platforms, tags: tool.tags, description: `${tool.summary}\n\n${tool.note}`,
    developer: "", license: "", website: tool.detailUrl, icon: SOFTWARE_ICONS[tool.id] || "", screenshots: [],
    featured: FEATURED.includes(tool.id), updatedAt: "", releases: [], officialDownload: tool.downloadUrl,
    serviceUrl: tool.serviceUrl || "" };
}

export function buildStoreApps(resources: PublishedResource[]): StoreApp[] {
  const groups = new Map<string, PublishedResource[]>();
  for (const resource of resources) {
    const id = resource.software_id || resource.id;
    const group = groups.get(id) ?? [];
    group.push(resource); groups.set(id, group);
  }
  const hosted = Array.from(groups, ([id, records]): StoreApp => {
    const releases = [...records].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    const latest = [...records].sort((a, b) => Date.parse(b.updated_at || b.created_at) - Date.parse(a.updated_at || a.created_at))[0];
    return { id: `uploaded-${id}`, name: latest.name, summary: latest.summary,
      category: latest.category, platforms: [...new Set(records.flatMap(item => item.platforms))],
      tags: latest.tags, description: latest.description || latest.note || latest.summary,
      developer: latest.developer || latest.owner_username, license: latest.license || "",
      website: latest.homepage_url || "", icon: latest.icon_url || "", screenshots: latest.screenshots || [],
      featured: latest.featured || false, updatedAt: latest.updated_at || latest.created_at,
      releases, officialDownload: "", serviceUrl: "" };
  });
  return [...hosted, ...CURATED_TOOLS.map(curatedApp)];
}

export function useSoftwareStore() {
  const [resources, setResources] = useState<PublishedResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    getPublishedResources().then(data => { if (active) setResources(data.items); })
      .catch(() => { if (active) setError("本站软件暂时加载失败，仍可浏览精选软件。"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);
  const apps = useMemo(() => buildStoreApps(resources), [resources]);
  return { apps, loading, error, retry: () => setReload(value => value + 1) };
}

export function currentPlatform(): string {
  const platform = navigator.platform.toLowerCase();
  if (platform.includes("win")) return "Windows";
  if (platform.includes("mac")) return "macOS";
  if (platform.includes("linux") && !/android/i.test(navigator.userAgent)) return "Linux";
  return "全部";
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function downloadUrl(resource: PublishedResource): string {
  return resolveApiUrl(resource.download_url);
}

export function appDate(value: string): string {
  return new Date(value).toLocaleDateString("zh-CN", { year: "numeric", month: "short", day: "numeric" });
}
