// Homepage behaviour: pods board, recovery clock, steps, charts, kubectl view, deploy route.
// Reads cluster data ONLY through the data-source module (./data/index.js).
import { source as data, mode as MODE } from "./data/index.js";
const EMAIL = document.body.dataset.email;
const $ = (id) => document.getElementById(id);
  const css = getComputedStyle(document.documentElement), C = (n) => css.getPropertyValue(n).trim();
  const NODES = ["node-1", "node-2", "node-3"];
  const EXPECTED = ["Killing", "SuccessfulCreate", "Scheduled", "Pulled", "Created", "Started", "Ready=True"];
  const age = (ms) => { const s = ms / 1000; return s < 60 ? `${s | 0}s` : s < 3600 ? `${(s / 60) | 0}m` : `${(s / 3600) | 0}h`; };

  // mode-aware copy (live = local cluster; replay = GitHub Pages)
  document.body.classList.toggle("replay", MODE === "replay");
  const setHTML = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } }; // keeps focus, no screen-reader spam
  $("mode").className = "mode" + (MODE === "live" ? " live" : "");
  const REC = document.body.dataset.recorded; // empty until the recorder (F23) captures a real run
  $("mode").textContent = MODE === "live" ? "Live · local k3d cluster" : REC ? `Replay of a real run, recorded ${REC}` : "Simulated run. The recording from the real cluster is not in yet";
  $("lede").textContent = MODE === "live"
    ? "Below is the cluster serving this page right now. Kill any pod and watch Kubernetes replace it, step by step."
    : REC ? "A recording of the cluster behind this site. Press the button and the page replays a real pod kill, step by step. I recorded it twice: once with abrupt shutdown, once graceful. Every number is from those runs."
    : "This is how the cluster behind this site recovers from a killed pod, step by step, with abrupt and with graceful shutdown. For now the numbers are simulated; they will be replaced by a run recorded on the real cluster.";
  $("close-copy").textContent = MODE === "live" ? "You're looking at the live cluster. Questions about how it's built? Write to me." : "Want to break the live cluster yourself? I'll switch it on.";

  // ---- pods in fixed slots (one per node) ----
  function slotView(s, node) {
    const on = s.pods.filter((p) => p.node === node);
    const inc = s.incidents.at(-1);
    const dying = on.find((p) => p.phase === "terminating" && (Date.now() - p.killedAt < 1500 || (inc && inc.graceful)));
    if (dying) return { pod: dying, v: "killed", draining: inc && inc.graceful };
    const p = on.find((p) => p.phase !== "terminating") || on[0];
    return p ? { pod: p, v: p.phase === "ready" ? "ready" : "starting" } : null;
  }
  function renderSlots(s) {
    const box = $("slots"), cool = data.cooldownLeft();
    if (!box.children.length) NODES.forEach((n) => {
      const el = document.createElement("div"); el.className = "pod"; el.dataset.node = n;
      el.innerHTML = `<div class="name"><span class="nm"></span><span class="badge"></span></div><button class="kill"></button><div class="meta"></div>`;
      el.querySelector(".kill").onclick = () => doKill(el.dataset.pod);
      box.appendChild(el);
    });
    NODES.forEach((n, i) => {
      const el = box.children[i], view = slotView(s, n); if (!view) return;
      const p = view.pod, inc = s.incidents[s.incidents.length - 1];
      const prev = el.dataset.v;
      if (prev && prev !== view.v) replay(el, view.v === "killed" ? "a-killed" : view.v === "starting" ? "a-start" : "a-ready");
      el.dataset.v = view.v; el.dataset.pod = p.name;
      el.querySelector(".nm").innerHTML = `<i>${p.name.slice(0, -5)}</i>${p.name.slice(-5)}`; el.title = p.name;
      el.classList.toggle("draining", !!view.draining);
      el.querySelector(".badge").textContent = view.v === "killed" ? (view.draining ? "Terminating, draining" : "Killed") : view.v === "ready" ? "Running" : p.container === "Running" ? "Not ready" : p.container || "Pending";
      el.querySelector(".meta").innerHTML = view.draining
        ? `<span>${n}</span><span>replacement ${inc.replacement.slice(-5)} starting</span>`
        : view.v === "starting" && inc && inc.replacement === p.name
        ? `<span>${n}</span><span>replaces ${inc.pod}</span><span>age ${age(Date.now() - (p.since || Date.now()))}</span>`
        : `<span>${n}</span><span>age ${age(Date.now() - p.since)}</span><span>restarts ${p.restarts || 0}</span>`;
      const k = el.querySelector(".kill");
      k.disabled = cool > 0; k.textContent = cool > 0 ? `wait ${cool}s` : "Kill";
      k.setAttribute("aria-label", cool > 0 ? `Next kill possible in ${cool} seconds` : `Kill ${p.name}`);
    });
  }

  // ---- wires + traffic ----
  let geo = null;
  function wire() {
    const svg = $("wires"), f = $("flow");
    if (f.hidden || getComputedStyle(svg).display === "none") { geo = null; return; }
    const b = f.getBoundingClientRect();
    const R = (el) => { const r = el.getBoundingClientRect(); return { l: r.left - b.left, r: r.right - b.left, y: r.top - b.top + r.height / 2 }; };
    const v = R($("n-visitors")), g = R($("n-ingress")), sv = R($("n-service"));
    const pods = [...$("slots").children].map((el) => ({ el, ...R(el) }));
    geo = { v, g, sv, pods };
    svg.setAttribute("viewBox", `0 0 ${b.width} ${b.height}`);
    const ink = C("--ink");
    let h = `<line x1="${v.r}" y1="${v.y}" x2="${g.l}" y2="${g.y}" stroke="${ink}" stroke-width="1.5"/><line x1="${g.r}" y1="${g.y}" x2="${sv.l}" y2="${sv.y}" stroke="${ink}" stroke-width="1.5"/>`;
    pods.forEach((p) => {
      const mid = (sv.r + p.l) / 2, st = p.el.dataset.v;
      const stroke = st === "killed" ? C("--hot") : st === "starting" ? C("--faint") : ink;
      const dash = st === "ready" ? "" : `stroke-dasharray="5 5"`;
      h += `<path d="M${sv.r},${sv.y} C${mid},${sv.y} ${mid},${p.y} ${p.l},${p.y}" fill="none" stroke="${stroke}" stroke-width="${st === "killed" ? 2 : 1.5}" ${dash}/>`;
      if (st === "killed") h += `<g transform="translate(${mid + (p.l - mid) * .55},${(sv.y + p.y) / 2 + (p.y - sv.y) * .3})" stroke="${C("--hot")}" stroke-width="2.5"><line x1="-6" y1="-6" x2="6" y2="6"/><line x1="6" y1="-6" x2="-6" y2="6"/></g>`;
    });
    svg.innerHTML = h + `<g id="dots"></g>`;
  }
  const dots = []; let lastSpawn = 0;
  function bez(sv, p, t) { const mid = (sv.r + p.l) / 2, u = 1 - t;
    return [u*u*u*sv.r + 3*u*u*t*mid + 3*u*t*t*mid + t*t*t*p.l, u*u*u*sv.y + 3*u*u*t*sv.y + 3*u*t*t*p.y + t*t*t*p.y]; }
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function frame(ts) {
    if (geo && !still) {
      const rate = Math.max(30, 1000 / (data.state.series.rps.at(-1) / 3));
      while (ts - lastSpawn > rate) {
        lastSpawn += rate; if (ts - lastSpawn > 1000) lastSpawn = ts;
        const ready = geo.pods.filter((p) => p.el.dataset.v === "ready");
        const killed = geo.pods.find((p) => p.el.dataset.v === "killed");
        const abrupt = !(data.state.incidents.at(-1) || {}).graceful;
        const target = killed && abrupt && Math.random() < .3 ? killed : ready[(Math.random() * ready.length) | 0];
        if (target) dots.push({ born: ts, target, failing: target === killed });
      }
      const { v, sv } = geo, x0 = v.r, x1 = sv.r, y0 = v.y, DUR = 1500;
      let h = "";
      for (let i = dots.length - 1; i >= 0; i--) {
        const d = dots[i], t = (ts - d.born) / DUR;
        if (t >= 1 || (d.failing && t > .75)) { dots.splice(i, 1); continue; }
        const [x, y] = t < .45 ? [x0 + (x1 - x0) * (t / .45), y0] : bez(sv, d.target, (t - .45) / .55);
        h += `<rect x="${(x - 3).toFixed(1)}" y="${(y - 3).toFixed(1)}" width="6" height="6" fill="${d.failing && t > .45 ? C("--hot") : C("--ink")}"/>`;
      }
      const g = document.getElementById("dots"); if (g) g.innerHTML = h;
    }
    tickWatch();
    requestAnimationFrame(frame);
  }

  // ---- recovery clock + event steps ----
  function tickWatch() {
    const inc = data.state.incidents.at(-1), w = $("watch");
    if (!inc) return;
    const ms = (inc.t1 || Date.now()) - inc.t0;
    w.innerHTML = `${(ms / 1000).toFixed(1)}<small>s</small>`;
    w.className = "watch " + (inc.t1 ? "done" : "running");
  }
  function renderSteps(s) {
    const inc = s.incidents.at(-1), done = inc ? inc.steps : [];
    setHTML($("steps"), EXPECTED.map((r, i) => {
      const st = done.find((d) => d.reason === r);
      const isNow = st && i === done.length - 1 && !inc.t1;
      return `<li tabindex="0" role="button" data-r="${r}" class="${st ? "on" : ""} ${isNow ? "now" : ""} ${selected === r ? "sel" : ""}" title="${st ? st.object + ": " + st.message : stepHint(r)}"><time>${st ? "+" + ((st.at - inc.t0) / 1000).toFixed(2) + "s" : "next"}</time><b>${r}${r === "Ready=True" ? ' <span class="cond">condition</span>' : ""}</b><span>${st ? st.object.replace(/^\w+\//, "").replace(/^victim-6d9f8c7b45-(\w{5})$/, "pod …$1") : stepHint(r)}</span></li>`;
    }).join(""));
    renderExplain(inc);
    setHTML($("impact"), inc ? `<span>Requests during recovery<b>${inc.requests}</b></span><span>Failed during recovery<b class="${inc.failed ? "bad" : ""}">${inc.failed} (${inc.requests ? (inc.failed / inc.requests * 100).toFixed(1) : 0}%)</b></span>` : "");
    if (inc) setHTML($("status"), inc.t1
      ? `Recovered. Pod <b>${inc.replacement.slice(-5)}</b> replaced <b>${inc.pod.slice(-5)}</b> on ${inc.node}. ` + (inc.failed ? `The other two pods served the rest; ${inc.failed} requests failed in the cutover.` : "No request failed.")
      : inc.graceful ? `Pod <b>${inc.pod.slice(-5)}</b> is draining: out of the Service, finishing open requests. A replacement is starting.`
      : `Pod <b>${inc.pod.slice(-5)}</b> is down. The other two pods take all the traffic while a replacement starts.`);
  }
  const DETAIL = {
    Killing: ["kubelet", "on the pod's node", "Deleting the pod removes it from the Service endpoints and sends SIGTERM at the same time. The app exits at once, but routers learn about the endpoint change about a second later, so requests sent in that second fail. That is the red bump in the error chart."],
    SuccessfulCreate: ["ReplicaSet controller", "control plane", "The Deployment asks for 3 replicas and now counts 2, so the controller creates a new pod object. Nothing is running yet; it is just a record in the API."],
    Scheduled: ["kube-scheduler", "control plane", "Picks a node with enough free CPU and memory and binds the new pod to it."],
    Pulled: ["kubelet", "on the chosen node", "The container image is already cached on the node, so there is no download. On a fresh node this step alone can take tens of seconds."],
    Created: ["kubelet + containerd", "on the chosen node", "Creates the container from the image, with its limits, env and mounted config."],
    Started: ["kubelet + containerd", "on the chosen node", "Starts the process. The app is running but not trusted with traffic yet."],
    "Ready=True": ["readiness probe", "kubelet, every 2 s", "GET /healthz succeeded, so the pod joins the Service endpoints and gets traffic again. This is a pod condition, not an event. Most of the recovery time is spent here: the probe waits 3 s (initialDelaySeconds), then checks every 2 s."],
  };
  let selected = null;
  function renderExplain(inc) {
    const done = inc ? inc.steps : [];
    const r = selected || (done.length ? done.at(-1).reason : null);
    const box = $("explain");
    if (!r) { setHTML(box, `<div class="who2"><b>Step by step</b>what to watch</div><p>When a pod dies, seven things happen in order. Each lights up above with its time and is explained here; click a step to read about it. Times come from the API watch stream, so they are finer than the whole seconds kubectl get events prints.</p>`); return; }
    let [who, where, text] = DETAIL[r]; const st = done.find((d) => d.reason === r);
    if (r === "Killing" && inc && inc.graceful) text = "Deleting the pod removes it from the Service endpoints. A preStop sleep (the built-in lifecycle action, so it works in a distroless image) holds SIGTERM for 5 s while routers catch up. Then the app finishes open requests and exits. No request reaches a dead process, so the error chart stays flat.";
    setHTML(box, `<div class="who2"><b>${who}</b>${where}</div><p>${text}<code>${st ? `${st.reason}  ${st.object}  ${st.message}` : "waiting for this step"}</code></p>`);
  }
  $("steps").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.target.click(); } });
  $("steps").addEventListener("click", (e) => { const li = e.target.closest("li"); if (!li) return; selected = selected === li.dataset.r ? null : li.dataset.r; render(data.state); });

  // kubectl --watch view, built from the same pod states
  const kubeLines = [], seen = new Map();
  const kstatus = (p, v) => v === "killed" ? [data.state.incidents.at(-1)?.graceful ? "1/1" : "0/1", "Terminating", "t"] : p.phase === "ready" ? ["1/1", "Running", "r"] : p.container === "Running" ? ["0/1", "Running", "p"] : ["0/1", p.container === "ContainerCreating" ? "ContainerCreating" : "Pending", "p"];
  const pad = (x, n) => String(x).padEnd(n);
  function trackKube(s) {
    const rows = [];
    s.pods.forEach((p) => {
      const v = p.phase === "terminating" ? "killed" : "";
      const [ready, status, cls] = kstatus(p, v), key = ready + status;
      if (seen.get(p.name) === key) return;
      seen.set(p.name, key);
      rows.push(`<span class="${cls}">${pad(p.name, 26)}${pad(ready, 7)}${pad(status, 19)}${pad(p.restarts || 0, 10)}${age(Date.now() - (p.since || Date.now()))}</span>`);
    });
    if (rows.length) { kubeLines.push(...rows); if (kubeLines.length > 15) kubeLines.splice(0, kubeLines.length - 15); }
    $("kubectl").innerHTML = `<span class="hd">${pad("NAME", 26)}${pad("READY", 7)}${pad("STATUS", 19)}${pad("RESTARTS", 10)}AGE</span>
` + kubeLines.join("\n");
  }
  document.querySelectorAll(".view button").forEach((b) => b.onclick = () => {
    document.querySelectorAll(".view button").forEach((x) => x.classList.toggle("on", x === b));
    const k = b.dataset.view === "kubectl";
    $("flow").hidden = k; $("term").hidden = !k; requestAnimationFrame(wire);
  });

  const NOTE = [
    "The app quits the moment it gets SIGTERM, before routers have dropped it. Requests sent to it in that second fail.",
    "A preStop sleep holds SIGTERM for 5 s so routers stop sending traffic first, then the app finishes open requests and exits. Replay it and compare the failed count.",
  ];
  function setGraceful(g) {
    data.setGraceful(g);
    document.querySelectorAll(".seg button").forEach((b) => { const on = b.dataset.g === (g ? "1" : "0"); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
    $("exp-note").textContent = NOTE[g ? 1 : 0];
  }
  document.querySelectorAll(".seg button").forEach((b) => b.onclick = () => setGraceful(b.dataset.g === "1"));
  setGraceful(/[?&]graceful\b/.test(location.search));

  function renderRuns(s) {
    const done = s.incidents.filter((i) => i.t1);
    $("runs").hidden = !done.length;
    setHTML($("runs").tBodies[0], done.slice(-4).map((i) => `<tr><td>#${s.incidents.indexOf(i) + 1}</td><td style="font-family:var(--sans)">${i.graceful ? "Graceful" : "Abrupt"}</td><td>${((i.t1 - i.t0) / 1000).toFixed(1)} s</td><td class="${i.failed ? "bad" : "good"}">${i.failed}</td></tr>`).join(""));
  }

  const stepHint = (r) => ({ Killing: "pod gets SIGTERM", SuccessfulCreate: "new pod created", Scheduled: "node picked", Pulled: "image cached", Created: "container made", Started: "process up", "Ready=True": "gets traffic" })[r];

  function chart(id, values, o) {
    const svg = $(id); if (svg.dataset.hover) return;
    Chart.line(svg, Object.assign({ t: data.state.series.t, v: values, color: C("--ink"), ink: C("--ink"), muted: C("--soft"), grid: C("--grid"), alarm: C("--hot"), spanFill: "rgba(200,64,15,.09)", bg: "#fff", incidents: data.state.incidents, annotate: true, height: 128, font: "JetBrains Mono", fontSize: 10.5, left: 46, top: 22 }, o));
  }

  // restart a one-shot CSS animation class
  function replay(el, cls) { el.classList.remove("a-killed", "a-start", "a-ready"); void el.offsetWidth; el.classList.add(cls); }
  // sections that animate once when scrolled into view
  const io = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("inview"); io.unobserve(e.target); } }), { threshold: .25 }) : null;
  const watchInView = (el) => io ? io.observe(el) : el.classList.add("inview");
  document.querySelectorAll(".sv").forEach(watchInView);

  function renderPipeline(s) {
    if (!s.pipeline.length) return;
    const d = s.pipeline[0], icon = { ok: "✓", fail: "✕", skip: "" };
    $("route").innerHTML = `<div class="route-head"><span><b>${d.msg}</b></span><span>commit <b class="mono" style="font-size:13px">${d.sha}</b>&nbsp;&nbsp; ${d.ago}</span></div>` +
      d.stages.map((st, i) => `<div class="stop" style="--i:${i}" data-s="${st.status}"><div class="dot">${icon[st.status]}</div><b>${st.name}</b><span>${st.detail || ""}</span></div>`).join("");
    $("history").innerHTML = s.pipeline.map((p, i) => `<tr style="--i:${i}"><td class="sha">${p.sha}</td><td class="msg-col">${p.msg}</td><td><div class="marks" title="${p.stages.map((x) => x.name + ": " + x.status).join(", ")}">${p.stages.map((x) => `<i class="${x.status}"></i>`).join("")}</div></td><td><span class="result ${p.result}">${p.result === "live" ? "Shipped" : "Blocked at security scan"}</span>${p.stages.find((x) => x.detail && x.status === "fail") ? `<br><span class="mono" style="font-size:12px;color:var(--soft)">${p.stages.find((x) => x.status === "fail").detail}</span>` : ""}</td><td class="ago">${p.ago}</td></tr>`).join("");
    watchInView($("route"));
  }

  // live pulse: one bar per second of traffic, red share = failed requests
  let served = 0, failedSeen = 0, lastT = 0;
  function renderPulse(s) {
    const se = s.series, n = se.t.length;
    if (!n) return;
    if (se.t[n - 1] !== lastT) { if (lastT) { served += Math.round(se.rps[n - 1]); failedSeen += Math.round(se.rps[n - 1] * se.err[n - 1] / 100); } lastT = se.t[n - 1]; }
    const from = Math.max(0, n - 60), win = se.rps.slice(from), max = Math.max(...win), lo = Math.min(...win) * .55; // sparkline, no axis: show the wiggle
    let h = "";
    for (let i = from; i < n; i++) {
      const pct = Math.max(8, (se.rps[i] - lo) / (max - lo || 1) * 100).toFixed(0), down = se.ready[i] < 3;
      h += `<i class="${se.err[i] > 0 ? "e" : down ? "d" : ""}" style="height:${pct}%"></i>`;
    }
    $("beats").innerHTML = h;
    const ready = se.ready[n - 1];
    $("pulse-state").textContent = `${ready} of 3 pods serving`;
    $("pulse-state").previousElementSibling.classList.toggle("bad", ready < 3);
    $("rps-now").textContent = Math.round(se.rps[n - 1]);
    $("served").textContent = served ? `${served.toLocaleString("en-US")} served` + (failedSeen ? `, ${failedSeen} failed` : "") : "last 60 s";
  }

  // "updated N s ago": ticks between samples, resets when a new sample lands
  setInterval(() => { const t = data.state.series.t.at(-1); if (t) $("ago").textContent = `updated ${Math.max(0, Math.round((Date.now() - t) / 1000))} s ago`; }, 500);

  function render(s) {
    renderPulse(s);
    renderSlots(s); renderSteps(s); trackKube(s); renderRuns(s);
    if (s.offline && !s.incidents.length) setHTML($("status"), "The live cluster API is not answering right now. It may be switched off.");
    const se = s.series, last = (a) => a.at(-1);
    const ready = s.pods.filter((p) => p.phase === "ready").length;
    $("replicas").textContent = `${ready}/3`; $("replicas").className = ready < 3 ? "bad" : "";
    $("o-rps").textContent = last(se.rps).toFixed(0);
    $("o-p95").textContent = `${last(se.p95).toFixed(0)} ms`;
    $("o-err").textContent = `${last(se.err).toFixed(1)} %`;
    chart("c-rps", se.rps, { max: 60, ticks: [0, 20, 40, 60], fmt: (v) => v.toFixed(0) + "/s", annotate: false });
    chart("c-p95", se.p95, { max: 240, ticks: [0, 80, 160, 240], fmt: (v) => v.toFixed(0) + "ms" });
    chart("c-err", se.err, { max: 10, ticks: [0, 5, 10], fmt: (v) => v.toFixed(0) + "%", annotate: false, color: se.err.at(-1) > 1 ? C("--hot") : C("--ink") });
    const left = data.cooldownLeft(), b = $("break");
    b.classList.toggle("cool", left > 0);
    const replayLabel = s.graceful ? "Replay the graceful run" : "Replay the abrupt run";
    $("break-label").textContent = left > 0 ? (MODE === "replay" ? `Replaying, ${left}s` : `Next kill in ${left}s`) : MODE === "replay" ? "Kill a pod" : "Kill a random pod";
    $("break-sub").textContent = MODE === "replay" && left === 0 ? replayLabel.replace("Replay the", REC ? "Replays the recorded" : "Plays the") : "";
    $("fill").style.width = left > 0 ? `${(left / (MODE === "replay" ? 7 : 20)) * 100}%` : "0";
    requestAnimationFrame(wire);
  }
  async function doKill(name) {
    if (data.cooldownLeft() > 0) return;
    const r = await (name ? data.killPod(name) : data.kill());
    if (!r.ok && r.reason === "offline") $("status").textContent = "The live cluster is not reachable right now.";
    if (!r.ok && r.reason === "last-pod") $("status").textContent = "Only one pod is serving right now. Let it recover first.";
  }
  $("break").onclick = () => doKill();
  const openDemo = (e) => { e && e.preventDefault(); $("demo").showModal(); };
  $("demo-open").onclick = openDemo; $("contact-open").onclick = openDemo;
  $("demo-close").onclick = () => $("demo").close();
  $("demo-copy").onclick = async () => { try { await navigator.clipboard.writeText(EMAIL); $("demo-copy").textContent = "Copied"; } catch { $("demo-copy").textContent = EMAIL; } };
  renderPipeline(data.state);
  data.subscribe((s) => { render(s); if (s.pipeline.length && !$("route").childElementCount) renderPipeline(s); });
  setInterval(() => render(data.state), 250);
  addEventListener("resize", () => { render(data.state); });
  requestAnimationFrame(frame);
