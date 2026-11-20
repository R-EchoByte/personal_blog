import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Artplayer from "artplayer";
import Hls from "hls.js";

import { apiGet } from "../services/api";
import "./MoviePlayerPage.css";

type MovieEpisode = {
  id: string;
  label: string;
  url: string;
};

type PlaySource = {
  id: string;
  name: string;
  episodes: MovieEpisode[];
};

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

function buildProxyUrl(url: string): string {
  return `/api/v1/movies/proxy?u=${encodeURIComponent(url)}&via=1`;
}

function progressKey(
  sourceSite: string,
  movieId: string,
  routeId: string,
  episodeId: string,
): string {
  return `movie-play:${sourceSite}:${movieId}:${routeId}:${episodeId}`;
}

function playHls(video: HTMLVideoElement, url: string, art: Artplayer): void {
  if (!Hls.isSupported()) {
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = url;
      return;
    }
    throw new Error("当前浏览器不支持 HLS 播放");
  }

  const owner = art as ArtPlayerWithHls;
  owner.hls?.destroy();
  const hls = new Hls({
    maxBufferLength: 12,
    fragLoadingMaxRetry: 2,
    fragLoadingTimeOut: 8000,
    manifestLoadingMaxRetry: 2,
    manifestLoadingTimeOut: 8000,
  });
  hls.loadSource(url);
  hls.attachMedia(video);
  owner.hls = hls;
  art.on("destroy", () => owner.hls?.destroy());
  hls.on(Hls.Events.ERROR, (_event, data) => {
    if (!data.fatal) return;
    if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
      hls.recoverMediaError();
      return;
    }
    art.notice.show = "线路加载失败，请更换其他线路";
  });
}

export default function MoviePlayerPage() {
  const [searchParams] = useSearchParams();
  const sourceSite = searchParams.get("source_site") ?? "";
  const movieId = searchParams.get("movie_id") ?? "";
  const artRef = useRef<HTMLDivElement | null>(null);
  const lastSaveRef = useRef(0);

  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [activeSourceIdx, setActiveSourceIdx] = useState(0);
  const [activeEpisodeIdx, setActiveEpisodeIdx] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const activeSource = useMemo(
    () => detail?.play_sources[activeSourceIdx] ?? null,
    [activeSourceIdx, detail],
  );
  const activeEpisode = useMemo(
    () => activeSource?.episodes[activeEpisodeIdx] ?? null,
    [activeEpisodeIdx, activeSource],
  );
  const canChooseRoute = (detail?.play_sources.length ?? 0) > 1;
  const canChooseEpisode = (activeSource?.episodes.length ?? 0) > 1;
  const hasControls = canChooseRoute || canChooseEpisode;

  useEffect(() => {
    if (!sourceSite || !movieId) {
      setError("缺少影视来源或影片标识");
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setError("");
    setDetail(null);
    apiGet<MovieDetail>(
      `/api/v1/movies/detail?source_site=${encodeURIComponent(sourceSite)}&movie_id=${encodeURIComponent(movieId)}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        setDetail(data);
        setActiveSourceIdx(0);
        setActiveEpisodeIdx(0);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "影视详情加载失败");
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [movieId, sourceSite]);

  useEffect(() => {
    if (!artRef.current || !detail || !activeSource || !activeEpisode) return;

    const key = progressKey(
      detail.source_site,
      detail.movie_id,
      activeSource.id,
      activeEpisode.id,
    );
    const savedTime = Number(localStorage.getItem(key) ?? "0");
    const art = new Artplayer({
      container: artRef.current,
      url: buildProxyUrl(activeEpisode.url),
      type: "m3u8",
      customType: {
        m3u8(_video: HTMLVideoElement, _url: string, instance: Artplayer) {
          playHls(instance.video, buildProxyUrl(activeEpisode.url), instance);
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

    art.on("ready", () => {
      const duration = art.duration || 0;
      if (savedTime > 5 && duration > 0 && savedTime < duration * 0.98) {
        art.seek = savedTime;
        art.notice.show = "已恢复到上次进度";
      }
    });
    art.on("video:timeupdate", () => {
      const now = Date.now();
      if (now - lastSaveRef.current < 5000) return;
      lastSaveRef.current = now;
      localStorage.setItem(key, String(Math.floor(art.currentTime)));
    });
    art.on("video:ended", () => {
      if (activeEpisodeIdx + 1 < activeSource.episodes.length) {
        setActiveEpisodeIdx((index) => index + 1);
      }
    });

    return () => art.destroy(false);
  }, [activeEpisode, activeEpisodeIdx, activeSource, detail]);

  const selectSource = (index: number) => {
    setActiveSourceIdx(index);
    setActiveEpisodeIdx(0);
  };

  if (!sourceSite || !movieId) {
    return (
      <section className="movieplayer-page">
        <main className="movieplayer-main">
          <p className="movieplayer-status">缺少影视来源或影片标识。</p>
          <Link className="movieplayer-back" to="/movies">
            返回影视网
          </Link>
        </main>
      </section>
    );
  }

  return (
    <section className="movieplayer-page">
      <main className="movieplayer-main">
        <header className="movieplayer-topbar">
          <Link className="movieplayer-back" to="/movies">
            返回影视网
          </Link>
          <div className="movieplayer-title-wrap">
            <p className="movieplayer-eyebrow">精确片源 · {sourceSite}</p>
            <h1 className="movieplayer-title">{detail?.name ?? "正在加载详情"}</h1>
            {detail ? (
              <p className="movieplayer-meta">
                {detail.type_name} · {detail.updated_at || "更新时间未知"} · {detail.remark || "片源已就绪"}
              </p>
            ) : null}
          </div>
        </header>

        {isLoading ? <p className="movieplayer-status">正在获取精确片源详情…</p> : null}
        {error ? <p className="movieplayer-status movieplayer-status-error">{error}</p> : null}

        {!isLoading && !error && detail && activeSource && activeEpisode ? (
          <>
            <section
              className={
                hasControls
                  ? "movieplayer-layout"
                  : "movieplayer-layout is-compact"
              }
            >
              {hasControls ? (
                <aside className="movieplayer-controls" aria-label="播放控制">
                  {canChooseRoute ? (
                    <nav className="movieplayer-control-group" aria-label="播放线路">
                      <div className="movieplayer-group-heading">
                        <span>播放线路</span>
                        <small>{detail.play_sources.length} 条可用</small>
                      </div>
                      <div className="movieplayer-route-list">
                        {detail.play_sources.map((source, index) => (
                          <button
                            key={source.id}
                            type="button"
                            className={
                              index === activeSourceIdx
                                ? "movieplayer-chip is-active"
                                : "movieplayer-chip"
                            }
                            aria-pressed={index === activeSourceIdx}
                            aria-label={`切换到${source.name}`}
                            onClick={() => selectSource(index)}
                          >
                            {source.name}
                          </button>
                        ))}
                      </div>
                    </nav>
                  ) : null}

                  {canChooseEpisode ? (
                    <nav className="movieplayer-control-group" aria-label="选集">
                      <div className="movieplayer-group-heading">
                        <span>选集</span>
                        <small>共 {activeSource.episodes.length} 集</small>
                      </div>
                      <div className="movieplayer-episode-grid">
                        {activeSource.episodes.map((episode, index) => (
                          <button
                            key={episode.id}
                            type="button"
                            className={
                              index === activeEpisodeIdx
                                ? "movieplayer-chip is-active"
                                : "movieplayer-chip"
                            }
                            aria-pressed={index === activeEpisodeIdx}
                            aria-label={`播放 ${episode.label}`}
                            onClick={() => setActiveEpisodeIdx(index)}
                          >
                            {episode.label}
                          </button>
                        ))}
                      </div>
                    </nav>
                  ) : null}
                  <p className="movieplayer-relay-note">
                    服务器中转播放 · 3M 带宽建议单人观看
                  </p>
                </aside>
              ) : null}

              <section className="movieplayer-player-wrap" aria-label="视频播放器">
                <div ref={artRef} className="movieplayer-art" />
              </section>
            </section>
            {!hasControls ? (
              <p className="movieplayer-single-meta">
                当前播放：{activeSource.name} · {activeEpisode.label} · 服务器中转播放
              </p>
            ) : null}
          </>
        ) : null}

        {!isLoading && !error && detail && !activeEpisode ? (
          <p className="movieplayer-status">该影片暂无可播放剧集，请返回片库选择其他来源。</p>
        ) : null}
      </main>
    </section>
  );
}
