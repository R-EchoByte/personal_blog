import { ADMIN_TOKEN_KEY } from "./adminSession";
import type { AdminLoginResponse, AdminProfile } from "./types";

export const DEFAULT_ADMIN_STATUS_MESSAGE =
  "管理台支持登录、改密、上传脚本与工具包。";

export function buildAdminProfile(
  response: Pick<AdminLoginResponse, "username" | "role">,
  options?: { forceManagerAccess?: boolean },
): AdminProfile {
  const canManageAccounts =
    options?.forceManagerAccess ?? response.role !== "user";

  return {
    username: response.username,
    role: response.role,
    authenticated: true,
    can_manage_accounts: canManageAccounts,
    can_view_all_resources: canManageAccounts,
  };
}

export function getStoredAdminToken() {
  return window.localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setStoredAdminToken(token: string) {
  window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
}

export function clearStoredAdminToken() {
  window.localStorage.removeItem(ADMIN_TOKEN_KEY);
}

export function resolveActionError(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export function getRoleForbiddenMessage(role: AdminProfile["role"]) {
  if (role === "user") return "普通用户无权限";
  if (role === "admin") return "普通管理员无权限";
  return "当前账号无权限";
}

export function isUnauthorizedApiError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    error.status === 401
  );
}
