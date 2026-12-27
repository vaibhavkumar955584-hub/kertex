package com.kertex.worker;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Executes the standalone Playwright browser verification script ({@code infra/browser-check/check.mjs})
 * with a strict timeout and defensive JSON parsing. Always fails closed: crashes, timeouts,
 * and invalid JSON produce {@link Status#CHECKER_ERROR} or {@link Status#CHECKER_TIMEOUT}.
 */
public final class BrowserCheckRunner {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final int MAX_OUTPUT_CHARS = 128_000;

    private static final Pattern PRIVATE_KEY_PATTERN = Pattern.compile(
            "-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\\s\\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----"
    );
    private static final Pattern OPENAI_ENV_PATTERN = Pattern.compile("\\bOPENAI_API_KEY\\s*=\\s*\\S+");
    private static final Pattern SK_KEY_PATTERN = Pattern.compile("\\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}");
    private static final Pattern AWS_KEY_PATTERN = Pattern.compile("\\bAKIA[0-9A-Z]{16}\\b");
    private static final Pattern BEARER_PATTERN = Pattern.compile("Bearer\\s+[A-Za-z0-9._\\-]{12,}", Pattern.CASE_INSENSITIVE);

    public enum Status {
        PASSED,
        FAILED_BLANK_PAGE,
        FAILED_MISSING_ASSETS,
        FAILED_JS_ERRORS,
        FAILED_WRONG_BASE_PATH,
        FAILED_SPA_REFRESH,
        FAILED_SLOW_PAGE,
        CHECKER_ERROR,
        CHECKER_TIMEOUT
    }

    public record CheckResult(
            Status status,
            List<String> blockingErrors,
            List<String> warnings,
            long durationMs,
            Instant checkedAt,
            String summary
    ) {
        public boolean passed() {
            return status == Status.PASSED;
        }
    }

    private final List<String> commandPrefix;
    private final Duration timeout;

    public BrowserCheckRunner(Path scriptPath, Duration timeout) {
        this(List.of("node", scriptPath.toString()), timeout);
    }

    public BrowserCheckRunner(List<String> commandPrefix, Duration timeout) {
        if (commandPrefix == null || commandPrefix.isEmpty()) {
            throw new IllegalArgumentException("commandPrefix must not be empty");
        }
        this.commandPrefix = List.copyOf(commandPrefix);
        this.timeout = timeout != null && !timeout.isNegative() && !timeout.isZero()
                ? timeout
                : Duration.ofSeconds(30);
    }

    public CheckResult runCheck(String previewUrl) {
        long start = System.currentTimeMillis();
        if (previewUrl == null || previewUrl.isBlank()
                || (!previewUrl.startsWith("http://") && !previewUrl.startsWith("https://"))) {
            return new CheckResult(
                    Status.CHECKER_ERROR,
                    List.of("Invalid preview URL (must start with http:// or https://)."),
                    List.of(),
                    System.currentTimeMillis() - start,
                    Instant.now(),
                    "Browser check could not start due to an invalid preview URL."
            );
        }

        List<String> cmd = new ArrayList<>(commandPrefix);
        cmd.add("--url");
        cmd.add(previewUrl);
        cmd.add("--timeout-ms");
        cmd.add(String.valueOf(timeout.toMillis()));

        try {
            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.redirectErrorStream(false);
            Process p = pb.start();

            StringBuilder stdout = new StringBuilder();
            StringBuilder stderr = new StringBuilder();
            Thread outReader = readStream(p.getInputStream(), stdout);
            Thread errReader = readStream(p.getErrorStream(), stderr);

            boolean finished = p.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS);
            if (!finished) {
                p.destroyForcibly();
                outReader.join(2000);
                errReader.join(2000);
                long elapsed = System.currentTimeMillis() - start;
                return new CheckResult(
                        Status.CHECKER_TIMEOUT,
                        List.of("Browser checker timed out after " + timeout.toMillis() + "ms."),
                        List.of(),
                        elapsed,
                        Instant.now(),
                        "Browser check timed out after " + timeout.toMillis() + "ms."
                );
            }

            outReader.join(2000);
            errReader.join(2000);
            long elapsed = System.currentTimeMillis() - start;

            CheckResult parsed = parseOutput(stdout.toString(), p.exitValue(), elapsed);
            if (parsed.status() == Status.CHECKER_ERROR && !stderr.isEmpty() && parsed.blockingErrors().size() == 1) {
                String errSnippet = maskSecrets(stderr.toString().trim());
                if (!errSnippet.isEmpty()) {
                    List<String> errs = new ArrayList<>(parsed.blockingErrors());
                    errs.add(errSnippet.length() > 500 ? errSnippet.substring(0, 500) : errSnippet);
                    return new CheckResult(parsed.status(), errs, parsed.warnings(), elapsed, parsed.checkedAt(), parsed.summary());
                }
            }
            return parsed;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return errorResult("Browser checker interrupted: " + e.getMessage(), System.currentTimeMillis() - start);
        } catch (IOException e) {
            return errorResult("Failed to execute browser checker: " + e.getMessage(), System.currentTimeMillis() - start);
        }
    }

    public static CheckResult parseOutput(String rawStdout, int exitCode, long elapsedMs) {
        if (rawStdout == null || rawStdout.isBlank()) {
            return errorResult("Browser checker produced empty output (exit " + exitCode + ").", elapsedMs);
        }

        // Take the last non-empty line so incidental logging doesn't break JSON parsing
        String candidate = rawStdout.trim();
        String[] lines = candidate.split("\\R");
        for (int i = lines.length - 1; i >= 0; i--) {
            String line = lines[i].trim();
            if (line.startsWith("{") && line.endsWith("}")) {
                candidate = line;
                break;
            }
        }

        try {
            JsonNode root = MAPPER.readTree(candidate);
            if (!root.isObject()) {
                return errorResult("Browser checker output is not a JSON object.", elapsedMs);
            }

            String statusText = root.path("status").asText("");
            Status status;
            try {
                status = Status.valueOf(statusText);
            } catch (IllegalArgumentException e) {
                return errorResult("Browser checker returned unknown status '" + maskSecrets(statusText) + "'.", elapsedMs);
            }

            List<String> blockingErrors = readStringList(root.get("blockingErrors"));
            List<String> warnings = readStringList(root.get("warnings"));
            long durationMs = root.has("durationMs") && root.get("durationMs").isNumber()
                    ? Math.max(0L, root.get("durationMs").asLong())
                    : Math.max(0L, elapsedMs);
            Instant checkedAt = Instant.now();
            if (root.has("checkedAt") && root.get("checkedAt").isTextual()) {
                try {
                    checkedAt = Instant.parse(root.get("checkedAt").asText());
                } catch (Exception ignored) {
                    // keep now
                }
            }
            String summary = maskSecrets(root.path("summary").asText(""));

            // Fail closed: never return PASSED if process exited non-zero or reported blocking errors
            if (status == Status.PASSED && (exitCode != 0 || !blockingErrors.isEmpty())) {
                List<String> errs = new ArrayList<>(blockingErrors);
                if (errs.isEmpty()) {
                    errs.add("Browser checker reported PASSED with non-zero exit code " + exitCode + ".");
                }
                return new CheckResult(
                        Status.CHECKER_ERROR,
                        errs,
                        warnings,
                        durationMs,
                        checkedAt,
                        "Browser checker returned an inconsistent pass result."
                );
            }

            return new CheckResult(status, blockingErrors, warnings, durationMs, checkedAt, summary);
        } catch (Exception e) {
            return errorResult("Browser checker produced invalid JSON (exit " + exitCode + ").", elapsedMs);
        }
    }

    public static String maskSecrets(String text) {
        if (text == null || text.isEmpty()) {
            return "";
        }
        String out = PRIVATE_KEY_PATTERN.matcher(text).replaceAll("***REDACTED:PRIVATE_KEY***");
        out = OPENAI_ENV_PATTERN.matcher(out).replaceAll("OPENAI_API_KEY=***REDACTED***");
        out = SK_KEY_PATTERN.matcher(out).replaceAll("***REDACTED:SECRET_KEY***");
        out = AWS_KEY_PATTERN.matcher(out).replaceAll("***REDACTED:AWS_KEY***");
        out = BEARER_PATTERN.matcher(out).replaceAll("Bearer ***REDACTED***");
        return out;
    }

    private static List<String> readStringList(JsonNode node) {
        if (node == null || !node.isArray()) {
            return List.of();
        }
        List<String> out = new ArrayList<>();
        for (JsonNode item : node) {
            if (item.isTextual()) {
                out.add(maskSecrets(item.asText()));
            }
        }
        return out;
    }

    private static CheckResult errorResult(String reason, long elapsedMs) {
        String masked = maskSecrets(reason);
        return new CheckResult(
                Status.CHECKER_ERROR,
                List.of(masked),
                List.of(),
                Math.max(0L, elapsedMs),
                Instant.now(),
                "Browser check failed to complete cleanly."
        );
    }

    private static Thread readStream(java.io.InputStream is, StringBuilder buf) {
        Thread t = new Thread(() -> {
            try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    if (buf.length() < MAX_OUTPUT_CHARS) {
                        buf.append(line).append('\n');
                    }
                }
            } catch (IOException ignored) {
                // stream closed
            }
        });
        t.setDaemon(true);
        t.start();
        return t;
    }
}
