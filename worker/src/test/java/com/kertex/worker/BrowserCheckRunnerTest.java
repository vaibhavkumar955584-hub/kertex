package com.kertex.worker;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class BrowserCheckRunnerTest {

    @TempDir
    Path tempDir;

    @Test
    void parsesPassedResultWithNonBlockingWarningsAndMasksSecrets() {
        String json = """
                {
                  "status": "PASSED",
                  "blockingErrors": [],
                  "warnings": ["Non-blocking external request failed (403): https://api.example.com?key=sk-proj-1234567890abcdefghijklmnop"],
                  "durationMs": 1420,
                  "checkedAt": "2026-12-27T12:00:00Z",
                  "summary": "Passed with Bearer abcdef1234567890 warning"
                }
                """;
        BrowserCheckRunner.CheckResult result = BrowserCheckRunner.parseOutput(json, 0, 1500);
        assertEquals(BrowserCheckRunner.Status.PASSED, result.status());
        assertTrue(result.passed());
        assertTrue(result.blockingErrors().isEmpty());
        assertEquals(1, result.warnings().size());
        assertFalse(result.warnings().get(0).contains("sk-proj-1234567890abcdefghijklmnop"));
        assertTrue(result.warnings().get(0).contains("***REDACTED:SECRET_KEY***"));
        assertFalse(result.summary().contains("abcdef1234567890"));
        assertEquals(1420L, result.durationMs());
    }

    @Test
    void parsesAllFailureStatuses() {
        for (BrowserCheckRunner.Status status : List.of(
                BrowserCheckRunner.Status.FAILED_BLANK_PAGE,
                BrowserCheckRunner.Status.FAILED_MISSING_ASSETS,
                BrowserCheckRunner.Status.FAILED_JS_ERRORS,
                BrowserCheckRunner.Status.FAILED_WRONG_BASE_PATH,
                BrowserCheckRunner.Status.FAILED_SPA_REFRESH,
                BrowserCheckRunner.Status.FAILED_SLOW_PAGE
        )) {
            String json = "{\"status\":\"" + status.name() + "\",\"blockingErrors\":[\"boom\"],\"warnings\":[],\"durationMs\":500,\"summary\":\"failed\"}";
            BrowserCheckRunner.CheckResult res = BrowserCheckRunner.parseOutput(json, 1, 500);
            assertEquals(status, res.status());
            assertFalse(res.passed());
            assertEquals(List.of("boom"), res.blockingErrors());
        }
    }

    @Test
    void failsClosedOnEmptyInvalidUnknownOrInconsistentOutput() {
        assertEquals(BrowserCheckRunner.Status.CHECKER_ERROR,
                BrowserCheckRunner.parseOutput("", 1, 100).status());
        assertEquals(BrowserCheckRunner.Status.CHECKER_ERROR,
                BrowserCheckRunner.parseOutput("not valid json {{{", 1, 100).status());
        assertEquals(BrowserCheckRunner.Status.CHECKER_ERROR,
                BrowserCheckRunner.parseOutput("{\"status\":\"UNKNOWN_CODE\"}", 0, 100).status());

        // PASSED with non-zero exit code must become CHECKER_ERROR
        BrowserCheckRunner.CheckResult inconsistentExit = BrowserCheckRunner.parseOutput(
                "{\"status\":\"PASSED\",\"blockingErrors\":[],\"warnings\":[]}", 1, 100
        );
        assertEquals(BrowserCheckRunner.Status.CHECKER_ERROR, inconsistentExit.status());
        assertFalse(inconsistentExit.passed());

        // PASSED with non-empty blockingErrors must become CHECKER_ERROR
        BrowserCheckRunner.CheckResult inconsistentErrors = BrowserCheckRunner.parseOutput(
                "{\"status\":\"PASSED\",\"blockingErrors\":[\"missing bundle\"],\"warnings\":[]}", 0, 100
        );
        assertEquals(BrowserCheckRunner.Status.CHECKER_ERROR, inconsistentErrors.status());
        assertFalse(inconsistentErrors.passed());
    }

    @Test
    void runsCheckerAndHandlesPassCrashTimeoutAndInvalidUrl() throws IOException {
        Path passScript = tempDir.resolve("pass.mjs");
        Files.writeString(passScript,
                "console.log(JSON.stringify({status:'PASSED',blockingErrors:[],warnings:[],durationMs:42,summary:'ok'}));\n");
        Path crashScript = tempDir.resolve("crash.mjs");
        Files.writeString(crashScript,
                "console.error('segfault'); process.exit(1);\n");
        Path hangScript = tempDir.resolve("hang.mjs");
        Files.writeString(hangScript,
                "setTimeout(() => {}, 10000);\n");

        BrowserCheckRunner invalidUrlRunner = new BrowserCheckRunner(passScript, Duration.ofSeconds(5));
        assertEquals(BrowserCheckRunner.Status.CHECKER_ERROR, invalidUrlRunner.runCheck("ftp://example.com").status());
        assertEquals(BrowserCheckRunner.Status.CHECKER_ERROR, invalidUrlRunner.runCheck("").status());

        BrowserCheckRunner passingRunner = new BrowserCheckRunner(passScript, Duration.ofSeconds(5));
        BrowserCheckRunner.CheckResult passRes = passingRunner.runCheck("http://127.0.0.1:4173");
        assertEquals(BrowserCheckRunner.Status.PASSED, passRes.status());
        assertTrue(passRes.passed());

        BrowserCheckRunner crashingRunner = new BrowserCheckRunner(crashScript, Duration.ofSeconds(5));
        BrowserCheckRunner.CheckResult crashRes = crashingRunner.runCheck("http://127.0.0.1:4173");
        assertEquals(BrowserCheckRunner.Status.CHECKER_ERROR, crashRes.status());
        assertFalse(crashRes.passed());

        BrowserCheckRunner timeoutRunner = new BrowserCheckRunner(hangScript, Duration.ofMillis(400));
        BrowserCheckRunner.CheckResult timeoutRes = timeoutRunner.runCheck("http://127.0.0.1:4173");
        assertEquals(BrowserCheckRunner.Status.CHECKER_TIMEOUT, timeoutRes.status());
        assertFalse(timeoutRes.passed());
    }
}
