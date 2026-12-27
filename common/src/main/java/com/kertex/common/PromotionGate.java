package com.kertex.common;

/**
 * Pure deterministic promotion gate for the Proven Launch pipeline.
 * Ensures broken, stale, unverified, or pinned-rollback releases are never promoted to live.
 */
public final class PromotionGate {

    private PromotionGate() {}

    public record PromotionDecision(
            boolean allowed,
            String code,
            String reason
    ) {
        static PromotionDecision allow(String code, String reason) {
            return new PromotionDecision(true, code, reason);
        }

        static PromotionDecision deny(String code, String reason) {
            return new PromotionDecision(false, code, reason);
        }
    }

    public static PromotionDecision canPromote(
            DeploymentStatus buildStatus,
            BrowserCheckResult browserCheck,
            boolean isPinned,
            long seq,
            long liveSeq
    ) {
        if (isPinned) {
            return PromotionDecision.deny(
                    "PINNED_ROLLBACK",
                    "Production is pinned to a rollback release; automatic promotion is paused."
            );
        }

        if (buildStatus != DeploymentStatus.READY) {
            String statusLabel = buildStatus == null ? "UNKNOWN" : buildStatus.name();
            return PromotionDecision.deny(
                    "BUILD_NOT_READY",
                    "Deployment status is " + statusLabel + "; only READY builds can be promoted."
            );
        }

        if (seq <= liveSeq) {
            return PromotionDecision.deny(
                    "STALE_DEPLOYMENT",
                    "Deployment seq " + seq + " is not newer than current live seq " + liveSeq + "."
            );
        }

        if (browserCheck == null) {
            return PromotionDecision.deny(
                    "BROWSER_CHECK_MISSING",
                    "Browser preview verification has not completed for this deployment."
            );
        }

        BrowserCheckResult.Status status = browserCheck.status();
        if (status != BrowserCheckResult.Status.PASSED) {
            return PromotionDecision.deny(
                    status.name(),
                    reasonForFailure(status, browserCheck)
            );
        }

        if (!browserCheck.blockingErrors().isEmpty()) {
            return PromotionDecision.deny(
                    "BLOCKING_ERRORS_PRESENT",
                    "Browser check reported blocking errors: " + browserCheck.blockingErrors().get(0)
            );
        }

        int warningCount = browserCheck.warnings().size();
        if (warningCount > 0) {
            return PromotionDecision.allow(
                    "PROMOTED",
                    "All browser checks passed with " + warningCount
                            + " non-blocking warning" + (warningCount == 1 ? "" : "s") + "."
            );
        }

        return PromotionDecision.allow("PROMOTED", "Build and browser verification passed.");
    }

    private static String reasonForFailure(BrowserCheckResult.Status status, BrowserCheckResult check) {
        if (check.summary() != null && !check.summary().isBlank()) {
            return check.summary();
        }
        return switch (status) {
            case FAILED_BLANK_PAGE -> "Preview rendered a blank page or empty root container.";
            case FAILED_MISSING_ASSETS -> "Preview failed to load one or more required same-origin assets.";
            case FAILED_JS_ERRORS -> "Preview threw uncaught JavaScript errors at runtime.";
            case FAILED_WRONG_BASE_PATH -> "Preview requested assets from a wrong base path (subpath mismatch).";
            case FAILED_SPA_REFRESH -> "Refreshing an inner SPA route returned 404 instead of index.html.";
            case FAILED_SLOW_PAGE -> "Preview exceeded the page-load latency threshold.";
            case CHECKER_ERROR -> "Browser checker encountered an unexpected error; promotion blocked safely.";
            case CHECKER_TIMEOUT -> "Browser checker timed out; promotion blocked safely.";
            case PASSED -> "Browser check passed.";
        };
    }
}
