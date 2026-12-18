import { useCallback, useEffect, useState } from "react";

import { getStoredAdminToken } from "../software/softwareAdminSupport";
import type { BlogNote } from "./blogData";
import { getNotes, syncNotes } from "./blogNotesApi";

export type BlogNotesStatus = "loading" | "ready" | "error";

type BlogNotesState = {
  notes: BlogNote[];
  syncedAt: string | null;
  commit: string | null;
  status: BlogNotesStatus;
  error: string;
};

const INITIAL_STATE: BlogNotesState = {
  notes: [],
  syncedAt: null,
  commit: null,
  status: "loading",
  error: "",
};

export function useBlogNotes() {
  const [state, setState] = useState<BlogNotesState>(INITIAL_STATE);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState("");

  const load = useCallback(async () => {
    const token = getStoredAdminToken();
    if (!token) {
      setState((previous) => ({
        ...previous,
        status: "error",
        error: "未登录，无法读取笔记。",
      }));
      return;
    }

    setState((previous) => ({ ...previous, status: "loading", error: "" }));
    try {
      const data = await getNotes(token);
      setState({
        notes: data.notes,
        syncedAt: data.syncedAt,
        commit: data.commit,
        status: "ready",
        error: "",
      });
    } catch (error) {
      setState((previous) => ({
        ...previous,
        status: "error",
        error: error instanceof Error ? error.message : "加载笔记失败。",
      }));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sync = useCallback(async () => {
    const token = getStoredAdminToken();
    if (!token) {
      setSyncError("未登录，无法同步笔记。");
      return;
    }

    setSyncBusy(true);
    setSyncError("");
    try {
      const data = await syncNotes(token);
      setState({
        notes: data.notes,
        syncedAt: data.syncedAt,
        commit: data.commit,
        status: "ready",
        error: "",
      });
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "同步失败。");
    } finally {
      setSyncBusy(false);
    }
  }, []);

  return {
    ...state,
    syncBusy,
    syncError,
    load,
    sync,
  };
}
