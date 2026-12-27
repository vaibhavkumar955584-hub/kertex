# Kertex Overnight Report

- **Branch:** `overnight` (`main` untouched, no force-push, no production deploy, no production DB accessed)
- **Initial Run:** `2026-12-27 01:26:45 +05:30` → `2026-12-27 01:31:30 +05:30`
- **Proven Launch MVP Update:** `2026-12-27 12:08:31 +05:30`

## Done with Proof

| Item | Proof |
|---|---|
| **P2 Fix & Retry (API + UI)** | `POST /api/deployments/{id}/apply-fix-and-retry` (allowlist `output_dir`, `root_dir`, `build_cmd`, `node_version`; rejects unknown keys / `..` / leading `/` with `400 INVALID_FIX_SETTING`; owner-scoped `404`; suspend `403`; concurrency `429`) + inline **Confirm & Redeploy** bar in `ErrorExplainerCard.tsx`. Tested in `OvernightFeaturesTest` (5/5). |
| **P3 Readiness Score (0–100)** | `ReadinessScore.java` & `ReadinessScorer.java` (`ReadinessScorerTest`: 5/5) + `GET /api/deployments/{id}/readiness` + `src/lib/readiness.ts` + `ReadinessScoreCard.tsx` showing every lost point with reason and fix hint. |
| **P4 Compare Failed vs Last Green** | `DeploymentComparison.java` & `DeploymentComparator.java` (`DeploymentComparatorTest`: 4/4) + `GET /api/deployments/{id}/compare` + `DeploymentCompareCard.tsx` showing commit delta, config changes, and new warnings (or empty state when no prior `READY` exists). |
| **P5 Demo Script & Deploy Guide** | `DEMO_SCRIPT.md` (timed 3-minute hackathon pitch + offline fallback) and `DEPLOY.md` (Ubuntu VPS, domains, env var names only, backup/restore/rollback, plus $0 Vercel + Neon + GitHub Actions option). |
| **Proven Launch Phase 1 — GitHub Repo Auto-Picker & OAuth** | `/new` fetches `/api/me` + `/api/repos` on mount and renders the repo picker grid **directly below the repo input (outside `showAdvanced`)** with search/filter, loading skeleton, empty state, and error alert; `/api/repos` returns `429 GITHUB_RATE_LIMIT` cleanly. Hardened GitHub OAuth callback (`7da1707`) links verified emails safely. |
| **Proven Launch Phase 3 — Browser Verification & Promotion Gate** | `BrowserCheckResult`, `PromotionGate`, and `PromotionGateTest` (`common/`). Standalone Playwright script `infra/browser-check/check.mjs` (`node --check` exit `0`) + `BrowserCheckRunner` & `BrowserCheckRunnerTest` (4/4 in `worker/`, failing closed on empty/invalid/timeout/crash). `PromotionService`, `POST /api/deployments/{id}/verify`, `POST /api/deployments/{id}/promote`, and `PromotionGateApiTest` (4/4 in `api/`, owner `404`, `409` on blocked/stale/pinned, atomic switch when allowed). |
| **Proven Launch Phase 4 — Headline Rules & Launch Report UI** | All 5 headline failure rules verified in `ErrorExplainer` (including `WRONG_BASE_PATH` and `BLANK_PAGE`). Added `src/lib/launch-report.ts` + `LaunchReportCard.tsx` wired into `/deployments/[id]` honestly showing `Pass`/`Warn`/`Blocked`/`Pending` per stage. |
| **Proven Launch Phase 5 — `kertex` CLI Audit & Expansion** | Added `check` (`LocalPreDeployChecker`), `deploy --prod` (`?prod=true`), `explain` plain-text diagnosis formatter, and lost-network/timeout hardening (`--timeout` default `600s` on `login`). `mvn -pl cli -am test`: `kertex-cli` `15/15` (`KertexCliTest`: 7, `SafeZipperTest`: 6, `TokenStoreTest`: 2). |
| **Full Java Reactor (`#124`)** | `mvn test` → **`BUILD SUCCESS` in `26.354 s` — `139/139` passed, 0 failures, 0 errors, 0 skipped** (`common`: 53, `worker`: 31, `api`: 40, `cli`: 15). |
| **Dashboard Build** | `npx tsc --noEmit && npm run build` → **exit 0** (compiled in `6.3 s`, all 12 static + dynamic routes; `/new` = `6.83 kB`, `/deployments/[id]` = `13.5 kB`, shared JS `103 kB`). |

## Partial
- **Live Redis Streams integration:** Queue contract, API producer, reconciler, and worker daemon are all unit-tested with fakes; not yet run against a live Redis instance.
- **Google Sign-In on Vercel:** Working live per user confirmation (`2026-12-27`).
- **GitHub OAuth on Vercel:** Callback & account linking hardened (`7da1707`) and `/new` auto-picker complete; waiting on `GITHUB_APP_CLIENT_ID` & `GITHUB_APP_CLIENT_SECRET` in Vercel production env vars.
- **Playwright headless browser execution:** `infra/browser-check/check.mjs` syntax-checks cleanly and `BrowserCheckRunnerTest` exercises subprocess pass/crash/timeout handling, but live browser checks against a Docker-built Vite app remain unrun while Docker Desktop is offline.

## Blocked
- **Phase 2 / P1-1 — Real Docker build of an unbuilt Vite repo opened in a browser:** Docker CLI `29.6.2` (`desktop-linux` context) is installed, but the Docker Desktop daemon is **NOT running** (`open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.`). No fake success recorded.

## Unverified
- End-to-end Ubuntu VPS deployment (`infra/docker-compose.yml` + real `iptables` `DOCKER-USER` rules + live Caddy wildcard TLS).
- Live PostgreSQL backup (`backup-db.sh`) and restore (`restore-db.sh`) drill against a real Postgres 16 container.
- Opening a draft PR via CLI (`gh` CLI is not installed on this host — open it with one click on GitHub after pushing `overnight`).

## Open Security Risks
1. **Vercel Next.js preview API remains separate from Spring Boot `api/`:** Single-workspace browsing still exists for unauthenticated users (mutations past the 1st project are gated by `GITHUB_LOGIN_REQUIRED` `401`). Full multi-user isolation with CSRF + rate limiting lives in Spring Boot `api/`.
2. **In-memory rate limiter (`RateLimitFilter.java`) & in-memory `PromotionService` verification store:** Both work cleanly for a single API instance; persist verification results in Postgres and move rate limiting to Redis before horizontal scaling.
3. **Signed webhooks:** Webhook HMAC-SHA256 verification and idempotency are unit-tested (`Phase3GitHubFlowTest`); verify end-to-end delivery from GitHub against the VPS endpoint after cutover.
4. **Hostile container egress rules:** `infra/scripts/vps-setup.sh` applies `DOCKER-USER` DROP rules for RFC1918 + `169.254.169.254`, but these must be verified live on Ubuntu once deployed.

## Decisions Made
- **Kept `main` and production completely untouched** (all work strictly on `overnight`).
- **Did not mock Docker builds:** Marked Phase 2 / P1-1 `BLOCKED` rather than faking build output.
- **Fail-closed promotion gate:** `BrowserCheckRunner` and `PromotionService` block promotion (`409`) on blank pages, missing assets, JS errors, wrong base path, SPA refresh failure, checker error/timeout, stale `seq`, or pinned rollback — only non-blocking external API/font warnings allow promotion.
- **Zero schema churn for verification MVP:** `PromotionService` stores `BrowserCheckResult` in a thread-safe `ConcurrentHashMap<UUID, BrowserCheckResult>` so Flyway/H2 migrations remain stable until VPS persistence is finalized.
- **Strict allowlist on `apply-fix-and-retry`:** Only 4 safe build settings can be changed; path traversal (`..`, leading `/`, null bytes) returns `400 INVALID_FIX_SETTING`.

## Your Next 5 Steps
1. Open the draft PR from `overnight` → `main` on GitHub: `https://github.com/vaibhavkumar955584-hub/kertex/compare/main...overnight`
2. Add `GITHUB_APP_CLIENT_ID` and `GITHUB_APP_CLIENT_SECRET` in Vercel production env vars (callback `https://kertex.vercel.app/api/auth/github/callback`) so GitHub Sign-In + automatic repo listing work live.
3. Merge `overnight` → `main` after review to ship the Proven Launch MVP UI to `https://kertex.vercel.app`.
4. Start Docker Desktop on a host with Docker enabled and run a real unbuilt Vite repo build + live `infra/browser-check/check.mjs` run against the preview URL.
5. Practice the 3-minute pitch in `DEMO_SCRIPT.md` using `tinyproject` (green) and `leetcamp` (`NEXT_EXPORT_MISSING`).
