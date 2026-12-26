# Kertex — 3-Minute Hackathon Pitch & Live Demo Script

> **Tagline:** *"Deploy your frontend, and if it fails, understand why."*

## Pre-Demo Checklist (T–5 min)
- Open 3 tabs in Light mode:
  1. `https://kertex.vercel.app/` (Landing page)
  2. `https://kertex.vercel.app/projects` (showing `tinyproject` = `READY` and `leetcamp` = `FAILED`)
  3. A prepared Vite test repo URL ready to paste (or use `tinyproject` for redeploy)
- Keep a clean second browser window or terminal ready for the backup plan.
- Silence notifications and zoom browser to `110%` for projector readability.

---

## Timed Script (3:00 Total)

### 0:00 – 0:25 | Hook
> "Raise your hand if you've ever deployed a frontend, hit a wall of red terminal text, copied random StackOverflow commands, and still had no idea *why* it broke.
>
> That's why we built **Kertex** — *deploy your frontend, and if it fails, understand why.*"

### 0:25 – 0:50 | The Problem
> "Every hosting platform optimizes for happy-path deploys. When a student or indie dev pushes a Next.js app missing `output: 'export'`, commits a `.env`, or hits a Linux import case mismatch, they get a cryptic exit code 1.
>
> Kertex treats **failure diagnosis** as a first-class product feature — deterministic, instant, and secret-safe."

### 0:50 – 1:25 | Live Repo Deploy (`tinyproject`)
*(Switch to `/projects` → open `tinyproject` → trigger **Redeploy** or show live preview)*
> "Here's a real Vite + pnpm project (`tinyproject`). One click queues the build, detects the framework and package manager automatically, streams logs live over Server-Sent Events, and gives you a working HTTPS preview link.
>
> When the build succeeds, Kertex publishes atomically and records the exact commit, framework, and duration."

### 1:25 – 2:00 | Error Explainer, Fix & Retry, and AI-Agent Export (`leetcamp`)
*(Open `leetcamp` → latest `FAILED` deployment)*
> "Now look at what happens when a real build fails — no fake errors.
>
> Our deterministic 10-rule **Error Explainer** immediately catches `NEXT_EXPORT_MISSING`, points to the exact log line, and explains the issue in plain English.
>
> Two things happen next:
> 1. **Fix & Retry** — one click opens an inline confirmation bar showing the exact config change (`outputDir: dist → out`) before applying and redeploying.
> 2. **AI-Agent Fix Prompt** — click export to copy a structured Markdown or JSON prompt with **every secret automatically redacted**, ready to paste straight into Cursor, Claude, or Copilot."

### 2:00 – 2:30 | Readiness Score & Compare vs. Last Green Deploy
*(Scroll to `ReadinessScoreCard` and `DeploymentCompareCard`)*
> "We don't just diagnose failures after the fact.
>
> - **Readiness Score (0–100)** grades every deploy `A` through `F` with exact point deductions (`-25 pts`, `-15 pts`, etc.) and concrete fix hints.
> - **Compare vs. Last Green Deploy** shows exactly what changed since your last `READY` release: commit delta, config changes (`before → after`), and any newly introduced warnings."

### 2:30 – 2:50 | Architecture & Security Story
*(Show README architecture diagram or speak over the header)*
> "Under the hood, Kertex is built like a real production PaaS:
> - **Spring Boot 3 API** with zero Docker socket access, CSRF double-submit protection, rate limiting, and AES-256-GCM encrypted environment variables.
> - **Isolated Java Build Worker** over Redis Streams running ephemeral containers with `--cap-drop=ALL`, `--security-opt=no-new-privileges`, CPU/memory/PID caps, and an `iptables`-isolated build network blocking private IPs and cloud metadata (`169.254.169.254`).
> - **Caddy edge proxy** handling wildcard TLS and atomic zero-downtime swaps — plus a `kertex` CLI with safe zip-slip validation."

### 2:50 – 3:00 | Close
> "Self-hosted, transparent, and built for developers who actually want to learn from their builds.
>
> That's **Kertex** — *deploy your frontend, and if it fails, understand why.* Thank you!"

---

## Backup Plan (If Wi-Fi or GitHub Drops)
1. **Live deploy stalls / rate-limited**: Skip waiting on the live build — switch immediately to the already-completed `tinyproject` (`READY`) and `leetcamp` (`FAILED`) deployments in Postgres (or open pre-recorded screenshots/video).
2. **Database unreachable**: Walk through the unit-tested deterministic pipeline locally:
   ```bash
   mvn -B test
   ```
   Show `89/89` passing tests across `common`, `worker`, `api`, and `cli` (including `ErrorExplainerTenRulesTest`, `ReadinessScorerTest`, `DeploymentComparatorTest`, `Phase1SecurityTest`, and `Phase3GitHubFlowTest`).
3. **Demo repo question**: Note that the error-report endpoint returns deterministic Markdown/JSON with secret redaction — works completely offline once logs are captured.
