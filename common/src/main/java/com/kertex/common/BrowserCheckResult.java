package com.kertex.common;

import java.util.List;
import java.util.regex.Pattern;

/**
 * Structured result of a headless browser preview verification run.
 * Summary, blocking errors, and warnings are automatically secret-masked.
 */
public record BrowserCheckResult(
        Status status,
        List<String> blockingErrors,
        List<String> warnings,
        long durationMs,
        String checkedAt,
        String summary
) {
    private static final Pattern TOKEN_PREFIX = Pattern.compile(
            "\\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{12,}|github_pat_[A-Za-z0-9_]{12,}|sk-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{16,}"
    );
    private static final Pattern BEARER_TOKEN = Pattern.compile(
            "(?i)(Bearer\\s+)[A-Za-z0-9._~+/=-]{8,}"
    );
    private static final Pattern SECRET_KV = Pattern.compile(
            "(?i)\\b((?:API_?KEY|ACCESS_?TOKEN|AUTH_?TOKEN|SECRET|PASSWORD|PRIVATE_?KEY|DATABASE_?URL|CLIENT_?SECRET)[\\s]*[:=][\\s]*)([^\\s,;\"']{4,})"
    );

    public BrowserCheckResult {
        status = status == null ? Status.CHECKER_ERROR : status;
        blockingErrors = maskList(blockingErrors);
        warnings = maskList(warnings);
        durationMs = Math.max(0L, durationMs);
        checkedAt = checkedAt == null || checkedAt.isBlank() ? null : checkedAt;
        summary = maskSecrets(summary);
    }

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

    public boolean passed() {
        return status == Status.PASSED && blockingErrors.isEmpty();
    }

    public static String maskSecrets(String text) {
        if (text == null || text.isEmpty()) {
            return text == null ? "" : text;
        }
        String masked = TOKEN_PREFIX.matcher(text).replaceAll("***REDACTED***");
        masked = BEARER_TOKEN.matcher(masked).replaceAll("$1***REDACTED***");
        masked = SECRET_KV.matcher(masked).replaceAll("$1***REDACTED***");
        return masked;
    }

    private static List<String> maskList(List<String> items) {
        if (items == null || items.isEmpty()) {
            return List.of();
        }
        return items.stream()
                .filter(s -> s != null && !s.isBlank())
                .map(BrowserCheckResult::maskSecrets)
                .toList();
    }
}
