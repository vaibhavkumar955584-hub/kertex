package com.kertex.common;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Exports a secret-redacted diagnostic bundle in Markdown (ready to paste into
 * an AI coding agent) or structured JSON.
 */
public final class ErrorPromptExporter {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final int MAX_LOG_SNIPPET_LINES = 80;

    private ErrorPromptExporter() {}

    public record Context(
            String projectSlug,
            String branch,
            String commitSha,
            FrameworkType framework,
            PackageManager packageManager,
            String rootDir,
            String buildCommand,
            String outputDir,
            String nodeVersion,
            ErrorDiagnosis diagnosis,
            String rawLog,
            List<PreDeployWarning> warnings,
            Map<String, String> secretsToMask
    ) {}

    public static String toMarkdownPrompt(Context ctx) {
        String maskedLog = maskSecrets(ctx.rawLog(), ctx.secretsToMask());
        String snippet = extractRelevantSnippet(maskedLog, ctx.diagnosis() != null ? ctx.diagnosis().matchedLineNumber() : null);
        ErrorDiagnosis d = ctx.diagnosis();

        StringBuilder sb = new StringBuilder();
        sb.append("# Help me fix this failed frontend deployment\n\n");
        sb.append("My deployment on Kertex failed. Please inspect my repository, fix the root cause, and explain what you changed so the next deploy succeeds.\n\n");

        sb.append("## Project Configuration\n");
        sb.append("- **Project:** `").append(nullSafe(ctx.projectSlug(), "unknown")).append("`\n");
        sb.append("- **Branch / Commit:** `").append(nullSafe(ctx.branch(), "unknown"))
                .append("` @ `").append(nullSafe(ctx.commitSha(), "unknown")).append("`\n");
        sb.append("- **Framework:** ").append(ctx.framework() != null ? ctx.framework().getDisplayName() : "Unknown").append("\n");
        sb.append("- **Package Manager:** ").append(ctx.packageManager() != null ? ctx.packageManager().name().toLowerCase() : "Unknown").append("\n");
        sb.append("- **Root Dir:** `").append(nullSafe(ctx.rootDir(), ".")).append("`\n");
        sb.append("- **Build Command:** `").append(nullSafe(ctx.buildCommand(), "(none)")).append("`\n");
        sb.append("- **Output Dir:** `").append(nullSafe(ctx.outputDir(), ".")).append("`\n");
        sb.append("- **Node Version:** `").append(nullSafe(ctx.nodeVersion(), "default")).append("`\n\n");

        if (d != null) {
            sb.append("## Diagnosed Failure\n");
            sb.append("- **Code:** `").append(d.code()).append("`\n");
            sb.append("- **Summary:** ").append(d.title()).append("\n");
            sb.append("- **Likely Reason:** ").append(maskSecrets(d.explanation(), ctx.secretsToMask())).append("\n");
            sb.append("- **Suggested Fix:** ").append(maskSecrets(d.suggestedFix(), ctx.secretsToMask())).append("\n");
            if (d.matchedLineNumber() != null) {
                sb.append("- **Log Line:** #").append(d.matchedLineNumber()).append("\n");
            }
            sb.append("\n");
        }

        if (ctx.warnings() != null && !ctx.warnings().isEmpty()) {
            sb.append("## Pre-Deploy Warnings\n");
            for (PreDeployWarning w : ctx.warnings()) {
                sb.append("- **[").append(w.severity()).append("] ").append(w.title()).append(":** ")
                        .append(maskSecrets(w.detail(), ctx.secretsToMask()));
                if (w.filePath() != null && !w.filePath().isBlank()) {
                    sb.append(" (`").append(w.filePath()).append("`)");
                }
                sb.append("\n");
            }
            sb.append("\n");
        }

        sb.append("## Relevant Build Log (secrets redacted)\n");
        sb.append("```text\n").append(snippet).append("\n```\n\n");

        sb.append("## Instructions\n");
        sb.append("1. Fix the underlying error without disabling type checks or deleting needed code.\n");
        sb.append("2. Verify the project builds cleanly in a Linux/case-sensitive environment.\n");
        sb.append("3. Summarize the exact files changed and whether any project setting (`root_dir`, `build_cmd`, `output_dir`, or env vars) needs to be updated.\n");

        return sb.toString();
    }

    public static String toJson(Context ctx) {
        String maskedLog = maskSecrets(ctx.rawLog(), ctx.secretsToMask());
        String snippet = extractRelevantSnippet(maskedLog, ctx.diagnosis() != null ? ctx.diagnosis().matchedLineNumber() : null);

        ErrorDiagnosis maskedDiagnosis = null;
        if (ctx.diagnosis() != null) {
            ErrorDiagnosis d = ctx.diagnosis();
            maskedDiagnosis = new ErrorDiagnosis(
                    d.code(),
                    maskSecrets(d.title(), ctx.secretsToMask()),
                    maskSecrets(d.explanation(), ctx.secretsToMask()),
                    maskSecrets(d.suggestedFix(), ctx.secretsToMask()),
                    d.matchedLineNumber(),
                    maskSecrets(d.matchedLine(), ctx.secretsToMask()),
                    d.quickFixAction()
            );
        }

        List<PreDeployWarning> maskedWarnings = ctx.warnings() == null ? List.of() : ctx.warnings().stream()
                .map(w -> new PreDeployWarning(
                        w.code(),
                        w.severity(),
                        maskSecrets(w.title(), ctx.secretsToMask()),
                        maskSecrets(w.detail(), ctx.secretsToMask()),
                        maskSecrets(w.filePath(), ctx.secretsToMask())
                ))
                .toList();

        Map<String, Object> root = new LinkedHashMap<>();
        root.put("projectSlug", ctx.projectSlug());
        root.put("branch", ctx.branch());
        root.put("commitSha", ctx.commitSha());
        root.put("framework", ctx.framework() != null ? ctx.framework().name() : null);
        root.put("packageManager", ctx.packageManager() != null ? ctx.packageManager().name() : null);
        root.put("rootDir", ctx.rootDir());
        root.put("buildCommand", ctx.buildCommand());
        root.put("outputDir", ctx.outputDir());
        root.put("nodeVersion", ctx.nodeVersion());
        root.put("diagnosis", maskedDiagnosis);
        root.put("warnings", maskedWarnings);
        root.put("logSnippet", snippet);
        root.put("secretsRedacted", true);

        try {
            return MAPPER.writerWithDefaultPrettyPrinter().writeValueAsString(root);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to serialize error report JSON", e);
        }
    }

    public static String maskSecrets(String text, Map<String, String> secrets) {
        if (text == null || text.isEmpty() || secrets == null || secrets.isEmpty()) {
            return text == null ? "" : text;
        }
        String result = text;
        for (Map.Entry<String, String> entry : secrets.entrySet()) {
            String value = entry.getValue();
            if (value != null && value.length() >= 4) {
                result = result.replace(value, "***REDACTED:" + entry.getKey() + "***");
            }
        }
        return result;
    }

    static String extractRelevantSnippet(String log, Integer matchedLineNumber) {
        if (log == null || log.isBlank()) {
            return "(no log output captured)";
        }
        String[] lines = log.split("\\R", -1);
        if (lines.length <= MAX_LOG_SNIPPET_LINES) {
            return log;
        }
        int start;
        int end;
        if (matchedLineNumber != null && matchedLineNumber >= 1 && matchedLineNumber <= lines.length) {
            int idx = matchedLineNumber - 1;
            start = Math.max(0, idx - 25);
            end = Math.min(lines.length, start + MAX_LOG_SNIPPET_LINES);
        } else {
            start = Math.max(0, lines.length - MAX_LOG_SNIPPET_LINES);
            end = lines.length;
        }
        return String.join("\n", Arrays.copyOfRange(lines, start, end));
    }

    private static String nullSafe(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }
}
