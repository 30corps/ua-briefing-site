# AGENTS.md — ua-briefing-site (public)

Instructions for coding agents (Codex, Claude) working in this repo.

## Project
Public archive and website of the 30corps Ukrainian news briefing.
- Site: https://30corps.github.io/ua-briefing-site/ (GitHub Pages).
- Briefings are written by the private sibling repo `../ua-briefing` (`30corps/ua-briefing`); its `docs/implementation-plan.md` is the full plan.

## Hard rules
- This repo is PUBLIC. Never add prompts, source lists, pipeline code, secrets or internal team information here.
- Git: commits and pushes only as GitHub user `panas259` (author `panas259 <322727243+panas259@users.noreply.github.com>`, set in this repo's local git config), over HTTPS with the VS Code / macOS keychain sign-in. Never use the `skoptev` account or the personal email, never change global git config. This repo is public: a wrong author email would be published.
- The whole site interface is Ukrainian: menus, dates, search, empty states.
- `briefings/*.md` are written by the pipeline; do not edit them by hand except to fix formatting on request.

## Planned layout
- `briefings/` — one `.md` per edition (`YYYY-MM-DD-am.md` / `YYYY-MM-DD-pm.md`) with front matter (date, edition, war day, open stories — the last not rendered)
- `site/` — Astro static site: home = latest briefing, archive by date, one page per briefing, Pagefind search
- `.github/workflows/pages.yml` — build and publish on every push to `main`
