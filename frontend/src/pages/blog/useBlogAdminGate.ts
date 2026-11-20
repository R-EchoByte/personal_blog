import { useEffect, useState } from "react";

import { adminLogin, getAdminProfile } from "../software/softwareAdminApi";
import {
  clearStoredAdminToken,
  getRoleForbiddenMessage,
  getStoredAdminToken,
  isUnauthorizedApiError,
  resolveActionError,
  setStoredAdminToken,
} from "../software/softwareAdminSupport";
import type { AdminProfile } from "../software/types";

export function useBlogAdminGate() {
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  useEffect(() => {
    const token = getStoredAdminToken();
    if (!token) {
      setAuthReady(true);
      return;
    }

    const restoreSession = async () => {
      try {
        const nextProfile = await getAdminProfile(token);
        if (nextProfile.role !== "system") {
          clearAccess(getRoleForbiddenMessage(nextProfile.role));
          return;
        }
        setProfile(nextProfile);
        setAllowed(true);
      } catch (error) {
        if (isUnauthorizedApiError(error)) {
          clearAccess("登录已过期，请重新登录");
          return;
        }
        clearAccess("");
      } finally {
        setAuthReady(true);
      }
    };

    void restoreSession();
  }, []);

  function clearAccess(message = "") {
    clearStoredAdminToken();
    setAllowed(false);
    setProfile(null);
    setErrorMessage(message);
    setLoginPassword("");
  }

  function clearFeedback() {
    setErrorMessage("");
  }

  async function handleLogin(username: string, password: string) {
    setAuthBusy(true);
    clearFeedback();
    try {
      const response = await adminLogin(username, password);
      if (response.role !== "system") {
        clearAccess(getRoleForbiddenMessage(response.role));
        return false;
      }

      setStoredAdminToken(response.access_token);
      const nextProfile = await getAdminProfile(response.access_token);
      setProfile(nextProfile);
      setAllowed(true);
      setLoginUsername(username);
      setLoginPassword("");
      return true;
    } catch (error) {
      setErrorMessage(resolveActionError(error, "登录失败"));
      return false;
    } finally {
      setAuthBusy(false);
      setAuthReady(true);
    }
  }

  return {
    authReady,
    authBusy,
    allowed,
    profile,
    errorMessage,
    loginUsername,
    loginPassword,
    setLoginUsername,
    setLoginPassword,
    clearFeedback,
    handleLogin,
  };
}
