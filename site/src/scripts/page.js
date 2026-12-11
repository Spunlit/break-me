import { source as data } from "./data/index.js";

const $ = (id) => document.getElementById(id);
const all = (selector) => [...document.querySelectorAll(selector)];
const put = (el, value) => {
  if (el.textContent !== value) el.textContent = value;
};
const elapsed = (inc) => (Math.max(0, (inc.t1 ?? Date.now()) - inc.t0) / 1000).toFixed(2);
const readyPods = (s) => s.pods.filter((p) => p.phase === "ready");
const modeName = (graceful) => graceful ? "Graceful" : "Abrupt";
const machines = all(".machine");
const cables = all(".cable");
const lamps = all(".slots i");
const modeButtons = all("[data-g]");
const css = getComputedStyle(document.documentElement);
const color = (name) => css.getPropertyValue(name).trim();

let pending = false;
let retryUntil = 0;
let previousRun;
let clockTimer;
let selected = null;

function tickClock() {
  const run = data.state.incidents.at(-1);
  if (!run || (data.state.offline && !run.t1)) return;
  const time = elapsed(run);
  put($("watch"), time + "s");
  put($("clock"), time);
}

function updateControls() {
  const s = data.state;
  const run = s.incidents.at(-1);
  const running = !!run && !run.t1;
  const wait = Math.max(data.cooldownLeft(), Math.ceil((retryUntil - Date.now()) / 1000));
  const blocked = s.offline || running || pending || wait > 0 || readyPods(s).length <= 1;
  $("break").setAttribute("aria-disabled", !!blocked);
  const count = stages.filter(([reason]) => run?.steps?.some((event) => event.reason === reason)).length;
  const progress = count ? `Step ${count} / ${stages.length}` : "Recovering";
  put($("break-label"), s.offline ? "Offline" : running ? progress :
    pending ? "Sending…" : wait ? `Wait ${wait}s` : run ? "Kill again" : "Kill a pod");
  $("fill").style.transform = `scaleX(${running ? count / stages.length : 0})`;
  modeButtons.forEach((button) => button.disabled = pending || running);
  for (const button of all("#targets button")) button.disabled = blocked;
}

async function kill(name) {
  updateControls();
  if ($("break").getAttribute("aria-disabled") === "true") return;
  pending = true;
  put($("error"), "");
  updateControls();
  try {
    const result = await (name ? data.killPod(name) : data.kill());
    if (result.retryAfter) retryUntil = Date.now() + result.retryAfter * 1000;
    if (!result.ok && !result.retryAfter) {
      put($("error"), result.reason === "last-pod"
        ? "Only one pod is serving. Wait for a replacement."
        : "The cluster did not accept this request. Try again later.");
    }
  } finally {
    pending = false;
    updateControls();
  }
}
$("break").onclick = () => kill();
modeButtons.forEach((button) => {
  button.onclick = () => data.setGraceful(button.dataset.g === "1");
});
data.setGraceful(new URLSearchParams(location.search).has("graceful"));

function renderHero(s, run) {
  const ready = readyPods(s).length;
  const running = run && !run.t1;
  const phase = s.offline ? "offline" : running ? "running" : run ? "done" : "idle";
  $("stage").dataset.phase = phase;
  $("title").classList.toggle("sr", phase === "running" || phase === "done");
  $("watch").hidden = phase === "idle" || phase === "offline";
  for (const b of modeButtons) b.setAttribute("aria-pressed", s.graceful === (b.dataset.g === "1"));
  put($("exp-note"), s.graceful ? "Drain open requests before exiting." : "Stop immediately, even with requests in flight.");
  let heading = "Kubernetes playground";
  let story = s.graceful
    ? "Let the pod finish open requests before it exits. Will any traffic be lost?"
    : "Three pods share the traffic. Kill one and watch Kubernetes bring it back.";
  if (s.offline) {
    story = "The live cluster is unreachable. Waiting for the API to reconnect.";
  } else if (running) {
    const started = run.steps?.some((step) => step.reason === "Started");
    const scheduled = run.steps?.some((step) => step.reason === "Scheduled");
    heading = started ? "Checking readiness" : scheduled ? "Replacement scheduled"
      : run.graceful ? "Draining pod" : "Pod down";
    story = started
      ? `${ready} pods are serving traffic while the new pod waits for its health check.`
      : run.graceful ? "The old pod is finishing open requests while Kubernetes starts a replacement."
      : "One pod is down. Kubernetes is bringing up a replacement.";
  } else if (run) {
    heading = `Recovered · ${modeName(run.graceful)} shutdown`;
    const impact = run.requests != null && run.failed != null
      ? `${run.failed} of ${run.requests} requests failed.` : "The replacement is ready.";
    const next = s.graceful !== run.graceful
      ? `Next run · ${modeName(s.graceful)} shutdown.`
      : `Try ${modeName(!s.graceful)} to compare.`;
    story = `${impact} ${next}`;
  } else if (ready <= 1) {
    story = "Waiting for more pods. The last serving pod is protected.";
  }
  put($("kicker"), heading);
  put($("status"), story);
  put($("announcement"), phase === "done" ? `Recovered in ${elapsed(run)} seconds. ${story}` : story);
  put($("health"), s.offline ? "Offline" : ready === 3 ? "Healthy" : running ? "Recovering" : "Degraded");
  $("stage").classList.toggle("degraded", ready !== 3 || !!s.offline);
  put($("replicas"), s.offline ? "–" : `${ready} / 3`);
  lamps.forEach((lamp, i) => lamp.classList.toggle("lit", !s.offline && i < ready));
  updateControls();
  tickClock();
  if (running && !clockTimer) clockTimer = setInterval(tickClock, 33);
  if (!running && clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
}

const age = (since) => {
  if (!since) return "–";
  const seconds = Math.max(0, Math.floor((Date.now() - since) / 1000));
  if (seconds < 60) return seconds + "s";
  return seconds < 3600 ? Math.floor(seconds / 60) + "m" : Math.floor(seconds / 3600) + "h";
};

let inspected;
function showPods(pods) {
  const box = $("pod-data");
  if (data.state.offline || !pods.length) {
    put(box, "No pod data available.");
    return;
  }
  box.replaceChildren(...pods.map((pod) => {
    const row = document.createElement("div");
    const name = document.createElement("b");
    name.textContent = pod.name;
    row.append(name, `${pod.node} · ${pod.phase} · age ${age(pod.since)} · ${pod.restarts ?? 0} restarts`);
    return row;
  }));
}
machines.forEach((machine, i) => {
  machine.onclick = () => {
    inspected = i;
    put($("pod-title"), `Pod 0${i + 1}`);
    renderCluster(data.state, data.state.incidents.at(-1));
    $("inspect").showModal();
  };
  machine.onkeydown = (event) => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      machine.onclick();
    }
  };
});
$("inspect-close").onclick = () => $("inspect").close();
$("inspect").onclose = () => { inspected = undefined; };

// Keep each pod in its bay even if live polls change order or several pods
// share a node. A draining pod and its replacement can overlap in one bay.
let occupants = [];
function arrangePods(pods, run) {
  const bays = machines.map(() => []);
  const pending = [];
  for (const pod of pods) {
    const previous = occupants.findIndex((slot) => slot.includes(pod.name));
    if (previous < 0) pending.push(pod);
    else bays[previous].push(pod);
  }
  for (const pod of pending) {
    const other = pod.name === run?.replacement ? run.pod : pod.name === run?.pod ? run.replacement : null;
    const pair = other && bays.find((slot) => slot.some((p) => p.name === other));
    const previous = other ? occupants.findIndex((slot) => slot.includes(other)) : -1;
    const bay = pair || bays[previous] || bays.find((slot) => !slot.length);
    bay?.push(pod);
  }
  occupants = bays.map((bay) => bay.map((p) => p.name));
  return bays;
}
function renderCluster(s, run) {
  const bays = arrangePods(s.pods, run);
  machines.forEach((machine, index) => {
    const pods = bays[index];
    if (inspected === index) showPods(pods);
    const dying = pods.find((p) => p.phase === "terminating");
    const fresh = pods.find((p) => p.phase !== "terminating");
    const cut = dying && !run?.graceful && Date.now() - (dying.killedAt ?? run?.t0) < 1100;
    const phase = s.offline ? "offline" : cut ? "down" : fresh?.phase === "ready" ? "ready"
      : fresh ? "starting" : dying && run?.graceful ? "draining" : "down";
    const label = { ready: "Running", down: "Down", draining: "Draining",
      starting: dying && run?.graceful ? "Draining" : "Starting", offline: "Offline" };
    machine.dataset.state = phase;
    machine.setAttribute("aria-label", `Inspect pod 0${index + 1}, ${label[phase]}`);
    machine.classList.toggle("restored", !!run?.t1 && fresh?.name === run.replacement);
    cables[index].dataset.state = phase;
    put(machine.querySelector(".tag text"), label[phase]);
  });
  if ($("targets")) {
    const names = readyPods(s).map((p) => p.name);
    const buttons = all("#targets button");
    if (buttons.length === names.length && buttons.every((b, i) => b.dataset.pod === names[i])) return;
    $("targets").replaceChildren(...names.map((name) => {
      const button = document.createElement("button");
      button.dataset.pod = name;
      button.textContent = `Kill ${name}`;
      button.onclick = () => kill(name);
      return button;
    }));
  }
}

const stages = [
  ["Killing", "Stop the pod", "Kubelet", "The app exits as soon as it gets the termination signal. Routers can still send requests to the old address while they catch up. Those requests fail."],
  ["SuccessfulCreate", "Create a replacement", "ReplicaSet controller", "The deployment calls for three copies. When one stops, the controller creates a new pod in the Kubernetes API. It still needs somewhere to run."],
  ["Scheduled", "Pick a node", "Scheduler", "Kubernetes picks a machine with enough available resources and assigns the replacement pod to it."],
  ["Pulled", "Get the image", "Kubelet", "The node needs the container image. If it already has a cached copy, it can skip the download."],
  ["Created", "Build the container", "Container runtime", "The runtime creates the container from the image and applies its configuration, mounts and resource limits."],
  ["Started", "Start the process", "Kubelet and container runtime", "The app is running. Kubernetes waits for its readiness check before sending it any traffic."],
  ["Ready=True", "Resume traffic", "Readiness probe", "Once the health check passes, the Service can route requests to the replacement. This change in pod condition stops the clock."],
];
const rows = stages.map(([, title], i) => {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.innerHTML = `<span>0${i + 1}</span>${title}<time></time>`;
  button.onclick = () => {
    selected = selected === i ? null : i;
    renderTrace(data.state.incidents.at(-1));
  };
  li.append(button);
  $("steps").append(li);
  return button;
});
$("follow").onclick = () => {
  selected = null;
  renderTrace(data.state.incidents.at(-1));
  rows.find((b) => b.getAttribute("aria-pressed") === "true").focus({ preventScroll: true });
};
function renderTrace(run) {
  const events = run?.steps || [];
  const current = stages.findLastIndex(([reason]) => events.some((e) => e.reason === reason));
  const index = selected ?? Math.max(current, 0);
  rows.forEach((button, i) => {
    const event = events.find((e) => e.reason === stages[i][0]);
    button.setAttribute("aria-pressed", i === index);
    button.classList.toggle("complete", !!event);
    put(button.lastElementChild, event ? `+${((event.at - run.t0) / 1000).toFixed(2)}s` : "—");
  });
  const [reason, , actor, text] = stages[index];
  const event = events.find((e) => e.reason === reason);
  put($("step-count"), `Step 0${index + 1} / 07 · ${reason}`);
  put($("actor"), actor);
  put($("detail"), !index && (run?.graceful ?? data.state.graceful)
    ? "A preStop delay gives routers time to remove the pod from traffic. The app can finish open requests before it exits."
    : text);
  put($("event"), event ? `${event.object}  →  ${event.message}` : "Waiting for this step");
  $("follow").hidden = selected === null;
}

let lastCompleted;
function renderRuns(s) {
  const runs = s.incidents.filter((run) => run.t1).slice(-4).reverse();
  if (runs[0]?.t0 === lastCompleted) return;
  lastCompleted = runs[0]?.t0;
  $("runs").hidden = !runs.length;
  const body = $("runs").tBodies[0];
  body.replaceChildren();
  for (const run of runs) {
    const row = body.insertRow();
    const values = [`#${s.incidents.indexOf(run) + 1}`, modeName(run.graceful), elapsed(run) + "s", run.requests, run.failed];
    for (const value of values) row.insertCell().textContent = value ?? "–";
    if (run.failed) row.lastElementChild.className = "bad";
  }
}

// Reconstruct kubectl --watch output locally from the same state changes.
const seen = new Map();
let lines = [];
function renderTerminal(s) {
  const previousLength = lines.length;
  for (const pod of s.pods) {
    const dying = pod.phase === "terminating";
    const ready = pod.phase === "ready";
    const status = dying ? "Terminating" : ready ? "Running" : pod.container || "Pending";
    const key = status + ready;
    if (seen.get(pod.name) === key) continue;
    seen.set(pod.name, key);
    lines.push([pod.name, ready ? "1/1" : "0/1", status, pod.restarts ?? 0, age(pod.since)]);
  }
  if (previousLength === lines.length) return;
  lines = lines.slice(-15);
  const fields = ["Name", "Ready", "Status", "Restarts", "Age"];
  $("kubectl").replaceChildren(...[fields, ...lines].map((values) => {
    const row = document.createElement("div");
    values.forEach((value, i) => {
      const field = document.createElement("span");
      field.dataset.field = fields[i];
      field.textContent = value;
      row.append(field);
    });
    return row;
  }));
}
for (const button of all("[data-view]")) {
  button.onclick = () => {
    for (const option of all("[data-view]")) {
      option.setAttribute("aria-pressed", option === button);
      $(option.dataset.view).hidden = option !== button;
    }
  };
}

function renderCharts(s) {
  const { t, rps, err, p95 } = s.series;
  const samples = rps.slice(-60);
  const low = Math.min(...samples);
  const span = Math.max(1, Math.max(...samples) - low);
  const line = samples.map((v, i) => `${i ? "L" : "M"}${i * 139 / 59},${31 - (v - low) * 26 / span}`).join("");
  $("monitor").querySelector("path").setAttribute("d", s.offline ? "" : line);
  put($("rps-now"), s.offline ? "–" : Math.round(rps.at(-1)).toString());
  function chart(id, values, max, unit, digits = 0) {
    const svg = $("c-" + id);
    put($("o-" + id), s.offline ? "–" : values.at(-1).toFixed(digits) + unit);
    if (s.offline) { svg.replaceChildren(); return; }
    if (svg.dataset.hover) return;
    const ceiling = Math.max(max, Math.ceil(Math.max(...values) / 3) * 3);
    window.Chart.line(svg, {
      t, v: values, max: ceiling, ticks: [0, ceiling / 3, ceiling * 2 / 3, ceiling],
      fmt: (v) => v.toFixed(digits) + unit, annotate: id === "p95",
      incidents: s.incidents, color: color(id === "err" && values.some(Boolean) ? "--hot" : "--ink"),
      ink: color("--ink"), grid: color("--rule"), muted: color("--soft"), alarm: color("--hot"),
      spanFill: "rgba(255,95,40,.12)", bg: color("--paper"), font: "JetBrains Mono",
      height: 156, fontSize: 11, left: 46, top: 26,
    });
  }
  chart("rps", rps, 60, "/s");
  chart("p95", p95, 120, "ms");
  chart("err", err, 15, "%", 1);
}

let pipelineKey;
let commit;
function renderPipeline(pipeline) {
  const key = JSON.stringify(pipeline);
  if (key === pipelineKey) return;
  pipelineKey = key;
  if (!pipeline.length) {
    put($("history"), "Waiting for deployment data.");
    $("route").replaceChildren();
    return;
  }
  const show = (deploy) => {
    commit = deploy.sha;
    all("#history button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.sha === commit));
    $("route").replaceChildren(...deploy.stages.map((stage) => {
      const li = document.createElement("li");
      li.dataset.state = stage.status;
      const name = document.createElement("b");
      name.textContent = stage.name;
      const result = { ok: "Passed", fail: "Failed", skip: "Skipped" }[stage.status] ?? stage.status;
      li.append(name, `${result}${stage.detail ? " · " + stage.detail : ""}`);
      return li;
    }));
  };
  $("history").replaceChildren(...pipeline.map((deploy) => {
    const b = document.createElement("button");
    b.dataset.sha = deploy.sha;
    b.innerHTML = "<b></b><span></span><small></small>";
    put(b.firstChild, deploy.msg);
    put(b.children[1], `${deploy.sha} · ${deploy.ago}`);
    put(b.lastChild, deploy.result === "live" ? "Shipped" : "Blocked");
    b.classList.toggle("blocked", deploy.result === "blocked");
    b.onclick = () => show(deploy);
    return b;
  }));
  show(pipeline.find((d) => d.sha === commit) || pipeline[0]);
}

function openContact() { $("demo").showModal(); }
$("demo-open").onclick = openContact;
$("contact-open").onclick = openContact;
$("demo-close").onclick = () => $("demo").close();
$("demo-copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(document.body.dataset.email);
    put($("demo-copy"), "Copied");
  } catch {
    put($("demo-copy"), "Select the address to copy");
  }
};

data.subscribe((s) => {
  const run = s.incidents.at(-1);
  if (previousRun !== run?.t0) selected = null;
  previousRun = run?.t0;
  renderCluster(s, run);
  renderHero(s, run);
  renderTrace(run);
  renderTerminal(s);
  renderRuns(s);
  renderCharts(s);
  renderPipeline(s.pipeline);
});
addEventListener("resize", () => renderCharts(data.state));
