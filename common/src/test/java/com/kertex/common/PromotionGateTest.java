package com.kertex.common;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class PromotionGateTest {

    private static BrowserCheckResult passed(List<String> warnings) {
        return new BrowserCheckResult(
                BrowserCheckResult.Status.PASSED,
                List.of(),
                warnings,
                1250L,
                "2026-12-27T12:00:00Z",
                "All checks passed"
        );
    }

    @Test
    void allowsPromotionWhenReadyNewerUnpinnedAndPassed() {
        PromotionGate.PromotionDecision decision = PromotionGate.canPromote(
                DeploymentStatus.READY, passed(List.of()), false, 5L, 4L
        );
        assertTrue(decision.allowed());
        assertEquals("PROMOTED", decision.code());
    }

    @Test
    void externalApiAndFontWarningsDoNotBlockPromotion() {
        BrowserCheckResult withWarnings = passed(List.of(
                "External font failed to load: https://fonts.googleapis.com/css2?family=Inter",
                "External API call returned 503: https://api.example.com/status"
        ));
        PromotionGate.PromotionDecision decision = PromotionGate.canPromote(
                DeploymentStatus.READY, withWarnings, false, 2L, 1L
        );
        assertTrue(decision.allowed());
        assertEquals("PROMOTED", decision.code());
        assertTrue(decision.reason().contains("2 non-blocking warnings"));
    }

    @Test
    void blocksPromotionWhenPinnedRollback() {
        PromotionGate.PromotionDecision decision = PromotionGate.canPromote(
                DeploymentStatus.READY, passed(List.of()), true, 10L, 4L
        );
        assertFalse(decision.allowed());
        assertEquals("PINNED_ROLLBACK", decision.code());
    }

    @ParameterizedTest
    @EnumSource(value = DeploymentStatus.class, mode = EnumSource.Mode.EXCLUDE, names = {"READY"})
    void blocksPromotionForEveryNonReadyBuildStatus(DeploymentStatus status) {
        PromotionGate.PromotionDecision decision = PromotionGate.canPromote(
                status, passed(List.of()), false, 5L, 4L
        );
        assertFalse(decision.allowed());
        assertEquals("BUILD_NOT_READY", decision.code());
    }

    @Test
    void blocksPromotionWhenBuildStatusIsNull() {
        PromotionGate.PromotionDecision decision = PromotionGate.canPromote(
                null, passed(List.of()), false, 5L, 4L
        );
        assertFalse(decision.allowed());
        assertEquals("BUILD_NOT_READY", decision.code());
    }

    @Test
    void blocksPromotionWhenSeqIsStaleOrEqualToLiveSeq() {
        PromotionGate.PromotionDecision equal = PromotionGate.canPromote(
                DeploymentStatus.READY, passed(List.of()), false, 4L, 4L
        );
        assertFalse(equal.allowed());
        assertEquals("STALE_DEPLOYMENT", equal.code());

        PromotionGate.PromotionDecision older = PromotionGate.canPromote(
                DeploymentStatus.READY, passed(List.of()), false, 3L, 4L
        );
        assertFalse(older.allowed());
        assertEquals("STALE_DEPLOYMENT", older.code());
    }

    @Test
    void blocksPromotionWhenBrowserCheckIsMissing() {
        PromotionGate.PromotionDecision decision = PromotionGate.canPromote(
                DeploymentStatus.READY, null, false, 5L, 4L
        );
        assertFalse(decision.allowed());
        assertEquals("BROWSER_CHECK_MISSING", decision.code());
    }

    @ParameterizedTest
    @EnumSource(value = BrowserCheckResult.Status.class, mode = EnumSource.Mode.EXCLUDE, names = {"PASSED"})
    void blocksPromotionForEveryFailingOrErrorBrowserCheckStatus(BrowserCheckResult.Status status) {
        BrowserCheckResult failed = new BrowserCheckResult(
                status,
                List.of("Check failed: " + status.name()),
                List.of(),
                800L,
                "2026-12-27T12:00:00Z",
                ""
        );
        PromotionGate.PromotionDecision decision = PromotionGate.canPromote(
                DeploymentStatus.READY, failed, false, 5L, 4L
        );
        assertFalse(decision.allowed());
        assertEquals(status.name(), decision.code());
        assertNotNull(decision.reason());
        assertFalse(decision.reason().isBlank());
    }

    @Test
    void blocksPromotionWhenPassedStatusStillHasBlockingErrors() {
        BrowserCheckResult inconsistent = new BrowserCheckResult(
                BrowserCheckResult.Status.PASSED,
                List.of("Uncaught TypeError: cannot read properties of undefined"),
                List.of(),
                500L,
                "2026-12-27T12:00:00Z",
                "Inconsistent result"
        );
        assertFalse(inconsistent.passed());
        PromotionGate.PromotionDecision decision = PromotionGate.canPromote(
                DeploymentStatus.READY, inconsistent, false, 5L, 4L
        );
        assertFalse(decision.allowed());
        assertEquals("BLOCKING_ERRORS_PRESENT", decision.code());
    }

    @Test
    void browserCheckResultMasksSecretsInSummaryAndLists() {
        String ghToken = "ghp_1234567890abcdefghijklmnop";
        String bearer = "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9";
        String apiKey = "API_KEY=supersecretvalue999";

        BrowserCheckResult result = new BrowserCheckResult(
                BrowserCheckResult.Status.FAILED_JS_ERRORS,
                List.of("Failed with " + ghToken, "Header " + bearer),
                List.of("Config leak " + apiKey),
                400L,
                "2026-12-27T12:00:00Z",
                "Summary leaked " + ghToken + " and " + apiKey
        );

        assertFalse(result.summary().contains(ghToken));
        assertFalse(result.summary().contains("supersecretvalue999"));
        assertTrue(result.summary().contains("***REDACTED***"));
        assertFalse(result.blockingErrors().get(0).contains(ghToken));
        assertFalse(result.blockingErrors().get(1).contains("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9"));
        assertFalse(result.warnings().get(0).contains("supersecretvalue999"));
    }

    @Test
    void errorExplainerCoversAllFiveHeadlineFailureRules() {
        // 1. Blank page / wrong base path
        ErrorDiagnosis basePath = ErrorExplainer.explain(
                "FAILED_WRONG_BASE_PATH",
                "404 /my-repo/assets/index-abc.js",
                "dist"
        );
        assertEquals("WRONG_BASE_PATH", basePath.code());
        assertTrue(basePath.suggestedFix().contains("base: '/'"));

        ErrorDiagnosis blank = ErrorExplainer.explain(
                "FAILED_BLANK_PAGE",
                "Preview rendered empty root container",
                "dist"
        );
        assertEquals("BLANK_PAGE", blank.code());

        // 2. Wrong output dir
        ErrorDiagnosis outDir = ErrorExplainer.explain("OUTPUT_NOT_FOUND", "FOUND_OUTPUT_DIR=build", "dist");
        assertEquals("OUTPUT_NOT_FOUND", outDir.code());

        // 3. Missing env var
        ErrorDiagnosis envVar = ErrorExplainer.explain("BUILD_FAILED", "ReferenceError: VITE_API_URL is undefined", "dist");
        assertEquals("MISSING_ENV_VAR", envVar.code());

        // 4. Import case mismatch
        ErrorDiagnosis caseMismatch = ErrorExplainer.explain("BUILD_FAILED", "Could not resolve './components/Nav' from src/App.tsx", "dist");
        assertEquals("IMPORT_CASE_OR_PATH_ERROR", caseMismatch.code());

        // 5. Next.js static export
        ErrorDiagnosis nextExport = ErrorExplainer.explain("BUILD_FAILED", "next export has been removed in favor of output: export", "out");
        assertEquals("NEXT_EXPORT_MISSING", nextExport.code());
    }
}
