# Kertex Overnight Backlog

## P0 — Security
- [x] **P0-1: Owner checks, CSRF, rate limits, cookie auth, and raw proxy sandbox** *(verified on `api/` via `Phase1SecurityTest`, `OvernightFeaturesTest`, and `PromotionGateApiTest` cross-user 404s)*
- [x] **P0-2: Path traversal & symlink protection** *(verified via `SafeZipValidatorTest`, `WorkerUnitTest`, `SecurityHardeningTest`, and `OvernightFeaturesTest` `..` attack)*
- [x] **P0-3: Hardened GitHub OAuth callback (`7da1707`) with verified email account linking**

## P1 — Real Java Builds & Proven Launch MVP
- [x] **Phase 1: Auto-show GitHub account repos on `/new`** *(directly below repo input, outside `showAdvanced`, with search/filter/loading/empty/error states and `429 GITHUB_RATE_LIMIT` in `/api/repos`)*
- [~] **Phase 2: Unbuilt Vite repo built in Docker & opened in browser** — **BLOCKED** (Docker daemon offline on this host: `open //./pipe/dockerDesktopLinuxEngine` not found)
- [x] **Phase 3: Proven Launch Browser Verification & Promotion Gate** *(`BrowserCheckResult`, `PromotionGate`, `PromotionGateTest` in `common/`; `infra/browser-check/check.mjs`, `BrowserCheckRunner` + `BrowserCheckRunnerTest` in `worker/`; `PromotionService`, `POST /api/deployments/{id}/verify`, `POST /api/deployments/{id}/promote`, `PromotionGateApiTest` in `api/`)*
- [x] **Phase 4: Headline ErrorExplainer rules (`WRONG_BASE_PATH`, `BLANK_PAGE`) + Launch Report UI** *(`src/lib/launch-report.ts` + `LaunchReportCard.tsx` wired on `/deployments/[id]`)*
- [x] **Phase 5: `kertex` CLI audit & expansion** *(`check` via `LocalPreDeployChecker`, `deploy --prod`, `explain` plain-text diagnosis formatter, lost-network/timeout hardening + tests)*
- [x] **Phase 6: Final reactor verification (`#124`)** — `139/139` Maven tests passed (`BUILD SUCCESS`, `26.354 s`), `node --check` exit `0`, dashboard `tsc` + `next build` exit `0`, secret scan `0` production hits

## P2 — Fix and Retry
- [x] **P2-1: `POST /api/deployments/{id}/apply-fix-and-retry` (`api/` + tests)**
- [x] **P2-2: Fix-and-Retry Confirm & Redeploy UI (`dashboard/`)**

## P3 — Readiness Score
- [x] **P3-1: `ReadinessScorer` (`common/` + `api/` + unit tests)**
- [x] **P3-2: `ReadinessScoreCard` (`dashboard/`)**

## P4 — Compare Failed Deploy vs Last Successful
- [x] **P4-1: `DeploymentComparator` (`common/` + `api/` + unit tests)**
- [x] **P4-2: `DeploymentCompareCard` (`dashboard/`)**

## P5 — Polish, Demo Script & Wrap Up
- [x] **P5-1: `DEMO_SCRIPT.md`**
- [x] **P5-2: `DEPLOY.md`**
- [x] **P5-3: `OVERNIGHT_REPORT.md`**
- [x] **P5-4: Full `mvn test`, `tsc` + `next build`, secret scan, push `overnight` branch**
