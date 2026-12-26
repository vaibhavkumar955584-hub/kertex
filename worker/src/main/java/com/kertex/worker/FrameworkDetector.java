package com.kertex.worker;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import com.kertex.common.PreDeployWarning;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

public final class FrameworkDetector {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final Pattern NEXT_STATIC_EXPORT = Pattern.compile("output\\s*:\\s*['\"]export['\"]");

    private FrameworkDetector() {}

    public static DetectedProject detect(
            Path repoRoot,
            String rootDirOverride,
            String buildCmdOverride,
            String outputDirOverride
    ) throws IOException {
        String relRoot = sanitizeRootDir(rootDirOverride);
        Path effectiveRoot = repoRoot.resolve(relRoot).normalize();
        if (!effectiveRoot.startsWith(repoRoot.normalize())) {
            throw new IllegalArgumentException("rootDir escapes repository root: " + rootDirOverride);
        }
        if (!Files.isDirectory(effectiveRoot)) {
            throw new IllegalArgumentException("rootDir does not exist: " + relRoot);
        }

        List<PreDeployWarning> warnings = new ArrayList<>();
        Path packageJsonPath = effectiveRoot.resolve("package.json");

        if (!Files.exists(packageJsonPath)) {
            if (Files.exists(effectiveRoot.resolve("index.html"))) {
                String outDir = isBlank(outputDirOverride) ? "." : sanitizeRelativeSubpath(outputDirOverride);
                return new DetectedProject(
                        FrameworkType.PLAIN_HTML,
                        null,
                        effectiveRoot,
                        relRoot,
                        null,
                        null,
                        outDir,
                        warnings
                );
            }
            throw new MissingPackageJsonException("No package.json or index.html found in '" + relRoot + "'.");
        }

        // Detect package manager from lockfile priority: pnpm -> yarn -> npm
        List<PackageManager> foundLockfiles = new ArrayList<>();
        for (PackageManager pm : PackageManager.values()) {
            if (Files.exists(effectiveRoot.resolve(pm.getLockfile()))) {
                foundLockfiles.add(pm);
            }
        }
        PackageManager pm;
        String installCmd;
        if (foundLockfiles.isEmpty()) {
            pm = PackageManager.NPM;
            installCmd = pm.getFallbackInstallCommand();
            warnings.add(new PreDeployWarning(
                    "MISSING_LOCKFILE",
                    PreDeployWarning.Severity.WARNING,
                    "No lockfile found",
                    "No package-lock.json, pnpm-lock.yaml, or yarn.lock was found. Falling back to `npm install`, which may give different versions across builds.",
                    relRoot
            ));
        } else {
            pm = foundLockfiles.get(0);
            installCmd = pm.getInstallCommand();
            if (foundLockfiles.size() > 1) {
                warnings.add(new PreDeployWarning(
                        "MULTIPLE_LOCKFILES",
                        PreDeployWarning.Severity.WARNING,
                        "Multiple lockfiles detected",
                        "Found multiple lockfiles (" + foundLockfiles + "). Using " + pm.getLockfile() + " by priority.",
                        relRoot
                ));
            }
        }

        JsonNode pkg = MAPPER.readTree(packageJsonPath.toFile());
        FrameworkType framework = detectFramework(effectiveRoot, pkg);

        String defaultBuild = framework == FrameworkType.PLAIN_HTML ? null : buildCommandFor(pm, framework);
        String defaultOutput = framework == FrameworkType.ANGULAR
                ? detectAngularOutputDir(effectiveRoot)
                : framework.getDefaultOutputDir();

        String buildCmd = isBlank(buildCmdOverride) ? defaultBuild : buildCmdOverride.trim();
        String outputDir = isBlank(outputDirOverride) ? defaultOutput : sanitizeRelativeSubpath(outputDirOverride);

        return new DetectedProject(framework, pm, effectiveRoot, relRoot, installCmd, buildCmd, outputDir, warnings);
    }

    private static FrameworkType detectFramework(Path root, JsonNode pkg) throws IOException {
        if (hasDep(pkg, "vite")) {
            return FrameworkType.VITE;
        }
        if (hasDep(pkg, "react-scripts")) {
            return FrameworkType.CRA;
        }
        if (hasDep(pkg, "@angular/core")) {
            return FrameworkType.ANGULAR;
        }
        if (hasDep(pkg, "astro")) {
            return FrameworkType.ASTRO;
        }
        if (hasDep(pkg, "next") && isNextStaticExport(root)) {
            return FrameworkType.NEXT_EXPORT;
        }
        return FrameworkType.PLAIN_HTML;
    }

    private static boolean hasDep(JsonNode pkg, String name) {
        for (String section : List.of("dependencies", "devDependencies")) {
            JsonNode node = pkg.get(section);
            if (node != null && node.has(name)) {
                return true;
            }
        }
        return false;
    }

    private static boolean isNextStaticExport(Path root) throws IOException {
        for (String config : List.of("next.config.js", "next.config.mjs", "next.config.ts", "next.config.cjs")) {
            Path p = root.resolve(config);
            if (Files.exists(p)) {
                String content = Files.readString(p);
                if (NEXT_STATIC_EXPORT.matcher(content).find()) {
                    return true;
                }
            }
        }
        return false;
    }

    private static String detectAngularOutputDir(Path root) {
        Path angularJson = root.resolve("angular.json");
        if (!Files.exists(angularJson)) {
            return "dist";
        }
        try {
            JsonNode tree = MAPPER.readTree(angularJson.toFile());
            JsonNode projects = tree.get("projects");
            if (projects != null && projects.isObject()) {
                Iterator<Map.Entry<String, JsonNode>> fields = projects.fields();
                if (fields.hasNext()) {
                    Map.Entry<String, JsonNode> first = fields.next();
                    String projectName = first.getKey();
                    JsonNode outputPath = first.getValue()
                            .path("architect").path("build").path("options").path("outputPath");
                    if (outputPath.isTextual() && !outputPath.asText().isBlank()) {
                        return outputPath.asText() + "/browser";
                    }
                    return "dist/" + projectName + "/browser";
                }
            }
        } catch (IOException ignored) {
            // Fall back to default dist
        }
        return "dist";
    }

    private static String buildCommandFor(PackageManager pm, FrameworkType framework) {
        return switch (pm) {
            case PNPM -> "pnpm run build";
            case YARN -> "yarn build";
            case NPM -> framework.getDefaultBuildCommand() != null ? framework.getDefaultBuildCommand() : "npm run build";
        };
    }

    public static String sanitizeRootDir(String raw) {
        if (isBlank(raw) || ".".equals(raw.trim())) {
            return ".";
        }
        return sanitizeRelativeSubpath(raw);
    }

    public static String sanitizeRelativeSubpath(String raw) {
        String trimmed = raw.trim().replace('\\', '/');
        while (trimmed.startsWith("/")) {
            trimmed = trimmed.substring(1);
        }
        if (trimmed.contains("..")) {
            throw new IllegalArgumentException("Path must not contain '..': " + raw);
        }
        return trimmed.isBlank() ? "." : trimmed;
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    public static class MissingPackageJsonException extends RuntimeException {
        public MissingPackageJsonException(String message) {
            super(message);
        }
    }
}
