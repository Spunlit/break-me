# Security

## Reporting a problem

Please do not open a public issue for a security problem. Use GitHub's private reporting instead: **Security → Report a vulnerability** on this repository. I will reply as soon as I can.

## What is in scope

- The public site on GitHub Pages (static files only, no server).
- The code in this repository: the site, and later the Go API and the cluster manifests.

The `live` mode runs only on a local cluster and is never exposed to the internet.

## How the project keeps itself safe

- No secrets in git. Real contact values live in an ignored `.env`; CI scans the full history with gitleaks before every deploy.
- Dependabot keeps npm packages and GitHub Actions up to date.
- The Pages workflow runs with read-only repository access; only the deploy job may publish.
- The site sends a Content-Security-Policy and loads nothing from third parties.
