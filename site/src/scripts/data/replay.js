// MOCK DATA — simulated cluster until the real data source lands (F07, F23–F24).
// Nothing here is a real measurement. Shape mirrors the future data-source module
// (series, pods, events, deploys, kill()). Not production code.
export const replaySource = (function () {
  const N = 90; // seconds of history
  // replay = GitHub Pages: one recorded run per shutdown mode, identical every time it plays.
  // live = local cluster: real kills, 20 s shared cooldown enforced by the API.
  const REPLAY = true; // this module is only used in replay mode
  const COOLDOWN = REPLAY ? 7000 : 20000;
  // seeded RNG so a replay is the same run every time (stands in for the recorded JSON)
  let seed = 7;
  const rand = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const rnd = (a, b) => a + rand() * (b - a);
  const RS = "victim-6d9f8c7b45"; // <deployment>-<pod-template-hash>
  const id = () => Array.from({ length: 5 }, () => "bcdfghjklmnpqrstvwxz2456789"[(rand() * 27) | 0]).join("");
  const INITIAL = () => [0, 1, 2].map((i) => ({ name: RS + "-" + ["x7d4k", "m2x8p", "r9hzt"][i], phase: "ready", since: Date.now() - [26, 9, 3][i] * 3600e3 - i * 777e3, node: "node-" + (i + 1), restarts: 0 }));

  const s = {
    series: { t: [], rps: [], p95: [], err: [], ready: [] },
    incidents: [], // { t0, t1, pod, replacement }
    pods: INITIAL(),
    events: [],
    deploys: [
      { sha: "a41f9c2", msg: "Tighten readiness probe to 2s", ago: "12 min ago", stages: ["ok", "ok", "ok", "ok"], dur: ["8s", "41s", "19s", "33s"] },
      { sha: "7d03be1", msg: "Rate limit the break button", ago: "3 h ago", stages: ["ok", "ok", "ok", "ok"], dur: ["7s", "38s", "21s", "29s"] },
      { sha: "e1c55a0", msg: "Bump base image to debian 13", ago: "yesterday", stages: ["ok", "ok", "fail", "skip"], dur: ["9s", "40s", "17s", "—"] },
      { sha: "0b9a7f4", msg: "Add p95 latency to the dashboard", ago: "2 days ago", stages: ["ok", "ok", "ok", "ok"], dur: ["8s", "36s", "20s", "31s"] },
    ],
    cooldownUntil: 0,
    graceful: false,
    // synthetic deploy history, shaped like what GitHub Actions + Argo CD will report
    pipeline: [
      { sha: "a41f9c2", msg: "Tighten readiness probe to 2s", ago: "9 Dec 2026, 18:40", result: "live",
        stages: [
          { name: "Tests", status: "ok", detail: "go test, 41 passed, 38 s" },
          { name: "Build image", status: "ok", detail: "multi-stage, distroless, 9.8 MB" },
          { name: "Security scan", status: "ok", detail: "trivy: 0 high or critical; gitleaks: clean" },
          { name: "Push, bump tag", status: "ok", detail: "ghcr.io, tag a41f9c2 written to deploy/" },
          { name: "Argo CD sync", status: "ok", detail: "synced, 3/3 pods ready" } ] },
      { sha: "7d03be1", msg: "Rate limit the break button", ago: "9 Dec 2026, 15:12", result: "live",
        stages: [ { name: "Tests", status: "ok" }, { name: "Build image", status: "ok" }, { name: "Security scan", status: "ok" }, { name: "Push, bump tag", status: "ok" }, { name: "Argo CD sync", status: "ok" } ] },
      { sha: "e1c55a0", msg: "Bump base image", ago: "8 Dec 2026, 21:03", result: "blocked",
        stages: [ { name: "Tests", status: "ok" }, { name: "Build image", status: "ok" }, { name: "Security scan", status: "fail", detail: "trivy: 1 critical in base image" }, { name: "Push, bump tag", status: "skip" }, { name: "Argo CD sync", status: "skip" } ] },
      { sha: "0b9a7f4", msg: "Add p95 latency panel", ago: "7 Dec 2026, 11:26", result: "live",
        stages: [ { name: "Tests", status: "ok" }, { name: "Build image", status: "ok" }, { name: "Security scan", status: "ok" }, { name: "Push, bump tag", status: "ok" }, { name: "Argo CD sync", status: "ok" } ] },
    ],
    incident: null, // { t0 }
  };
  const subs = new Set();
  const emit = () => subs.forEach((f) => f(s));

  function log(kind, text) {
    s.events.unshift({ t: new Date(), kind, text });
    s.events.length = Math.min(s.events.length, 12);
  }

  let base95 = 41;
  function sample(at) {
    const now = at || Date.now();
    const k = s.incident ? (now - s.incident.t0) / 1000 : 99;
    const hit = k < 7 ? Math.exp(-k / 2.5) : 0; // two pods carry the load: mild latency bump
    const cut = k < 1.6; // abrupt: requests sent in the ~1 s before endpoints update fail
    const ready = s.pods.filter((p) => p.phase === "ready").length;
    const push = (arr, v) => { arr.push(v); if (arr.length > N) arr.shift(); };
    push(s.series.t, now);
    // graceful = preStop hook + SIGTERM handling: endpoints drop the pod before the process exits
    const g = s.incident && s.incident.graceful;
    // smooth noise: each second drifts from the last one toward the mean, like real traffic
    // (same number of rnd() calls as before, so the seeded runs are unchanged)
    const lastR = s.series.rps.at(-1) ?? 42;
    push(s.series.rps, lastR + (42 - lastR) * .25 + (rnd(38, 46) - 42) * .45);
    base95 = base95 + (41 - base95) * .3 + (rnd(34, 48) - 41) * .4;
    push(s.series.p95, base95 + hit * (g ? rnd(8, 16) : rnd(40, 60)));
    push(s.series.err, !g && cut ? rnd(9, 13) : 0);
    const open = s.incidents.at(-1);
    if (open && !open.t1) {
      if (REPLAY) { const e = (now - open.t0) / 1000; open.requests = Math.round(41.8 * e); open.failed = open.graceful ? 0 : Math.round(7 * Math.min(1, e / 1.6)); } // recorded totals
      else { const r = s.series.rps.at(-1); open.requests += Math.round(r); open.failed += Math.round(r * s.series.err.at(-1) / 100); }
    }
    push(s.series.ready, ready);
  }

  // warm-up history
  const start = Date.now() - N * 1000;
  for (let i = 0; i < N; i++) sample(start + i * 1000);
  log("info", "Watching 3 copies of the site");

  setInterval(() => { sample(); emit(); }, 1000);

  function kill(name) {
    const now = Date.now();
    if (now < s.cooldownUntil) return { ok: false, retryAfter: Math.ceil((s.cooldownUntil - now) / 1000) };
    if (REPLAY) { seed = s.graceful ? 202 : 101; s.pods = INITIAL(); name = RS + "-m2x8p"; } // the recorded run killed the node-2 pod
    const ready = s.pods.filter((p) => p.phase === "ready");
    if (ready.length <= 1) return { ok: false, reason: "last-pod" };
    const victim = ready.find((p) => p.name === name) || ready[Math.floor(Math.random() * ready.length)];
    s.cooldownUntil = now + COOLDOWN;
    s.incident = { t0: now, graceful: s.graceful };
    victim.phase = "terminating"; victim.killedAt = now;
    // Timeline mirrors the real Kubernetes event sequence (reasons as `kubectl get events` prints them).
    const fresh = { name: RS + "-" + id(), phase: "starting", since: 0, restarts: 0, node: victim.node, container: "Pending" };
    const inc = { t0: now, t1: null, pod: victim.name, replacement: fresh.name, node: victim.node, steps: [], requests: 0, failed: 0, graceful: s.graceful };
    s.incidents.push(inc);
    const step = (reason, object, message) => { inc.steps.push({ at: Date.now(), reason, object, message }); };
    step("Killing", `pod/${victim.name}`, "Stopping container victim");
    log("kill", `${victim.name} was killed by a visitor`);
    emit();
    const at = (ms, fn) => setTimeout(() => { fn(); emit(); }, ms);
    at(150, () => {
      fresh.since = Date.now();
      s.pods.splice(s.pods.indexOf(victim) + 1, 0, fresh);
      step("SuccessfulCreate", `replicaset/${RS}`, `Created pod: ${fresh.name}`);
      log("info", `Kubernetes noticed and started ${fresh.name}`);
    });
    at(320, () => fresh.container = "ContainerCreating");
    at(320, () => step("Scheduled", `pod/${fresh.name}`, `Successfully assigned victim/${fresh.name} to ${victim.node}`));
    at(1000, () => { step("Pulled", `pod/${fresh.name}`, "Container image already present on machine"); });
    at(1150, () => step("Created", `pod/${fresh.name}`, "Created container victim"));
    at(1300, () => { fresh.container = "Running"; step("Started", `pod/${fresh.name}`, "Started container victim"); });
    at(inc.graceful ? 6200 : 1700, () => { s.pods = s.pods.filter((p) => p !== victim); });
    at(6600, () => {
      fresh.phase = "ready"; fresh.container = "Ready"; inc.t1 = Date.now();
      if (REPLAY) { inc.t1 = inc.t0 + 6610; inc.requests = 276; inc.failed = inc.graceful ? 0 : 7; } // exactly what the recording says
      // not an Event: the pod's Ready condition flips; the recorder will read it from pod status
      step("Ready=True", `pod/${fresh.name}`, "Readiness probe passing, Service sends it traffic");
      log("heal", `${fresh.name} is serving. Recovered in ${((inc.t1 - now) / 1000).toFixed(1)}s`);
    });
    return { ok: true, pod: victim.name };
  }

  // ?kill → auto-kill shortly after load (for screenshots)
  if (/[?&]kill\b/.test(location.search)) setTimeout(() => kill(RS + "-m2x8p"), 400);

  return {
    state: s,
    subscribe(f) { subs.add(f); f(s); return () => subs.delete(f); },
    replay: REPLAY,
    kill,
    killPod(name) { return kill(name); },
    setGraceful(b) { s.graceful = !!b; emit(); },
    cooldownLeft: () => Math.max(0, Math.ceil((s.cooldownUntil - Date.now()) / 1000)),
  };
})();
