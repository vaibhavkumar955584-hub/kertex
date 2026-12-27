package com.kertex.common;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic 10-rule log matcher explaining the most common student/beginner
 * frontend build failures in plain language.
 */
public final class ErrorExplainer {

    private static final Pattern CASE_MISMATCH_RESOLVE = Pattern.compile(
            "(?:Could not resolve|Can't resolve|Cannot find module)\\s+['\"]([^'\"]+)['\"]",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern MISSING_CMD = Pattern.compile(
            "(?:sh:\\s*(?:\\d+:\\s*)?)?([a-zA-Z0-9._-]+):\\s*(?:command )?not found",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern MISSING_SCRIPT = Pattern.compile(
            "Missing script:\\s*\"([^\"]+)\"",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern MISSING_ENV = Pattern.compile(
            "(?:VITE_[A-Z0-9_]+|REACT_APP_[A-Z0-9_]+|PUBLIC_[A-Z0-9_]+|NEXT_PUBLIC_[A-Z0-9_]+)"
    );
    private static final Pattern LOCKFILE_MISMATCH = Pattern.compile(
            "(?:ERR_PNPM_OUTDATED_LOCKFILE|npm error `npm ci` can only install|Your lockfile needs to be updated)",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern TS_ERROR = Pattern.compile(
            "error TS\\d{4}:|SyntaxError:|Transform failed with \\d+ error",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern NEXT_EXPORT_MISSING = Pattern.compile(
            "output:\\s*['\"]export['\"]|next export.*removed|removed in favor of.*output:\\s*export|static export is not enabled",
            Pattern.CASE_INSENSITIVE
    );

    private ErrorExplainer() {}

    public static ErrorDiagnosis explain(String errorCode, String buildLog, String configuredOutputDir) {
        String safeLog = buildLog == null ? "" : buildLog;
        String[] lines = safeLog.split("\\R", -1);

        if ("OUT_OF_MEMORY".equals(errorCode) || containsIgnoreCase(safeLog, "JavaScript heap out of memory")
                || containsIgnoreCase(safeLog, "Killed") && containsIgnoreCase(safeLog, "ELIFECYCLE")) {
            Match match = firstMatch(lines, "out of memory|Killed|ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL");
            return new ErrorDiagnosis(
                    "OUT_OF_MEMORY",
                    "Build ran out of memory",
                    "Your build used more RAM than the container limit allows.",
                    "Remove heavy unused packages, avoid bundling large source images directly in JS, or reduce parallel build workers.",
                    match.lineNumber(),
                    match.line(),
                    null
            );
        }

        if ("TIMED_OUT".equals(errorCode)) {
            return new ErrorDiagnosis(
                    "TIMED_OUT",
                    "Build timed out (10-minute limit)",
                    "The install or build command took longer than 10 minutes or waited for interactive input.",
                    "Make sure your build script exits cleanly when finished (don't run a dev server like `vite` or `npm start`).",
                    lines.length > 0 ? lines.length : null,
                    lines.length > 0 ? lines[lines.length - 1] : null,
                    null
            );
        }

        if ("FAILED_WRONG_BASE_PATH".equals(errorCode) || "WRONG_BASE_PATH".equals(errorCode)
                || "FAILED_BLANK_PAGE".equals(errorCode) || "BLANK_PAGE".equals(errorCode)) {
            boolean isBasePath = "FAILED_WRONG_BASE_PATH".equals(errorCode) || "WRONG_BASE_PATH".equals(errorCode);
            Match match = firstMatch(lines, "base path|/assets/|404|blank page|empty root");
            return new ErrorDiagnosis(
                    isBasePath ? "WRONG_BASE_PATH" : "BLANK_PAGE",
                    isBasePath
                            ? "Preview failed to load assets due to a wrong base path"
                            : "Preview rendered a blank page",
                    isBasePath
                            ? "Your built `index.html` references JS/CSS from a subpath (like `/my-repo/assets/...`) that doesn't match where Kertex serves the site."
                            : "The site built without errors, but the rendered page body or `#root` element was empty at runtime.",
                    isBasePath
                            ? "Set `base: '/'` in `vite.config.js` (or remove the hardcoded `homepage` subpath in `package.json`), rebuild, and redeploy."
                            : "Check your browser console for runtime errors, missing `VITE_*` / `NEXT_PUBLIC_*` env vars, or a wrong `base` path in your bundler config.",
                    match.lineNumber(),
                    match.line(),
                    null
            );
        }

        if ("NEXT_EXPORT_MISSING".equals(errorCode) || NEXT_EXPORT_MISSING.matcher(safeLog).find()) {
            Match match = firstMatch(lines, NEXT_EXPORT_MISSING.pattern());
            return new ErrorDiagnosis(
                    "NEXT_EXPORT_MISSING",
                    "Next.js static export (`output: 'export'`) is not enabled",
                    "Kertex hosts static frontends, and this Next.js project is not configured to generate a static `out/` folder.",
                    "Add `output: 'export'` to your `next.config.js` / `next.config.mjs` (and set `images: { unoptimized: true }` if you use `next/image`), then push and redeploy.",
                    match.lineNumber(),
                    match.line(),
                    new ErrorDiagnosis.QuickFixAction("Switch output folder to `out`", "output_dir", "out")
            );
        }

        if ("OUTPUT_NOT_FOUND".equals(errorCode) || "EMPTY_OUTPUT".equals(errorCode)) {
            String altOutput = suggestAlternativeOutput(configuredOutputDir, safeLog);
            ErrorDiagnosis.QuickFixAction quickFix = altOutput != null
                    ? new ErrorDiagnosis.QuickFixAction("Switch output folder to `" + altOutput + "`", "output_dir", altOutput)
                    : null;
            return new ErrorDiagnosis(
                    errorCode,
                    "Output folder missing or has no index.html",
                    "The build finished, but Kertex could not find a valid `index.html` inside `" + configuredOutputDir + "`.",
                    altOutput != null
                            ? "Your framework appears to output to `" + altOutput + "` instead of `" + configuredOutputDir + "`. Update the Output Folder setting and redeploy."
                            : "Check your project's Output Folder setting (usually `dist` for Vite/Astro, `build` for CRA, or `out` for Next.js static export).",
                    null,
                    null,
                    quickFix
            );
        }

        if ("MISSING_PACKAGE_JSON".equals(errorCode)) {
            return new ErrorDiagnosis(
                    "MISSING_PACKAGE_JSON",
                    "No package.json found in root folder",
                    "Kertex couldn't find `package.json` or `index.html` in the configured root folder.",
                    "If your frontend lives in a subfolder (like `frontend/` or `client/`), update Root Folder in Settings and redeploy.",
                    null,
                    null,
                    new ErrorDiagnosis.QuickFixAction("Check Root Folder setting", "root_dir", "frontend")
            );
        }

        Match lockfileMatch = firstMatch(lines, LOCKFILE_MISMATCH.pattern());
        if (lockfileMatch.line() != null) {
            return new ErrorDiagnosis(
                    "LOCKFILE_OUT_OF_SYNC",
                    "Lockfile does not match package.json",
                    "The lockfile in your repo is out of sync with `package.json`, so strict install refused to continue.",
                    "Run `npm install` (or `pnpm install` / `yarn install`) locally, commit the updated lockfile, and push again.",
                    lockfileMatch.lineNumber(),
                    lockfileMatch.line(),
                    null
            );
        }

        Match missingScriptMatch = firstMatch(lines, MISSING_SCRIPT.pattern());
        if (missingScriptMatch.line() != null) {
            Matcher m = MISSING_SCRIPT.matcher(missingScriptMatch.line());
            String scriptName = m.find() ? m.group(1) : "build";
            return new ErrorDiagnosis(
                    "MISSING_BUILD_SCRIPT",
                    "Missing `" + scriptName + "` script in package.json",
                    "Your `package.json` does not define a `" + scriptName + "` script to run.",
                    "Add `\"" + scriptName + "\": \"vite build\"` (or the right command for your framework) under `scripts` in `package.json`, or override Build Command in Settings.",
                    missingScriptMatch.lineNumber(),
                    missingScriptMatch.line(),
                    null
            );
        }

        Match missingCmdMatch = firstMatch(lines, MISSING_CMD.pattern());
        if (missingCmdMatch.line() != null) {
            Matcher m = MISSING_CMD.matcher(missingCmdMatch.line());
            String cmd = m.find() ? m.group(1) : "build tool";
            return new ErrorDiagnosis(
                    "COMMAND_NOT_FOUND",
                    "Command `" + cmd + "` was not found",
                    "The build tried to run `" + cmd + "`, which is not installed in `node_modules`.",
                    "Make sure `" + cmd + "` is listed in `dependencies` or `devDependencies` in `package.json`, and verify your Root Folder points to the right directory.",
                    missingCmdMatch.lineNumber(),
                    missingCmdMatch.line(),
                    null
            );
        }

        Match resolveMatch = firstMatch(lines, CASE_MISMATCH_RESOLVE.pattern());
        if (resolveMatch.line() != null) {
            Matcher m = CASE_MISMATCH_RESOLVE.matcher(resolveMatch.line());
            String target = m.find() ? m.group(1) : "module";
            boolean looksRelative = target.startsWith(".") || target.startsWith("/");
            return new ErrorDiagnosis(
                    looksRelative ? "IMPORT_CASE_OR_PATH_ERROR" : "MISSING_DEPENDENCY",
                    looksRelative ? "Cannot find file `" + target + "`" : "Missing package `" + target + "`",
                    looksRelative
                            ? "This often happens when an import path has different uppercase/lowercase letters than the real file name (works on Windows/macOS, fails on Linux)."
                            : "The code imports `" + target + "`, but it isn't installed in your project's dependencies.",
                    looksRelative
                            ? "Check that the file exists and the import spelling and letter casing match exactly."
                            : "Run `npm install " + target + "`, commit `package.json` and the lockfile, and push again.",
                    resolveMatch.lineNumber(),
                    resolveMatch.line(),
                    null
            );
        }

        Match tsMatch = firstMatch(lines, TS_ERROR.pattern());
        if (tsMatch.line() != null) {
            return new ErrorDiagnosis(
                    "SYNTAX_OR_TYPE_ERROR",
                    "TypeScript or syntax error during build",
                    "The compiler stopped because of a syntax or type error in your source code.",
                    "Fix the reported error at the line shown in the build log, test locally with your build command, and redeploy.",
                    tsMatch.lineNumber(),
                    tsMatch.line(),
                    null
            );
        }

        Match envMatch = firstMatch(lines, MISSING_ENV.pattern());
        if (envMatch.line() != null && containsIgnoreCase(safeLog, "undefined")) {
            Matcher m = MISSING_ENV.matcher(envMatch.line());
            String varName = m.find() ? m.group() : "environment variable";
            return new ErrorDiagnosis(
                    "MISSING_ENV_VAR",
                    "Possible missing environment variable `" + varName + "`",
                    "Your code references `" + varName + "`, which may be undefined in this deployment.",
                    "Add `" + varName + "` under Project Settings → Environment Variables, then redeploy. (Remember: frontend env vars are public.)",
                    envMatch.lineNumber(),
                    envMatch.line(),
                    null
            );
        }

        Match genericError = firstMatch(lines, "error|ERROR|ERR!|failed|Exception");
        return new ErrorDiagnosis(
                errorCode != null && !errorCode.isBlank() ? errorCode : "BUILD_FAILED",
                "Build failed",
                "The build exited with a non-zero status code before producing a publishable site.",
                "Inspect the highlighted log line below—or click **Copy for AI Agent** to share the exact diagnostic report with your coding agent.",
                genericError.lineNumber(),
                genericError.line(),
                null
        );
    }

    private static String suggestAlternativeOutput(String configured, String log) {
        for (String candidate : List.of("dist", "build", "out")) {
            if (!candidate.equals(configured) && containsIgnoreCase(log, "FOUND_OUTPUT_DIR=" + candidate)) {
                return candidate;
            }
        }
        return null;
    }

    private static boolean containsIgnoreCase(String haystack, String needle) {
        return haystack.toLowerCase().contains(needle.toLowerCase());
    }

    private static Match firstMatch(String[] lines, String regex) {
        Pattern p = Pattern.compile(regex, Pattern.CASE_INSENSITIVE);
        for (int i = 0; i < lines.length; i++) {
            if (p.matcher(lines[i]).find()) {
                return new Match(i + 1, lines[i].trim());
            }
        }
        return new Match(null, null);
    }

    private record Match(Integer lineNumber, String line) {}
}
