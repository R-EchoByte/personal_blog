import { ApiError, apiGet, apiRequest, resolveApiUrl } from "../../services/api";
import type { NotesResponse } from "./blogData";

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

export function getNotes(token: string): Promise<NotesResponse> {
  return apiGet<NotesResponse>("/api/v1/notes", {
    headers: authHeaders(token),
  });
}

export function syncNotes(token: string): Promise<NotesResponse> {
  return apiRequest<NotesResponse>("/api/v1/notes/sync", {
    method: "POST",
    headers: authHeaders(token),
  });
}

export async function fetchNoteAsset(token: string, repoPath: string): Promise<Blob> {
  const url = `${resolveApiUrl("/api/v1/notes/asset")}?path=${encodeURIComponent(repoPath)}`;
  const response = await fetch(url, { headers: authHeaders(token) });
  if (!response.ok) {
    let message = `资产加载失败 (${response.status})`;
    try {
      const data = (await response.json()) as { detail?: unknown };
      if (typeof data.detail === "string" && data.detail.trim()) {
        message = data.detail;
      }
    } catch {
      // ignore json parse failures
    }
    throw new ApiError(message, response.status);
  }
  return response.blob();
}
