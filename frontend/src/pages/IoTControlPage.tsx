import { useEffect, useRef, useState } from "react";
import { ApiError, apiGet, apiRequest } from "../services/api";
import "./IoTControlPage.css";

type Value = number | boolean | string | null;
type Sample = { value: Value; ts: number | null };
type Device = {
  id: string; label: string; kind: "sensor" | "relay";
  telemetry: Record<string, Sample>; history: Record<string, Sample[]>;
};
type Project = { title: string; devices: Device[] };
const ENDPOINT = "/api/v1/iot-control";

function getGrant(): string {
  const fragment = window.location.hash.slice(1);
  let token = fragment;
  try {
    token ||= sessionStorage.getItem("iot-control-grant") || "";
    if (/^[A-Za-z0-9_-]{32,200}$/.test(token)) {
      sessionStorage.setItem("iot-control-grant", token);
      return token;
    }
  } catch {
    if (/^[A-Za-z0-9_-]{32,200}$/.test(token)) return token;
  }
  return "";
}

function reading(sample?: Sample): string {
  if (sample?.value === null || sample?.value === undefined) return "—";
  const numeric = Number(sample.value);
  return Number.isFinite(numeric) ? numeric.toFixed(1) : String(sample.value);
}

function relayState(sample?: Sample): boolean | null {
  if (sample?.value === true || sample?.value === "true") return true;
  if (sample?.value === false || sample?.value === "false") return false;
  return null;
}

function reportTime(device: Device): string {
  const timestamp = Math.max(0, ...Object.values(device.telemetry).map(s => s.ts || 0));
  if (!timestamp) return "等待设备上报";
  return "上报于 " + new Date(timestamp).toLocaleString("zh-CN", { hour12: false });
}

function Trend({ device }: { device: Device }) {
  const series = ["temperature", "humidity"].map(key => ({
    key, points: (device.history[key] || []).filter(s =>
      s.ts !== null && s.value !== null && Number.isFinite(Number(s.value))),
  }));
  const all = series.flatMap(s => s.points);
  if (!all.length) return <p className="ic-empty">尚无历史上报</p>;
  const first = Math.min(...all.map(s => s.ts!));
  const last = Math.max(...all.map(s => s.ts!));
  const low = Math.floor(Math.min(...all.map(s => Number(s.value))) / 10) * 10;
  const high = Math.max(low + 10, Math.ceil(Math.max(...all.map(s => Number(s.value))) / 10) * 10);
  const x = (s: Sample) => last === first ? 320 : 42 + (s.ts! - first) / (last - first) * 570;
  const y = (s: Sample) => 148 - (Number(s.value) - low) / (high - low) * 122;
  return <>
    <svg viewBox="0 0 640 180" role="img" aria-label={`${device.label}最近一天温湿度历史`}>
      {[0, 1, 2].map(n => {
        const value = low + (high - low) * n / 2;
        const position = 148 - 122 * n / 2;
        return <g key={n}><line x1="42" x2="612" y1={position} y2={position} className="ic-gridline" />
          <text x="32" y={position + 4} textAnchor="end">{value}</text></g>;
      })}
      {series.map((s, index) => <g key={s.key} className={index ? "ic-humidity-line" : "ic-temperature-line"}>
        <polyline points={s.points.map(p => `${x(p)},${y(p)}`).join(" ")} />
        {s.points.map((p, i) => <circle key={i} cx={x(p)} cy={y(p)} r="3"><title>{new Date(p.ts!).toLocaleString()}：{p.value}</title></circle>)}
      </g>)}
      <text x="42" y="175">{new Date(first).toLocaleTimeString("zh-CN", { hour12: false })}</text>
      {last !== first && <text x="612" y="175" textAnchor="end">{new Date(last).toLocaleTimeString("zh-CN", { hour12: false })}</text>}
    </svg>
    <div className="ic-legend"><span>温度 °C</span><span>湿度 %</span></div>
  </>;
}

export default function IoTControlPage() {
  const [grant] = useState(getGrant);
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [invalid, setInvalid] = useState(!grant);
  const [pending, setPending] = useState("");
  const pendingRef = useRef(false);
  const generation = useRef(0);
  const mounted = useRef(true);
  const headers = { Authorization: `Bearer ${grant}` };
  useEffect(() => {
    mounted.current = true;
    if (!grant) return;
    let timer: number | undefined;
    let stopped = false;
    const controller = new AbortController();
    async function poll() {
      const version = generation.current;
      if (!document.hidden && !pendingRef.current) {
        try {
          const data = await apiGet<Project>(`${ENDPOINT}/project`, {
            headers: { Authorization: `Bearer ${grant}` }, cache: "no-store", signal: controller.signal,
          });
          if (!stopped && version === generation.current) { setProject(data); setError(""); }
        } catch (cause) {
          if (stopped) return;
          if (cause instanceof ApiError && cause.status === 401) { setInvalid(true); return; }
          setError(cause instanceof Error ? cause.message : "暂时无法读取设备数据");
        }
      }
      if (!stopped) timer = window.setTimeout(poll, 5000);
    }
    void poll();
    return () => { stopped = true; mounted.current = false; controller.abort(); clearTimeout(timer); };
  }, [grant]);

  async function control(device: Device, enabled: boolean) {
    if (pendingRef.current || invalid) return;
    generation.current += 1;
    pendingRef.current = true;
    setPending(device.id); setError(""); setNotice("");
    try {
      const result = await apiRequest<{ confirmed: boolean; state: boolean }>(
        `${ENDPOINT}/devices/${device.id}/relay`, {
          method: "POST", headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ enabled }),
        });
      if (!mounted.current) return;
      if (!result.confirmed || result.state !== enabled) throw new Error("未收到设备执行确认");
      setNotice(`设备已确认${enabled ? "开启" : "关闭"}；状态以下方最新上报为准。`);
      const data = await apiGet<Project>(`${ENDPOINT}/project`, { headers, cache: "no-store" });
      if (mounted.current) setProject(data);
    } catch (cause) {
      if (!mounted.current) return;
      if (cause instanceof ApiError && cause.status === 401) setInvalid(true);
      setError(cause instanceof Error ? cause.message : "控制失败，请检查设备连接");
    } finally {
      pendingRef.current = false;
      if (mounted.current) setPending("");
    }
  }

  if (invalid) return <main className="ic-page"><section className="ic-message" role="alert">
    <h1>链接无效或已撤销</h1><p>请联系项目负责人获取新的专属控制链接。</p>
  </section></main>;

  return <main className="ic-page">
    <header className="ic-header"><div><span className="ic-eyebrow">RESOHUB / 智能家居</span>
      <h1>{project?.title || "正在打开项目…"}</h1>
      <p>专属控制链接 · 可查看本项目数据并操作已授权的执行器</p></div>
      <span className="ic-access">项目访问已授权</span></header>
    {error && <div className="ic-error" role="alert">{error}</div>}
    {notice && <div className="ic-notice" role="status">{notice}</div>}
    {!project && !error && <p className="ic-empty" role="status">正在读取设备上报…</p>}
    {project && <>
      <section className="ic-readings" aria-label="传感器读数">
        {project.devices.filter(d => d.kind === "sensor").map(d => <article className="ic-card" key={d.id}>
          <h2>{d.label}</h2><div className="ic-values">
            <div><span>温度</span><strong>{reading(d.telemetry.temperature)}<small> °C</small></strong></div>
            <div className="ic-humidity"><span>湿度</span><strong>{reading(d.telemetry.humidity)}<small> %</small></strong></div>
          </div><p className="ic-time">{reportTime(d)}</p>
        </article>)}
      </section>
      {project.devices.filter(d => d.kind === "relay").map(d => {
        const state = relayState(d.telemetry.relay);
        return <section className="ic-card ic-relay" key={d.id}>
          <div><h2>{d.label}</h2><p>设备上报状态：<strong data-testid="relay-state">{state === null ? "暂无上报" : state ? "开启" : "关闭"}</strong></p>
            <p className="ic-time">{reportTime(d)}</p></div>
          <div className="ic-controls" aria-label={`${d.label}控制`}>
            <button
              className={`ic-toggle${state === true ? " is-on" : ""}`}
              role="switch"
              aria-checked={state === true}
              aria-label={`${d.label}：${state === null ? "状态未知" : state ? "开，点击关闭" : "关，点击开启"}`}
              disabled={!!pending || invalid || state === null}
              onClick={() => state !== null && void control(d, !state)}
            >
              <span className="ic-toggle-track" aria-hidden="true"><span /></span>
              <span className="ic-toggle-label">{state === null ? "未知" : state ? "开" : "关"}</span>
            </button>
            {pending === d.id && <span role="status">等待设备确认…</span>}
          </div>
        </section>;
      })}
      <section className="ic-trends" aria-label="最近一天历史趋势">
        {project.devices.filter(d => d.kind === "sensor").map(d => <article className="ic-card" key={d.id}>
          <h2>{d.label} · 最近一天</h2><Trend device={d} />
        </article>)}
      </section>
      <p className="ic-footnote">数据来自设备实际回报。请妥善保存此链接，任何持有链接的人均可操作本项目授权的执行器。</p>
    </>}
  </main>;
}
