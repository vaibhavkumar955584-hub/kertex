# Kertex Overnight Report

- **Branch:** `overnight` (`main` untouched, no force-push, no production deploy, no production DB accessed)
- **Start:** `2026-12-27 01:26:45 +05:30`
- **Finished:** `2026-12-27 01:31:30 +05:30`

## Done with Proof

| Item | Proof |
|---|---|
| **P2 Fix & Retry (API + UI)** | `POST /api/deployments/{id}/apply-fix-and-retry` (allowlist `output_dir`, `root_dir`, `build_cmd`, `node_version`; rejects unknown keys / `..` / leading `/` with `400 INVALID_FIX_SETTING`; owner-scoped `404`; suspend `403`; concurrency `429`) + inline **Confirm & Redeploy** bar in `ErrorExplainerCard.tsx`. Tested in `OvernightFeaturesTest` (5/5). |
| **P3 Readiness Score (0–100)** | `ReadinessScore.java` & `ReadinessScorer.java` (`ReadinessScorerTest`: 5/5) + `GET /api/deployments/{id}/readiness` + `src/lib/readiness.ts` + `ReadinessScoreCard.tsx` showing every lost point with reason and fix hint. |
| **P4 Compare Failed vs Last Green** | `DeploymentComparison.java` & `DeploymentComparator.java` (`DeploymentComparatorTest`: 4/4) + `GET /api/deployments/{id}/compare` + `DeploymentCompareCard.tsx` showing commit delta, config changes, and new warnings (or empty state when no prior `READY` exists). |
| **P5 Demo Script & Deploy Guide** | `DEMO_SCRIPT.md` (timed 3-minute hackathon pitch + offline fallback) and `DEPLOY.md` (Ubuntu VPS, domains, env var names only, backup/restore/rollback, plus \$0 Vercel + Neon + GitHub Actions option). |
| **Full Java Reactor** | `mvn test` → **103/103 passed, 0 failures, 0 errors, 0 skipped** (`common`: 30, `worker`: 27, `api`: 36, `cli`: 10) in `24.315 s`. |
| **Dashboard Build** | `npx tsc --noEmit && npm run build` → **exit 0** (compiled in `8.4 s`, all 12 static + dynamic routes). |

## Partial
- **Live Redis Streams integration:** Queue contract, API producer, reconciler, and worker daemon are all unit-tested with fakes; not yet run against a live Redis instance.
- **GitHub/Google OAuth on Vercel:** Google OAuth route is live (`HTTP 307` → `accounts.google.com`); awaiting final redirect URI confirmation in Google Cloud Console for end-to-end sign-in completion.

## Blocked
- **P1-1 — Real Docker build of an unbuilt Vite repo opened in a browser:** Docker Desktop daemon is offline on this Windows host (`open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.`). No fake success recorded.

## Unverified
- End-to-end Ubuntu VPS deployment (`infra/docker-compose.yml` + real `iptables` `DOCKER-USER` rules + live Caddy wildcard TLS).
- Live PostgreSQL backup (`backup-db.sh`) and restore (`restore-db.sh`) drill against a real Postgres 16 container.
- Opening a draft PR via CLI (`gh` CLI is not installed on this host — open it with one click on GitHub after pushing `overnight`).

## Open Security Risks
1. **Vercel Next.js preview API remains separate from Spring Boot `api/`:** Single-workspace browsing still exists for unauthenticated users (mutations past the 1st project are gated by `GITHUB_LOGIN_REQUIRED` `401`). Full multi-user isolation with CSRF + rate limiting lives in Spring Boot `api/`.
2. **In-memory rate limiter (`RateLimitFilter.java`):** Works for a single API instance; move to Redis before horizontal scaling.
3. **Hostile container egress rules:** `infra/scripts/vps-setup.sh` applies `DOCKER-USER` DROP rules for RFC1918 + `169.254.169.254`, but these must be verified live on Ubuntu once deployed.

## Decisions Made
- **Kept `main` and production completely untouched** (all work strictly on `overnight`).
- **Did not mock Docker builds:** Marked P1-1 `BLOCKED` rather than faking build output.
- **Strict allowlist on `apply-fix-and-retry`:** Only 4 safe build settings can be changed; path traversal (`..`, leading `/`, null bytes) returns `400 INVALID_FIX_SETTING`.
- **Two-way readiness/compare parity:** Same deterministic logic implemented in both Java (`common/`) and TypeScript (`dashboard/src/lib/readiness.ts`) so the hackathon demo works smoothly everywhere.

## Your Next 5 Steps
1. Open the draft PR from `overnight` → `main` on GitHub: `https://github.com/vaibhavkumar955584-hub/kertex/compare/main...overnight`
2. Fix the exact Google Cloud Console redirect URI (`https://kertex.vercel.app/api/auth/google/callback`, no trailing `/`) to complete live Google Sign-In.
3. Review `overnight` UI changes (`ReadinessScoreCard`, `DeploymentCompareCard`, **Confirm & Redeploy** bar) and merge when happy.
4. Practice the 3-minute pitch in `DEMO_SCRIPT.md` using `tinyproject` (green) and `leetcamp` (`NEXT_EXPORT_MISSING`).
5. When ready for real Docker container builds at \$0, pick **GitHub Actions → Cloudflare/GitHub Pages** or **Oracle Cloud Always Free** (see `DEPLOY.md`).
