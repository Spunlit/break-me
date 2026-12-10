// Live data source: polls the Go API and exposes the same interface as the replay source:
//   { state, subscribe(fn), kill(), killPod(name), setGraceful(b), cooldownLeft(), replay: false }
// API contract (implemented in F08–F13):
//   GET  /api/state -> { series:{t,rps,p95,err,ready}, pods:[...], incidents:[...], pipeline:[...], cooldownUntil }
//   POST /api/kill  { pod?: string, graceful: boolean } -> 200 { ok:true, pod } | 429 { retryAfter } | 409 { reason:"last-pod" }
const empty = () => ({ series: { t: [0], rps: [0], p95: [0], err: [0], ready: [0] }, pods: [], incidents: [], pipeline: [], cooldownUntil: 0, graceful: false, offline: true });

export function createLiveSource(base) {
  const s = empty();
  const subs = new Set();
  const emit = () => subs.forEach((f) => f(s));

  async function poll() {
    try {
      const r = await fetch(`${base}/api/state`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const next = await r.json();
      Object.assign(s, next, { graceful: s.graceful, offline: false });
    } catch {
      s.offline = true;
    }
    emit();
  }
  poll();
  setInterval(poll, 1000);

  async function kill(name) {
    try {
      const r = await fetch(`${base}/api/kill`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pod: name, graceful: s.graceful }) });
      const body = await r.json().catch(() => ({}));
      if (r.status === 429) return { ok: false, retryAfter: body.retryAfter };
      if (r.status === 409) return { ok: false, reason: body.reason || "last-pod" };
      poll();
      return { ok: r.ok, ...body };
    } catch {
      return { ok: false, reason: "offline" };
    }
  }

  return {
    state: s,
    replay: false,
    subscribe(f) { subs.add(f); f(s); return () => subs.delete(f); },
    kill: () => kill(),
    killPod: (name) => kill(name),
    setGraceful(b) { s.graceful = !!b; emit(); },
    cooldownLeft: () => Math.max(0, Math.ceil((s.cooldownUntil - Date.now()) / 1000)),
  };
}
