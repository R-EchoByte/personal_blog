import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Artplayer from "artplayer";
import Hls from "hls.js";

import { apiGet } from "../services/api";
import { getPlaybackSample, measurePlaybackSupply } from "../services/playbackSupply";
import "./MoviePlayerPage.css";

type MovieEpisode = { id: string; label: string; url: string };
type PlaySource = { id: string; name: string; episodes: MovieEpisode[] };
type MovieDetail = {
  source_site: string;
  source_name: string;
  movie_id: string;
  name: string;
  cover: string;
  type_id: string;
  type_name: string;
  updated_at: string;
  remark: string;
  hits: number | null;
  play_sources: PlaySource[];
};
type ArtPlayerWithHls = Artplayer & { hls?: Hls };
type PlaybackMode = "direct" | "relay";
type AlternativeSource = Pick<MovieDetail, "source_site" | "source_name" | "movie_id" | "name" | "type_name" | "remark"> & { detail_available: boolean };
type AlternativeCatalog = { items: AlternativeSource[]; partial: boolean };

function normalizeMovieName(name: string): string {
  return name.replace(/[\s\u200b-\u200d\uFEFF\p{P}\p{S}]/gu, "").toLowerCase();
}

const SOURCE_SEARCH_LABELS = { idle: "查找同名片源", loading: "正在查找…", done: "重新查找", error: "重新查找" };

async function getAlternativeSources(movie: MovieDetail, signal: AbortSignal): Promise<AlternativeCatalog> {
  const name = normalizeMovieName(movie.name);
  const keyword = /[\u3400-\u9fff]/u.test(name) ? name.slice(-4) : movie.name.trim();
  const params = new URLSearchParams({ source_site: "all", query: keyword });
  const data = await apiGet<AlternativeCatalog>(`/api/v1/movies/catalog?${params}`, { signal });
  const seen = new Set<string>([`${movie.source_site}:${movie.movie_id}`]);
  return { ...data, items: data.items.filter((item) => {
    const key = `${item.source_site}:${item.movie_id}`;
    if (!item.detail_available || normalizeMovieName(item.name) !== name || seen.has(key)) return false;
    seen.add(key);
    return true;
  }) };
}

function episodeIdentity(label: string): string {
  const compact = label.replace(/\s/g, "");
  const numbered = /^(?:第)?0*(\d+)(?:集|话)?$/.exec(compact);
  return numbered ? `第${Number(numbered[1])}集` : compact;
}

function buildPlaybackUrl(url: string, mode: PlaybackMode): string {
  const params = new URLSearchParams({ u: url });
  if (mode === "relay") params.set("via", "1");
  return `/api/v1/movies/proxy?${params}`;
}

function progressKey(sourceSite: string, movieId: string, routeId: string, episodeId: string): string {
  return `movie-play:${sourceSite}:${movieId}:${routeId}:${episodeId}`;
}

function playHls(video: HTMLVideoElement, url: string, art: Artplayer, onFatal: () => void, startTime: number): void {
  if (!Hls.isSupported()) {
    if (video.canPlayType("application/vnd.apple.mpegurl")) video.src = url;
    else onFatal();
    return;
  }

  const owner = art as ArtPlayerWithHls;
  owner.hls?.destroy();
  const hls = new Hls({
    startPosition: startTime,
    maxBufferLength: 60,
    maxMaxBufferLength: 120,
    maxBufferSize: 32 * 1024 * 1024,
    backBufferLength: 15,
    fragLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: 8000,
        maxLoadTimeMs: 30000,
        timeoutRetry: { maxNumRetry: 2, retryDelayMs: 500, maxRetryDelayMs: 2000 },
        errorRetry: { maxNumRetry: 2, retryDelayMs: 500, maxRetryDelayMs: 2000 },
      },
    },
    manifestLoadPolicy: {
      default: {
        maxTimeToFirstByteMs: 8000,
        maxLoadTimeMs: 8000,
        timeoutRetry: { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 1000 },
        errorRetry: { maxNumRetry: 1, retryDelayMs: 500, maxRetryDelayMs: 1000 },
      },
    },
  });
  let recoveredMediaError = false;
  hls.once(Hls.Events.LEVEL_LOADED, (_event, data) => {
    if (!data.details.live && startTime >= data.details.totalduration * 0.98) {
      hls.startLoad(0);
    }
  });
  hls.on(Hls.Events.ERROR, (_event, data) => {
    if (!data.fatal) return;
    if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMediaError) {
      recoveredMediaError = true;
      hls.recoverMediaError();
      return;
    }
    hls.stopLoad();
    onFatal();
  });
  owner.hls = hls;
  art.on("destroy", () => hls.destroy());
  hls.loadSource(url);
  hls.attachMedia(video);
}

export default function MoviePlayerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const sourceSite = searchParams.get("source_site") ?? "";
  const movieId = searchParams.get("movie_id") ?? "";
  const requestedEpisode = searchParams.get("episode_label") ?? "";
  const requestedResume = searchParams.get("resume_at");
  const requestedRoute = searchParams.get("route_id");
  const manualSource = searchParams.get("manual") === "1";
  const artRef = useRef<HTMLDivElement | null>(null);
  const lastSaveRef = useRef(0);
  const resumeRef = useRef<{ key: string; time: number } | null>(null);
  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [activeSourceIdx, setActiveSourceIdx] = useState(0);
  const [activeEpisodeIdx, setActiveEpisodeIdx] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>("direct");
  const [playbackError, setPlaybackError] = useState("");
  const [playbackAttempt, setPlaybackAttempt] = useState(0);
  const sourceSearchRef = useRef<AbortController | null>(null);
  const [alternativeSources, setAlternativeSources] = useState<AlternativeSource[]>([]);
  const [sourceSearchState, setSourceSearchState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [sourceSearchError, setSourceSearchError] = useState("");
  const [sourceSearchPartial, setSourceSearchPartial] = useState(false);
  const [episodeNotice, setEpisodeNotice] = useState("");
  const playerRef = useRef<ArtPlayerWithHls | null>(null);
  const speedControllerRef = useRef<AbortController | null>(null);
  const autoSelectionRef = useRef("");
  const [isSelecting, setIsSelecting] = useState(false);
  const [speedMessage, setSpeedMessage] = useState("");
  const [speedResults, setSpeedResults] = useState<{ key: string; name: string; ratio: number | null; mismatch: boolean }[]>([]);

  const activeSource = useMemo(() => detail?.play_sources[activeSourceIdx] ?? null, [activeSourceIdx, detail]);
  const activeEpisode = useMemo(() => activeSource?.episodes[activeEpisodeIdx] ?? null, [activeEpisodeIdx, activeSource]);
  const canChooseRoute = (detail?.play_sources.length ?? 0) > 1;
  const canChooseEpisode = (activeSource?.episodes.length ?? 0) > 1;
  const hasControls = canChooseRoute || canChooseEpisode;

  useEffect(() => {
    sourceSearchRef.current?.abort();
    speedControllerRef.current?.abort();
    setAlternativeSources([]);
    setSourceSearchState("idle");
    setSourceSearchError("");
    setSourceSearchPartial(false);
    setEpisodeNotice("");
    if (!sourceSite || !movieId) {
      setError("缺少影视来源或影片标识");
      setIsLoading(false);
      return;
    }
    const controller = new AbortController();
    setIsLoading(true);
    setError("");
    setDetail(null);
    setPlaybackMode("direct");
    setPlaybackError("");
    apiGet<MovieDetail>(
      `/api/v1/movies/detail?source_site=${encodeURIComponent(sourceSite)}&movie_id=${encodeURIComponent(movieId)}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        setDetail(data);
        const routeIndex = Math.max(0, data.play_sources.findIndex((route) => route.id === requestedRoute));
        setActiveSourceIdx(routeIndex);
        const route = data.play_sources[routeIndex];
        const episodes = route?.episodes ?? [];
        const matching = requestedEpisode ? episodes.findIndex((episode) => episodeIdentity(episode.label) === episodeIdentity(requestedEpisode)) : -1;
        setActiveEpisodeIdx(Math.max(0, matching));
        if (requestedEpisode && matching < 0 && episodes.length > 1) {
          setEpisodeNotice(`未找到“${requestedEpisode}”，已选择首集，请确认选集。`);
        }
        const episodeIndex = Math.max(0, matching);
        const transferredTime = Number(requestedResume);
        if (requestedResume !== null && Number.isFinite(transferredTime) && transferredTime >= 0 && route && episodes[episodeIndex]) {
          resumeRef.current = { key: progressKey(data.source_site, data.movie_id, route.id, episodes[episodeIndex].id), time: transferredTime };
          setEpisodeNotice("已按切换前的时间定位；不同版本可能有偏差，请确认画面。");
        }
        const selectionKey = normalizeMovieName(data.name);
        if (!manualSource && autoSelectionRef.current !== selectionKey && episodes[episodeIndex]) {
          autoSelectionRef.current = selectionKey;
          void selectFastestSource(data, routeIndex, episodeIndex);
        } else setIsSelecting(false);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "影视详情加载失败");
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => {
      controller.abort();
      sourceSearchRef.current?.abort();
      speedControllerRef.current?.abort();
    };
  }, [movieId, sourceSite, requestedEpisode, requestedResume, requestedRoute, manualSource]);

  const findAlternativeSources = async () => {
    if (!detail) return;
    sourceSearchRef.current?.abort();
    const controller = new AbortController();
    sourceSearchRef.current = controller;
    setSourceSearchState("loading");
    setSourceSearchError("");
    try {
      const data = await getAlternativeSources(detail, controller.signal);
      if (controller.signal.aborted) return;
      setAlternativeSources(data.items);
      setSourceSearchPartial(data.partial);
      setSourceSearchState("done");
    } catch (reason: unknown) {
      if (controller.signal.aborted) return;
      setSourceSearchError(reason instanceof Error ? reason.message : "片源查询失败");
      setSourceSearchState("error");
    }
  };

  const selectFastestSource = async (movie: MovieDetail, routeIndex: number, episodeIndex: number) => {
    speedControllerRef.current?.abort();
    autoSelectionRef.current = normalizeMovieName(movie.name);
    const controller = new AbortController();
    speedControllerRef.current = controller;
    const deadline = window.setTimeout(() => controller.abort(new DOMException("测速超时", "TimeoutError")), 45000);
    const route = movie.play_sources[routeIndex];
    const episode = route.episodes[episodeIndex];
    const originalDuration = playerRef.current?.duration ?? 0;
    let position = playerRef.current?.currentTime ?? 0;
    if (!position) {
      try { position = Number(localStorage.getItem(progressKey(movie.source_site, movie.movie_id, route.id, episode.id))) || 0; } catch { /* Storage is optional. */ }
    }
    if (requestedResume !== null && Number.isFinite(Number(requestedResume)) && !playerRef.current) position = Number(requestedResume);
    position = Math.max(0, Number.isFinite(position) ? position : 0);
    setIsSelecting(true);
    setSpeedResults([]);
    setSpeedMessage("正在获取同名片源，测速期间暂停播放；最多 45 秒，可随时跳过。");
    let switching = false;
    try {
      const catalog = await getAlternativeSources(movie, controller.signal);
      if (controller.signal.aborted) return;
      setAlternativeSources(catalog.items);
      setSourceSearchPartial(catalog.partial);
      setSourceSearchState("done");
      const details = await Promise.allSettled(catalog.items.map((source) => apiGet<MovieDetail>(
        `/api/v1/movies/detail?${new URLSearchParams({ source_site: source.source_site, movie_id: source.movie_id })}`,
        { signal: controller.signal },
      )));
      const candidates = [{ movie, routeIndex, episodeIndex }];
      for (const item of details) {
        if (item.status !== "fulfilled" || normalizeMovieName(item.value.name) !== normalizeMovieName(movie.name)) continue;
        for (let index = 0; index < item.value.play_sources.length; index += 1) {
          const episodes = item.value.play_sources[index].episodes;
          let match = episodes.findIndex((candidate) => episodeIdentity(candidate.label) === episodeIdentity(episode.label));
          if (match < 0 && route.episodes.length === 1 && episodes.length === 1) match = 0;
          if (match >= 0) { candidates.push({ movie: item.value, routeIndex: index, episodeIndex: match }); break; }
        }
      }
      setSpeedMessage("正在读取片源时长与分片地址，随后逐条测速…可随时跳过。");
      const samples = await Promise.all(candidates.map((candidate) => {
        const testedEpisode = candidate.movie.play_sources[candidate.routeIndex].episodes[candidate.episodeIndex];
        return getPlaybackSample(testedEpisode.url, position || 30, controller.signal);
      }));
      const referenceDuration = samples[0]?.duration || originalDuration;
      let best: { candidate: typeof candidates[number]; ratio: number } | undefined;
      const results: typeof speedResults = [];
      for (let index = 0; index < candidates.length; index += 1) {
        if (controller.signal.aborted) break;
        const candidate = candidates[index];
        setSpeedMessage(`正在测速 ${index + 1}/${candidates.length}：${candidate.movie.source_name}；可跳过测速立即播放。`);
        const sample = samples[index];
        const mismatch = index > 0 && !!sample && !!referenceDuration && Math.abs(sample.duration - referenceDuration) > Math.max(30, referenceDuration * 0.02);
        const canCompare = index === 0 || referenceDuration > 0;
        const ratio = sample && !mismatch && canCompare ? await measurePlaybackSupply(sample, controller.signal) : null;
        if (controller.signal.aborted) break;
        results.push({ key: `${candidate.movie.source_site}:${candidate.movie.movie_id}`, name: candidate.movie.source_name, ratio, mismatch });
        setSpeedResults([...results]);
        if (ratio !== null && (!best || ratio > best.ratio)) best = { candidate, ratio };
      }
      if (controller.signal.aborted && controller.signal.reason?.name !== "TimeoutError") return;
      if (!best) { setSpeedMessage("未获得有效短测结果，继续当前片源；可重新测速或手动切换。"); return; }
      const selected = best.candidate;
      const warning = best.ratio < 1 ? "；估算供给仍低于播放需求，可能继续卡顿。" : "；结果随网络变化，可重新测速。";
      setSpeedMessage(`本次短测选择：${selected.movie.source_name}，估算供给 ${best.ratio.toFixed(2)} 倍${warning}`);
      setPlaybackMode("direct");
      if (selected.movie.source_site !== movie.source_site || selected.movie.movie_id !== movie.movie_id) {
        const selectedRoute = selected.movie.play_sources[selected.routeIndex];
        const selectedEpisode = selectedRoute.episodes[selected.episodeIndex];
        const key = progressKey(selected.movie.source_site, selected.movie.movie_id, selectedRoute.id, selectedEpisode.id);
        resumeRef.current = { key, time: position };
        try { localStorage.setItem(key, String(Math.floor(position))); } catch { /* The in-memory resume still works. */ }
        setSpeedMessage((message) => `${message} 已保留原时间点，请确认版本画面。`);
        const params = new URLSearchParams({ source_site: selected.movie.source_site, movie_id: selected.movie.movie_id,
          episode_label: selectedEpisode.label, route_id: selectedRoute.id });
        switching = true;
        setSearchParams(params, { replace: true });
      }
    } catch {
      if (!controller.signal.aborted) setSpeedMessage("测速暂不可用，继续当前片源；可重新测速或手动切换。");
      else if (controller.signal.reason?.name === "TimeoutError") setSpeedMessage("测速达到时限，继续当前片源；可重新测速。");
    } finally {
      window.clearTimeout(deadline);
      if (speedControllerRef.current === controller) {
        speedControllerRef.current = null;
        if (!switching) {
          setIsSelecting(false);
          if (controller.signal.aborted && controller.signal.reason?.name !== "TimeoutError") setSpeedMessage("已跳过测速，播放当前片源。");
        }
      }
    }
  };

  useEffect(() => {
    if (isSelecting || !artRef.current || !detail || !activeSource || !activeEpisode) return;
    const key = progressKey(detail.source_site, detail.movie_id, activeSource.id, activeEpisode.id);
    let savedTime = 0;
    try {
      savedTime = Number(localStorage.getItem(key) ?? "0");
    } catch {
      // 浏览器禁用存储时，播放本身仍然可用。
    }
    if (resumeRef.current?.key === key) savedTime = resumeRef.current.time;
    if (!Number.isFinite(savedTime) || savedTime < 5) savedTime = 0;
    let disposed = false;
    let failed = false;
    setPlaybackError("");
    const onFatal = () => {
      if (disposed || failed) return;
      failed = true;
      if (playbackMode === "direct") setPlaybackMode("relay");
      else setPlaybackError("这条线路暂时无法播放，请重试或选择其他线路。");
    };
    const art = new Artplayer({
      container: artRef.current,
      url: buildPlaybackUrl(activeEpisode.url, playbackMode),
      type: "m3u8",
      customType: {
        m3u8(_video: HTMLVideoElement, _url: string, instance: Artplayer) {
          playHls(instance.video, buildPlaybackUrl(activeEpisode.url, playbackMode), instance, onFatal, savedTime);
        },
      },
      autoplay: true,
      setting: true,
      hotkey: true,
      pip: true,
      fullscreen: true,
      fullscreenWeb: true,
      miniProgressBar: true,
      autoSize: false,
      autoMini: false,
      playbackRate: true,
      aspectRatio: true,
      flip: true,
      airplay: true,
    });
    playerRef.current = art as ArtPlayerWithHls;
    art.on("ready", () => {
      const duration = art.duration || 0;
      if (savedTime > 5 && duration > 0 && savedTime < duration * 0.98 && Math.abs(art.currentTime - savedTime) > 1) {
        art.seek = savedTime;
        art.notice.show = "已恢复到上次进度";
      }
    });
    art.on("video:error", onFatal);
    art.on("video:timeupdate", () => {
      const now = Date.now();
      if (now - lastSaveRef.current < 5000) return;
      lastSaveRef.current = now;
      try {
        localStorage.setItem(key, String(Math.floor(art.currentTime)));
      } catch {
        // 本地进度不可用不应打断播放。
      }
    });
    art.on("video:ended", () => {
      if (activeEpisodeIdx + 1 < activeSource.episodes.length) {
        setPlaybackMode("direct");
        setActiveEpisodeIdx((index) => index + 1);
      }
    });
    return () => {
      disposed = true;
      if (playerRef.current === art) playerRef.current = null;
      resumeRef.current = { key, time: art.currentTime || savedTime };
      art.destroy(false);
    };
  }, [activeEpisode, activeEpisodeIdx, activeSource, detail, playbackMode, playbackAttempt, isSelecting]);

  const selectEpisode = (index: number) => {
    speedControllerRef.current?.abort();
    setEpisodeNotice("");
    setPlaybackMode("direct");
    setPlaybackError("");
    setActiveEpisodeIdx(index);
  };
  const selectSource = (index: number) => {
    speedControllerRef.current?.abort();
    const episodes = detail?.play_sources[index]?.episodes ?? [];
    const matchingEpisode = episodes.findIndex((episode) => episode.label === activeEpisode?.label);
    setPlaybackMode("direct");
    setPlaybackError("");
    setActiveSourceIdx(index);
    setActiveEpisodeIdx(Math.max(0, matchingEpisode));
  };

  let sourceSearchMessage = "播放卡顿时，可查找并切换其他来源。";
  if (sourceSearchState === "loading") sourceSearchMessage = "正在查询其他来源，当前播放不受影响。";
  else if (sourceSearchState === "error") sourceSearchMessage = sourceSearchError;
  else if (sourceSearchState === "done") {
    sourceSearchMessage = alternativeSources.length ? `找到 ${alternativeSources.length} 个同名片源。` : "暂未找到其他同名片源。";
    if (sourceSearchPartial) sourceSearchMessage += "部分来源暂不可用，可重新查找。";
  }

  return (
    <section className="movieplayer-page">
      <main className="movieplayer-main">
        <header className="movieplayer-topbar">
          <Link className="movieplayer-back" to="/movies">← 返回影视网</Link>
          <div className="movieplayer-title-wrap">
            <p className="movieplayer-eyebrow">RESOHUB CINEMA · 在线放映</p>
            <h1 className="movieplayer-title">{detail?.name ?? "影片播放"}</h1>
            {detail ? (
              <p className="movieplayer-meta">{detail.type_name} · {detail.remark || "更新信息待同步"} · {detail.source_name}</p>
            ) : null}
          </div>
        </header>
        {isLoading ? <p className="movieplayer-status" role="status">正在获取影片与播放线路…</p> : null}
        {error ? <p className="movieplayer-status movieplayer-status-error" role="alert">{error}</p> : null}

        {!isLoading && !error && detail && activeSource && activeEpisode ? (
          <>
            <section className={hasControls ? "movieplayer-layout" : "movieplayer-layout is-compact"}>
              <section className="movieplayer-player-wrap" aria-label="视频播放器">
                <div ref={artRef} className="movieplayer-art" />
                {isSelecting ? <p className="movieplayer-status" role="status">正在自动测速选源…可在下方跳过测速。</p> : null}
              </section>
              {hasControls ? (
                <aside className="movieplayer-controls" aria-label="播放控制">
                  {canChooseRoute ? (
                    <nav className="movieplayer-control-group" aria-label="播放线路">
                      <div className="movieplayer-group-heading"><span>播放线路</span><small>{detail.play_sources.length} 条线路</small></div>
                      <div className="movieplayer-route-list">
                        {detail.play_sources.map((source, index) => (
                          <button key={source.id} type="button" className={index === activeSourceIdx ? "movieplayer-chip is-active" : "movieplayer-chip"}
                            aria-pressed={index === activeSourceIdx} aria-label={`切换到${source.name}`} onClick={() => selectSource(index)}>
                            {source.name}
                          </button>
                        ))}
                      </div>
                    </nav>
                  ) : null}
                  {canChooseEpisode ? (
                    <nav className="movieplayer-control-group" aria-label="选集">
                      <div className="movieplayer-group-heading"><span>选集</span><small>共 {activeSource.episodes.length} 集</small></div>
                      <div className="movieplayer-episode-grid">
                        {activeSource.episodes.map((episode, index) => (
                          <button key={episode.id} type="button" className={index === activeEpisodeIdx ? "movieplayer-chip is-active" : "movieplayer-chip"}
                            aria-pressed={index === activeEpisodeIdx} aria-label={`播放 ${episode.label}`} onClick={() => selectEpisode(index)}>
                            {episode.label}
                          </button>
                        ))}
                      </div>
                    </nav>
                  ) : null}
                  <p className="movieplayer-relay-note">支持自动连播与进度记忆</p>
                </aside>
              ) : null}
            </section>
            <section className="movieplayer-playback-bar" aria-label="播放设置">
              <div className="movieplayer-now-playing"><span className="movieplayer-live-dot" /><span>{activeSource.name} · {activeEpisode.label}</span></div>
              <div className="movieplayer-playback-actions">
                <label>播放方式
                  <select value={playbackMode} onChange={(event) => setPlaybackMode(event.target.value as PlaybackMode)}>
                    <option value="direct">高速直连</option><option value="relay">兼容中转</option>
                  </select>
                </label>
                {canChooseEpisode ? (
                  <>
                    <button type="button" disabled={activeEpisodeIdx === 0} onClick={() => selectEpisode(activeEpisodeIdx - 1)}>上一集</button>
                    <button type="button" disabled={activeEpisodeIdx + 1 >= activeSource.episodes.length} onClick={() => selectEpisode(activeEpisodeIdx + 1)}>下一集</button>
                  </>
                ) : null}
              </div>
            </section>
            {playbackError ? (
              <div className="movieplayer-playback-error" role="alert">
                <span>{playbackError}</span><button type="button" onClick={() => setPlaybackAttempt((attempt) => attempt + 1)}>重新播放</button>
              </div>
            ) : (
              <p className="movieplayer-playback-hint" role="status">
                {playbackMode === "direct" ? "优先直连片源，加载失败时自动切换兼容中转。" : "正在使用兼容中转；若持续卡顿，可切换其他线路。"}
              </p>
            )}
          </>
        ) : null}
        {!isLoading && !error && detail ? (
          <details className="movieplayer-source-panel">
            <summary>片源设置</summary>
            <div className="movieplayer-source-heading">
              <h2>切换片源</h2>
              <div className="movieplayer-source-actions">
                {isSelecting ? (
                  <button type="button" className="movieplayer-chip" onClick={() => speedControllerRef.current?.abort()}>跳过测速，播放当前片源</button>
                ) : (
                  <button type="button" className="movieplayer-chip" disabled={!activeEpisode} onClick={() => void selectFastestSource(detail, activeSourceIdx, activeEpisodeIdx)}>自动测速选源</button>
                )}
                <button type="button" className="movieplayer-chip" disabled={isSelecting || sourceSearchState === "loading"} onClick={() => void findAlternativeSources()}>
                  {SOURCE_SEARCH_LABELS[sourceSearchState]}
                </button>
              </div>
            </div>
            <div className="movieplayer-source-list" aria-label="同名影片来源">
              <span className="movieplayer-chip is-active" aria-current="true">{detail.source_name} · 当前片源</span>
              {alternativeSources.map((source) => {
                const params = new URLSearchParams({ source_site: source.source_site, movie_id: source.movie_id });
                if (activeEpisode) params.set("episode_label", activeEpisode.label);
                params.set("manual", "1");
                return (
                  <Link key={`${source.source_site}:${source.movie_id}`} className="movieplayer-chip" to={`/movies/play?${params}`}>
                    <strong>{source.source_name}</strong><span>{source.type_name} · {source.remark || source.name}</span>
                  </Link>
                );
              })}
            </div>
            <p className="movieplayer-playback-hint" role="status">
              {sourceSearchMessage}
            </p>
            {speedMessage ? <p className="movieplayer-playback-hint" role="status">{speedMessage}</p> : null}
            {speedResults.length ? (
              <ul className="movieplayer-speed-results" aria-label="片源测速结果">
                {speedResults.map((result) => {
                  let label = "短测未完成";
                  if (result.mismatch) label = "时长未匹配，不自动切换";
                  else if (result.ratio !== null) label = `估算供给 ${result.ratio.toFixed(2)} 倍`;
                  return <li key={result.key} data-supply-ratio={result.mismatch ? undefined : result.ratio ?? undefined}>
                    <strong>{result.name}</strong><span>{label}</span>
                  </li>;
                })}
              </ul>
            ) : null}
            <p className="movieplayer-playback-hint">均为第三方片源，版本和时长可能不同。切换时优先匹配同名集数；各片源分别记忆播放进度，请确认版本与播放位置。</p>
            {episodeNotice ? <p className="movieplayer-playback-hint" role="status">{episodeNotice}</p> : null}
          </details>
        ) : null}
        {!isLoading && !error && detail && !activeEpisode ? (
          <p className="movieplayer-status">该影片暂无可播放剧集，请返回片库选择其他来源。</p>
        ) : null}
      </main>
    </section>
  );
}
