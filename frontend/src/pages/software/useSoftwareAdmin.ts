import { useEffect, useMemo, useState } from "react";

import { ApiError } from "../../services/api";
import {
  adminLogin,
  createAdminAccount,
  deleteAdminAccount,
  deletePublishedResource,
  getAdminAccounts,
  getAdminProfile,
  getScopedResources,
  updateAdminCredentials,
  updateAdminAccount,
  uploadPublishedResource,
  updatePublishedResource,
} from "./softwareAdminApi";
import {
  buildAdminProfile,
  clearStoredAdminToken,
  DEFAULT_ADMIN_STATUS_MESSAGE,
  getStoredAdminToken,
  resolveActionError,
  setStoredAdminToken,
} from "./softwareAdminSupport";
import type {
  AdminAccount,
  AdminAccountUpdatePayload,
  AdminProfile,
  PublishedResource,
} from "./types";
import type { UploadFormState } from "./softwareAdminWorkspaceModel";

type UploadPayload = UploadFormState;

export function useSoftwareAdmin() {
  const [publishedResources, setPublishedResources] = useState<PublishedResource[]>([]);
  const [adminAccounts, setAdminAccounts] = useState<AdminAccount[]>([]);
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [statusMessage, setStatusMessage] = useState(DEFAULT_ADMIN_STATUS_MESSAGE);
  const [errorMessage, setErrorMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);

  useEffect(() => {
    void refreshResources();
  }, []);

  useEffect(() => {
    const token = getStoredAdminToken();
    if (!token) {
      setAuthReady(true);
      return;
    }

    const restoreProfile = async () => {
      try {
        const profile = await getAdminProfile(token);
        setAdminProfile(profile);
        await refreshResources(token);
        if (profile.can_manage_accounts) {
          await refreshAdminAccounts(token);
        } else {
          setAdminAccounts([]);
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          clearSession("登录已过期，请重新登录", "");
          return;
        }
        clearSession("当前未登录管理员账号。", "");
      } finally {
        setAuthReady(true);
      }
    };
    void restoreProfile();
  }, []);

  const stats = useMemo(() => {
    const scripts = publishedResources.filter((item) => item.kind === "script").length;
    return {
      total: publishedResources.length,
      scripts,
      tools: publishedResources.length - scripts,
    };
  }, [publishedResources]);

  function clearSession(status = "当前未登录管理员账号。", error = "") {
    clearStoredAdminToken();
    setAdminProfile(null);
    setAdminAccounts([]);
    setPublishedResources([]);
    setStatusMessage(status);
    setErrorMessage(error);
  }

  function clearFeedback() {
    setErrorMessage("");
  }

  async function refreshResources(tokenArg?: string) {
    const token = tokenArg ?? getStoredAdminToken();
    if (!token) {
      setPublishedResources([]);
      return false;
    }
    try {
      const response = await getScopedResources(token);
      setPublishedResources(response.items);
      clearFeedback();
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearSession("登录已过期，请重新登录", "");
        return false;
      }
      setErrorMessage(
        resolveActionError(error, "资源列表加载失败，请稍后刷新重试。"),
      );
      return false;
    }
  }

  async function refreshAdminAccounts(tokenArg?: string, profileArg?: AdminProfile | null) {
    const token = tokenArg ?? getStoredAdminToken();
    const profile = profileArg ?? adminProfile;
    if (!token) {
      setAdminAccounts([]);
      return false;
    }
    if (profile && !profile.can_manage_accounts) {
      setAdminAccounts([]);
      return true;
    }
    try {
      const response = await getAdminAccounts(token);
      setAdminAccounts(response.items);
      clearFeedback();
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        clearSession("登录已过期，请重新登录", "");
        return false;
      }
      if (error instanceof ApiError && error.status === 403) {
        setAdminAccounts([]);
        setErrorMessage("当前账号无权查看账号列表");
        return false;
      }
      setErrorMessage(
        resolveActionError(error, "管理员账号列表加载失败，请稍后刷新重试。"),
      );
      return false;
    }
  }

  async function applyAuthenticatedProfile(
    token: string,
    profile: AdminProfile,
    options?: {
      statusMessage?: string;
      alwaysRefreshAccounts?: boolean;
    },
  ) {
    setStoredAdminToken(token);
    setAdminProfile(profile);
    await refreshResources(token);
    if (options?.alwaysRefreshAccounts || profile.can_manage_accounts) {
      await refreshAdminAccounts(token, profile);
    } else {
      setAdminAccounts([]);
    }
    if (options?.statusMessage) {
      setStatusMessage(options.statusMessage);
    }
  }

  async function handleLogin(username: string, password: string) {
    setAuthBusy(true);
    clearFeedback();
    try {
      const response = await adminLogin(username, password);
      const profile = buildAdminProfile(response);
      await applyAuthenticatedProfile(response.access_token, profile, {
        statusMessage:
        response.role === "user"
          ? "普通用户已登录，现在只能管理自己上传的资源。"
          : "管理员已登录，可以开始管理账号与全部资源。",
      });
      return true;
    } catch (error) {
      setErrorMessage(resolveActionError(error, "登录失败"));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleAccountCenterLogin(username: string, password: string) {
    setAuthBusy(true);
    clearFeedback();
    try {
      const response = await adminLogin(username, password);
      if (response.role === "user") {
        rejectAccountCenterAccess();
        return false;
      }

      const profile = buildAdminProfile(response, { forceManagerAccess: true });
      await applyAuthenticatedProfile(response.access_token, profile, {
        statusMessage: "管理员已登录，可以开始创建和管理账号。",
        alwaysRefreshAccounts: true,
      });
      return true;
    } catch (error) {
      setErrorMessage(resolveActionError(error, "登录失败"));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }

  function handleLogout() {
    clearStoredAdminToken();
    setAdminProfile(null);
    setAdminAccounts([]);
    setPublishedResources([]);
    setStatusMessage("已退出管理员登录。");
    setErrorMessage("");
  }

  function rejectAccountCenterAccess() {
    clearStoredAdminToken();
    setAdminProfile(null);
    setAdminAccounts([]);
    setPublishedResources([]);
    setStatusMessage("账号中心仅管理员可进入。");
    setErrorMessage("当前权限不足,请联系管理员");
  }

  async function handleCredentialUpdate(
    currentPassword: string,
    newUsername: string,
    newPassword: string,
  ) {
    const token = getStoredAdminToken();
    if (!token) return false;
    setActionBusy(true);
    clearFeedback();
    try {
      const profile = await updateAdminCredentials(token, {
        current_password: currentPassword,
        new_username: newUsername,
        new_password: newPassword,
      });
      const loginResponse = await adminLogin(newUsername, newPassword);
      await applyAuthenticatedProfile(loginResponse.access_token, profile, {
        statusMessage: "管理员账号与密码已更新。",
      });
      return true;
    } catch (error) {
      setErrorMessage(resolveActionError(error, "更新失败"));
      return false;
    } finally {
      setActionBusy(false);
    }
  }

  async function handleUpload(payload: UploadPayload) {
    const token = getStoredAdminToken();
    if (!token || !payload.file) return false;
    setUploadBusy(true);
    clearFeedback();
    try {
      await uploadPublishedResource(token, { ...payload, file: payload.file });
      await refreshResources(token);
      setStatusMessage(
        payload.kind === "script"
          ? "脚本已发布，可直接通过 wget 或浏览器访问。"
          : "工具包已发布，可从下载区直接拉取。",
      );
      return true;
    } catch (error) {
      setErrorMessage(resolveActionError(error, "上传失败"));
      return false;
    } finally {
      setUploadBusy(false);
    }
  }

  async function handleUpdateResource(id: string, value: UploadPayload) {
    const token = getStoredAdminToken();
    if (!token) return false;
    setActionBusy(true); clearFeedback();
    try {
      await updatePublishedResource(token, id, value);
      await refreshResources(token);
      setStatusMessage("软件与版本资料已保存。");
      return true;
    } catch (error) {
      setErrorMessage(resolveActionError(error, "保存资料失败"));
      return false;
    } finally { setActionBusy(false); }
  }

  async function handleDelete(resourceId: string) {
    const token = getStoredAdminToken();
    if (!token) return false;
    setActionBusy(true);
    clearFeedback();
    try {
      await deletePublishedResource(token, resourceId);
      await refreshResources(token);
      setStatusMessage("资源已删除。");
      return true;
    } catch (error) {
      setErrorMessage(resolveActionError(error, "删除失败"));
      return false;
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCreateAdminAccount(
    username: string,
    password: string,
    role: "admin" | "user",
  ) {
    const token = getStoredAdminToken();
    if (!token) return false;
    setActionBusy(true);
    clearFeedback();
    try {
      await createAdminAccount(token, { username, password, role });
      await refreshAdminAccounts(token);
      setStatusMessage(role === "admin" ? "管理员账号已添加。" : "普通用户账号已添加。");
      return true;
    } catch (error) {
      setErrorMessage(resolveActionError(error, "新增账号失败"));
      return false;
    } finally {
      setActionBusy(false);
    }
  }

  async function handleUpdateAccount(
    username: string,
    payload: AdminAccountUpdatePayload,
  ) {
    const token = getStoredAdminToken();
    if (!token) return false;
    setActionBusy(true);
    clearFeedback();
    try {
      await updateAdminAccount(token, username, {
        newUsername: payload.newUsername,
        newPassword: payload.newPassword,
        newRole: payload.newRole,
      });
      await refreshAdminAccounts(token);
      setStatusMessage("账号权限或密码已更新。");
      return true;
    } catch (error) {
      setErrorMessage(resolveActionError(error, "账号更新失败"));
      return false;
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDeleteAdminAccount(username: string) {
    const token = getStoredAdminToken();
    if (!token) return false;
    setActionBusy(true);
    setErrorMessage("");
    try {
      await deleteAdminAccount(token, username);
      await refreshAdminAccounts(token);
      setStatusMessage("管理员账号已删除。");
      return true;
    } catch (error) {
      setErrorMessage(resolveActionError(error, "删除账号失败"));
      return false;
    } finally {
      setActionBusy(false);
    }
  }

  return {
    adminAccounts,
    adminProfile,
    authReady,
    authBusy,
    actionBusy,
    uploadBusy,
    publishedResources,
    statusMessage,
    errorMessage,
    stats,
    clearFeedback,
    refreshResources,
    handleLogin,
    handleAccountCenterLogin,
    handleLogout,
    rejectAccountCenterAccess,
    handleCredentialUpdate,
    handleCreateAdminAccount,
    handleUpdateAccount,
    handleDeleteAdminAccount,
    handleUpload,
    handleUpdateResource,
    handleDelete,
  };
}
