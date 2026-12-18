import { apiGet, apiRequest } from "../../services/api";
import type { UploadFormState } from "./softwareAdminWorkspaceModel";

import type {
  AdminAccount,
  AdminAccountUpdatePayload,
  AdminLoginResponse,
  AdminProfile,
  PublishedResource,
} from "./types";

export function getPublishedResources() {
  return apiGet<{ items: PublishedResource[] }>("/api/v1/resources");
}

export function getScopedResources(token: string) {
  return apiGet<{ items: PublishedResource[] }>("/api/v1/admin/resources", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function adminLogin(username: string, password: string) {
  return apiRequest<AdminLoginResponse>("/api/v1/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
}

export function getAdminProfile(token: string) {
  return apiGet<AdminProfile>("/api/v1/admin/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function getAdminAccounts(token: string) {
  return apiGet<{ items: AdminAccount[] }>("/api/v1/admin/accounts", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function updateAdminCredentials(
  token: string,
  payload: {
    current_password: string;
    new_username: string;
    new_password: string;
  },
) {
  return apiRequest<AdminProfile>("/api/v1/admin/credentials", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export function createAdminAccount(
  token: string,
  payload: { username: string; password: string; role: "admin" | "user" },
) {
  return apiRequest<{ item: AdminAccount }>("/api/v1/admin/accounts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export function deleteAdminAccount(token: string, username: string) {
  return apiRequest<{ deleted_username: string }>(
    `/api/v1/admin/accounts/${encodeURIComponent(username)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    },
  );
}

export function updateAdminAccount(
  token: string,
  username: string,
  payload: AdminAccountUpdatePayload,
) {
  return apiRequest<{ item: AdminAccount }>(
    `/api/v1/admin/accounts/${encodeURIComponent(username)}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        new_username: payload.newUsername,
        new_password: payload.newPassword,
        new_role: payload.newRole,
      }),
    },
  );
}

export function uploadPublishedResource(
  token: string,
  payload: UploadFormState & { file: File },
) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (key === "file") formData.append(key, payload.file);
    else formData.append(key, String(value ?? "").replace(/\r?\n/g, key === "screenshots" ? "," : "\n"));
  }

  return apiRequest<{ item: PublishedResource }>("/api/v1/admin/resources/upload", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
}

export function deletePublishedResource(token: string, resourceId: string) {
  return apiRequest<{ deleted_id: string }>(`/api/v1/admin/resources/${resourceId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function updatePublishedResource(token: string, id: string, value: UploadFormState) {
  const { file, kind, software_id, ...metadata } = value;
  return apiRequest<{ item: PublishedResource }>(`/api/v1/admin/resources/${id}`, {
    method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...metadata, platforms: value.platforms.split(",").map(item => item.trim()).filter(Boolean),
      tags: value.tags.split(",").map(item => item.trim()).filter(Boolean),
      screenshots: value.screenshots.split(/[\n,]/).map(item => item.trim()).filter(Boolean) }),
  });
}
