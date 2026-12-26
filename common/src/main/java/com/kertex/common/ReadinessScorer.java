package com.kertex.common;

import java.util.ArrayList;
import java.util.List;

/**
 * Computes a deterministic 0–100 {@link ReadinessScore} from pre-deploy warnings,
 * optional build failure diagnosis, auto-deploy state, and lockfile presence.
 */
public final class ReadinessScorer {

    private ReadinessScorer() {}

    public static ReadinessScore score(
            List<PreDeployWarning> warnings,
            ErrorDiagnosis diagnosis,
            boolean autoDeploy,
            boolean hasLockfile
    ) {
        List<ReadinessScore.Deduction> deductions = new ArrayList<>();
        boolean missingLockfileDeducted = false;

        if (warnings != null) {
            for (PreDeployWarning warning : warnings) {
                if (warning == null || warning.code() == null) {
                    continue;
                }
                String code = warning.code().trim().toUpperCase();
                if ("MISSING_LOCKFILE".equals(code)) {
                    missingLockfileDeducted = true;
                }
                deductions.add(fromWarning(code, warning));
            }
        }

        if (diagnosis != null && diagnosis.code() != null && !diagnosis.code().isBlank()) {
            deductions.add(fromDiagnosis(diagnosis.code().trim().toUpperCase(), diagnosis));
        }

        if (!hasLockfile && !missingLockfileDeducted) {
            deductions.add(new ReadinessScore.Deduction(
                    "MISSING_LOCKFILE",
                    10,
                    "No package lockfile detected.",
                    "Commit package-lock.json, pnpm-lock.yaml, or yarn.lock for reproducible builds."
            ));
        }

        if (!autoDeploy) {
            deductions.add(new ReadinessScore.Deduction(
                    "AUTO_DEPLOY_OFF",
                    5,
                    "Automatic deployments on push are disabled.",
                    "Enable auto-deploy in project settings so pushes deploy automatically."
            ));
        }

        int totalLost = 0;
        for (ReadinessScore.Deduction d : deductions) {
            totalLost += d.pointsLost();
        }
        int finalScore = Math.max(0, Math.min(100, 100 - totalLost));
        return new ReadinessScore(finalScore, gradeFor(finalScore), deductions);
    }

    public static String gradeFor(int score) {
        if (score >= 90) return "A";
        if (score >= 80) return "B";
        if (score >= 70) return "C";
        if (score >= 60) return "D";
        return "F";
    }

    private static ReadinessScore.Deduction fromWarning(String code, PreDeployWarning w) {
        String reason = firstNonBlank(w.title(), w.detail(), code);
        return switch (code) {
            case "HARDCODED_SECRET", "COMMITTED_ENV", "ENV_FILE_COMMITTED" ->
                    new ReadinessScore.Deduction(code, 35, reason,
                            "Remove secrets from the repo, rotate exposed keys, and inject them via project env vars.");
            case "IMPORT_CASE_MISMATCH", "IMPORT_CASE_OR_PATH_ERROR" ->
                    new ReadinessScore.Deduction(code, 20, reason,
                            "Match import path casing exactly to filenames on disk (Linux builds are case-sensitive).");
            case "LOCALHOST_URL" ->
                    new ReadinessScore.Deduction(code, 15, reason,
                            "Replace hardcoded localhost URLs with an environment variable.");
            case "NESTED_PACKAGE_JSON" ->
                    new ReadinessScore.Deduction(code, 15, reason,
                            "Set Root Folder to the subdirectory containing package.json.");
            case "MISSING_LOCKFILE" ->
                    new ReadinessScore.Deduction(code, 10, reason,
                            "Commit package-lock.json, pnpm-lock.yaml, or yarn.lock for reproducible builds.");
            case "MULTIPLE_LOCKFILES" ->
                    new ReadinessScore.Deduction(code, 5, reason,
                            "Keep only a single lockfile matching your package manager.");
            default -> {
                int pts = switch (w.severity() == null ? PreDeployWarning.Severity.WARNING : w.severity()) {
                    case CRITICAL -> 20;
                    case WARNING -> 10;
                    case INFO -> 3;
                };
                yield new ReadinessScore.Deduction(code, pts, reason,
                        firstNonBlank(w.detail(), "Review and resolve this warning before shipping."));
            }
        };
    }

    private static ReadinessScore.Deduction fromDiagnosis(String code, ErrorDiagnosis d) {
        String reason = firstNonBlank(d.title(), code);
        String hint = firstNonBlank(d.suggestedFix(), "Inspect the build log and apply the suggested fix.");
        int pts = switch (code) {
            case "NEXT_EXPORT_MISSING", "OUT_OF_MEMORY" -> 25;
            case "OUTPUT_DIR_MISSING", "OUTPUT_NOT_FOUND", "EMPTY_OUTPUT",
                 "IMPORT_CASE_OR_PATH_ERROR", "IMPORT_CASE_MISMATCH",
                 "TIMED_OUT", "MISSING_PACKAGE_JSON" -> 20;
            case "MISSING_BUILD_SCRIPT" -> 15;
            case "LOCKFILE_OUT_OF_SYNC" -> 10;
            default -> 15;
        };
        return new ReadinessScore.Deduction(code, pts, reason, hint);
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v;
            }
        }
        return "";
    }
}
