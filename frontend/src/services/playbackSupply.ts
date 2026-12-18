export type PlaybackSample = { duration: number; segment_duration: number; segment_url: string };

export async function getPlaybackSample(url: string, position: number, signal: AbortSignal): Promise<PlaybackSample | null> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timeout = window.setTimeout(abort, 8000);
  try {
    if (signal.aborted) return null;
    const params = new URLSearchParams({ u: url, position: String(position) });
    const response = await fetch(`/api/v1/movies/sample?${params}`, { signal: controller.signal });
    return response.ok ? await response.json() as PlaybackSample : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
    controller.abort();
  }
}

// The media transfer is measured at the viewer, not at the server.
export async function measurePlaybackSupply(segment: PlaybackSample, signal: AbortSignal): Promise<number | null> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timeout = window.setTimeout(abort, 5000);
  try {
    if (signal.aborted) return null;
    const started = performance.now();
    const response = await fetch(segment.segment_url, { signal: controller.signal, cache: "no-store" });
    const headersAt = performance.now();
    if (!response.ok || !response.body || response.headers.get("content-type")?.includes("text/html")) return null;
    const total = Number(response.headers.get("content-length")) || 0;
    const reader = response.body.getReader();
    let bytes = 0;
    let complete = false;
    while (bytes < 2 * 1024 * 1024) {
      const chunk = await reader.read();
      if (chunk.done) { complete = true; break; }
      bytes += chunk.value.byteLength;
      if (total > 0 && bytes >= total) { complete = true; break; }
      if (total > 0 && bytes >= 256 * 1024) break;
    }
    const finished = performance.now();
    if (!bytes || (!complete && !total)) return null;
    const transferMs = Math.max(1, finished - headersAt);
    const estimatedMs = complete ? finished - started : headersAt - started + transferMs * total / bytes;
    return segment.segment_duration * 1000 / Math.max(1, estimatedMs);
  } catch {
    // A bounded failed sample is unknown, not proof that a source cannot play.
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
    controller.abort();
  }
  return null;
}
