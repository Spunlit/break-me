# Break me

A portfolio site whose insides are open. It shows the small Kubernetes cluster behind it: live traffic, the deploy pipeline, and a **Kill a pod** button. Press it and watch the system notice, reschedule and recover, step by step, with the recovery time on a stopwatch.

**[Open the site →](https://spunlit.github.io/break-me/)**

![First screen: "Break me." with three pods wired to the cluster, a Kill a pod button and a live status strip](docs/hero.png)

## Two modes, one switch

| Mode | Where | What the button does |
|---|---|---|
| `replay` | GitHub Pages, no server | Plays back a run recorded on the real cluster |
| `live` | Local k3d cluster | Really deletes a pod through the Go API |

Every chart and feed reads from one data-source module (`site/src/scripts/data/`); `PUBLIC_MODE` picks which. The replay is meant to be honest: a script records it from the live cluster, and it is never edited by hand. Until that recording exists, the page says plainly that the run is simulated.

## Status

Built so far:

- Static site (Astro): three drawn pods you can kill, the headline that turns into a stopwatch, the rebuild sequence, the recovery log and the deploy feed.
- The data-source switch between `replay` and `live`.
- Deploys to GitHub Pages from `main` after a secrets scan.

Next:

- Go API (`/healthz`, Prometheus `/metrics`, the scoped chaos endpoint).
- Local cluster with k3d and Helm, a 3-replica victim app with probes.
- Prometheus and Grafana; CI with tests, image build, Trivy and gitleaks; Argo CD (GitOps) from `deploy/`.
- The recorder that captures a real run for the replay.

## Security by design

The chaos endpoint is the interesting attack surface, so it is boxed in:

- Its own ServiceAccount with a Role that allows only `list` and `delete` on pods in namespace `victim` with label `app=victim`. Nothing cluster-wide.
- A shared cooldown between kills, and it refuses to kill the last ready pod.
- Metrics come only from an allowlist of named queries; raw PromQL from the browser is never accepted.

The public site itself:

- Is static and has no forms, cookies, trackers or third-party scripts.
- Ships a Content-Security-Policy that allows code, styles and fonts only from this site.
- Keeps no secrets in git: only `site/.env.example`.

See [SECURITY.md](SECURITY.md) for how to report a problem.

## Run it locally

```sh
cd site
npm ci
npm run dev        # http://localhost:4321
```

Copy `site/.env.example` to `site/.env` to set your own name and contact links; without it the build uses placeholders.

## Layout

```
site/      Astro site (static)
api/       Go API                      (next)
deploy/    manifests and Helm values   (next)
scripts/   cluster up/down, recorder   (next)
```
