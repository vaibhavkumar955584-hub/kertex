# Kertex Overnight Backlog

## P0 — Security
- [x] **P0-1: Owner checks, CSRF, rate limits, cookie auth, and raw proxy sandbox** *(verified on `api/` via `Phase1SecurityTest`, `OvernightFeaturesTest` cross-user 404s)*
- [x] **P0-2: Path traversal & symlink protection** *(verified via `SafeZipValidatorTest`, `WorkerUnitTest`, `SecurityHardeningTest`, and `OvernightFeaturesTest` `..` attack)*

## P1 — Real Java Builds
- [~] **P1-1: Unbuilt Vite repo built in Docker & opened in browser** — **BLOCKED** (Docker daemon offline on this host)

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
