package com.kertex.worker;

import com.kertex.common.PackageManager;
import com.kertex.common.PreDeployWarning;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Scans a repository directory before/during build for common deployment risks
 * and Linux build-breaker issues.
 */
public final class PreDeployScanner {

    private static final long MAX_SCAN_FILE_BYTES = 1_048_576; // 1 MiB
    private static final int MAX_NESTED_SCAN_DEPTH = 3;

    private static final Set<String> IGNORED_DIRS = Set.of(
            ".git", "node_modules", "dist", "build", "out", ".next", ".turbo", ".cache", "coverage"
    );

    private static final Set<String> SAFE_ENV_TEMPLATES = Set.of(
            ".env.example", ".env.sample", ".env.template", ".env.dist"
    );

    private static final Set<String> SOURCE_EXTENSIONS = Set.of(
            ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".vue", ".svelte", ".astro"
    );

    private static final Set<String> TEXT_SCAN_EXTENSIONS = Set.of(
            ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".vue", ".svelte", ".astro",
            ".json", ".html", ".css", ".scss", ".yaml", ".yml", ".toml", ".sh", ".env", ".txt", ".md"
    );

    private static final List<String> IMPORT_EXTENSIONS = List.of(
            ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".json", ".vue", ".svelte", ".astro",
            ".css", ".scss", ".sass", ".less"
    );

    // Secret patterns — never echo matched values into warnings!
    private static final Pattern OPENAI_ENV_PATTERN = Pattern.compile("\\bOPENAI_API_KEY\\s*=\\s*\\S+");
    private static final Pattern SK_KEY_PATTERN = Pattern.compile("\\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}");
    private static final Pattern AWS_KEY_PATTERN = Pattern.compile("\\bAKIA[0-9A-Z]{16}\\b");
    private static final Pattern PRIVATE_KEY_PATTERN = Pattern.compile("-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|\\bPRIVATE KEY\\b");

    // Hardcoded localhost / loopback URLs
    private static final Pattern LOCALHOST_URL_PATTERN = Pattern.compile("https?://(?:localhost|127\\.0\\.0\\.1):\\d+[^\\s'\"`)]*");

    // Relative import / export / require statements
    private static final Pattern RELATIVE_IMPORT_PATTERN = Pattern.compile(
            "(?:\\bimport\\s+(?:[^'\"`;]*?\\s+from\\s+)?|\\bexport\\s+[^'\"`;]*?\\s+from\\s+|\\brequire\\s*\\(\\s*)['\"](\\.{1,2}/[^'\"`]+)['\"]"
    );

    private PreDeployScanner() {}

    public static List<PreDeployWarning> scan(Path repoRoot) {
        return scan(repoRoot, repoRoot);
    }

    public static List<PreDeployWarning> scan(Path repoRoot, Path effectiveRoot) {
        List<PreDeployWarning> warnings = new ArrayList<>();
        if (repoRoot == null || !Files.isDirectory(repoRoot)) {
            return warnings;
        }
        Path normRepo = repoRoot.toAbsolutePath().normalize();
        Path normEffective = (effectiveRoot != null && Files.isDirectory(effectiveRoot))
                ? effectiveRoot.toAbsolutePath().normalize()
                : normRepo;

        scanEnvAndSecrets(normRepo, warnings);
        scanLocalhostUrls(normRepo, normEffective, warnings);
        scanImportCaseMismatches(normRepo, normEffective, warnings);
        scanNestedPackageJson(normRepo, normEffective, warnings);
        scanMissingLockfile(normRepo, normEffective, warnings);

        return deduplicate(warnings);
    }

    private static void scanEnvAndSecrets(Path repoRoot, List<PreDeployWarning> warnings) {
        try {
            Files.walkFileTree(repoRoot, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                    if (!dir.equals(repoRoot) && IGNORED_DIRS.contains(dir.getFileName().toString())) {
                        return FileVisitResult.SKIP_SUBTREE;
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                    if (!attrs.isRegularFile()) {
                        return FileVisitResult.CONTINUE;
                    }
                    String fileName = file.getFileName().toString();
                    String relPath = toRelativePosix(repoRoot, file);

                    if (isCommittedEnvFile(fileName)) {
                        warnings.add(new PreDeployWarning(
                                "COMMITTED_ENV_FILE",
                                PreDeployWarning.Severity.CRITICAL,
                                "Committed .env file detected",
                                "Environment file '" + relPath + "' is present in the repository. Add .env files to .gitignore and configure secrets in Kertex project settings instead.",
                                relPath
                        ));
                    }

                    if (attrs.size() <= MAX_SCAN_FILE_BYTES && shouldScanForSecrets(fileName)) {
                        String content = readStringQuietly(file);
                        if (content != null) {
                            String matchedLabel = detectSecretPattern(content);
                            if (matchedLabel != null) {
                                warnings.add(new PreDeployWarning(
                                        "SECRET_PATTERN_DETECTED",
                                        PreDeployWarning.Severity.CRITICAL,
                                        "Potential secret committed in source",
                                        "Detected possible secret pattern (" + matchedLabel + ") in '" + relPath + "'. Rotate the credential immediately and move it to environment variables.",
                                        relPath
                                ));
                            }
                        }
                    }
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException ignored) {
            // Best-effort scan
        }
    }

    private static boolean isCommittedEnvFile(String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (SAFE_ENV_TEMPLATES.contains(lower)) {
            return false;
        }
        return lower.equals(".env") || lower.startsWith(".env.");
    }

    private static boolean shouldScanForSecrets(String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".lock") || lower.equals("package-lock.json") || lower.equals("pnpm-lock.yaml") || lower.equals("yarn.lock")) {
            return false;
        }
        if (lower.equals(".env") || lower.startsWith(".env.")) {
            return !SAFE_ENV_TEMPLATES.contains(lower);
        }
        for (String ext : TEXT_SCAN_EXTENSIONS) {
            if (lower.endsWith(ext)) {
                return true;
            }
        }
        return false;
    }

    private static String detectSecretPattern(String content) {
        if (PRIVATE_KEY_PATTERN.matcher(content).find()) {
            return "PRIVATE KEY";
        }
        if (AWS_KEY_PATTERN.matcher(content).find()) {
            return "AWS Access Key (AKIA...)";
        }
        if (OPENAI_ENV_PATTERN.matcher(content).find()) {
            return "OPENAI_API_KEY=";
        }
        if (SK_KEY_PATTERN.matcher(content).find()) {
            return "sk-... secret key";
        }
        return null;
    }

    private static void scanLocalhostUrls(Path repoRoot, Path effectiveRoot, List<PreDeployWarning> warnings) {
        Path srcDir = effectiveRoot.resolve("src");
        if (!Files.isDirectory(srcDir)) {
            return;
        }
        try {
            Files.walkFileTree(srcDir, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                    if (IGNORED_DIRS.contains(dir.getFileName().toString())) {
                        return FileVisitResult.SKIP_SUBTREE;
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                    if (!attrs.isRegularFile() || attrs.size() > MAX_SCAN_FILE_BYTES) {
                        return FileVisitResult.CONTINUE;
                    }
                    String lower = file.getFileName().toString().toLowerCase(Locale.ROOT);
                    if (!hasExtension(lower, SOURCE_EXTENSIONS) && !lower.endsWith(".json") && !lower.endsWith(".html")) {
                        return FileVisitResult.CONTINUE;
                    }
                    String content = readStringQuietly(file);
                    if (content == null) {
                        return FileVisitResult.CONTINUE;
                    }
                    Matcher m = LOCALHOST_URL_PATTERN.matcher(content);
                    if (m.find()) {
                        String relPath = toRelativePosix(repoRoot, file);
                        warnings.add(new PreDeployWarning(
                                "HARDCODED_LOCALHOST_URL",
                                PreDeployWarning.Severity.WARNING,
                                "Hardcoded localhost URL in src/",
                                "Found '" + m.group() + "' in '" + relPath + "'. Localhost URLs will not work for users in production; use an environment variable (e.g. VITE_API_URL) instead.",
                                relPath
                        ));
                    }
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException ignored) {
            // Best-effort scan
        }
    }

    private static void scanImportCaseMismatches(Path repoRoot, Path effectiveRoot, List<PreDeployWarning> warnings) {
        Map<Path, Map<String, String>> dirListingCache = new HashMap<>();
        try {
            Files.walkFileTree(effectiveRoot, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                    if (!dir.equals(effectiveRoot) && IGNORED_DIRS.contains(dir.getFileName().toString())) {
                        return FileVisitResult.SKIP_SUBTREE;
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                    if (!attrs.isRegularFile() || attrs.size() > MAX_SCAN_FILE_BYTES) {
                        return FileVisitResult.CONTINUE;
                    }
                    String lower = file.getFileName().toString().toLowerCase(Locale.ROOT);
                    if (!hasExtension(lower, SOURCE_EXTENSIONS)) {
                        return FileVisitResult.CONTINUE;
                    }
                    String content = readStringQuietly(file);
                    if (content == null) {
                        return FileVisitResult.CONTINUE;
                    }
                    String relPath = toRelativePosix(repoRoot, file);
                    Path baseDir = file.getParent();
                    Matcher m = RELATIVE_IMPORT_PATTERN.matcher(content);
                    while (m.find()) {
                        String specifier = m.group(1);
                        String mismatch = findCaseMismatch(baseDir, specifier, dirListingCache);
                        if (mismatch != null) {
                            warnings.add(new PreDeployWarning(
                                    "IMPORT_CASE_MISMATCH",
                                    PreDeployWarning.Severity.CRITICAL,
                                    "Import path case mismatch",
                                    "Import '" + specifier + "' in '" + relPath + "' does not match actual disk casing ('" + mismatch + "'). This may work on Windows/macOS but will fail in Linux Docker builds.",
                                    relPath
                            ));
                        }
                    }
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException ignored) {
            // Best-effort scan
        }
    }

    /**
     * Checks each segment of a relative import specifier against the real directory entries on disk
     * (case-sensitive comparison) so mismatches are detected even on Windows/macOS.
     *
     * @return the actual disk path/name when a case mismatch is found, or null if exact match / unresolved.
     */
    private static String findCaseMismatch(Path startDir, String specifier, Map<Path, Map<String, String>> cache) {
        String cleanSpec = specifier;
        int qIdx = cleanSpec.indexOf('?');
        if (qIdx >= 0) {
            cleanSpec = cleanSpec.substring(0, qIdx);
        }
        String[] parts = cleanSpec.split("/");
        Path current = startDir.toAbsolutePath().normalize();
        boolean hadMismatch = false;
        StringBuilder actualPath = new StringBuilder();

        for (int i = 0; i < parts.length; i++) {
            String part = parts[i];
            if (part.isEmpty() || ".".equals(part)) {
                continue;
            }
            if ("..".equals(part)) {
                if (current.getParent() != null) {
                    current = current.getParent();
                }
                if (actualPath.length() > 0) {
                    actualPath.append('/');
                }
                actualPath.append("..");
                continue;
            }

            Map<String, String> entries = getDirectoryEntries(current, cache);
            boolean isLast = (i == parts.length - 1);

            String exact = entries.get(part);
            if (exact != null) {
                current = current.resolve(exact);
                appendSegment(actualPath, exact);
                continue;
            }

            // Try case-insensitive match for exact segment name
            String caseInsensitiveMatch = findIgnoreCase(entries, part);
            if (caseInsensitiveMatch != null) {
                hadMismatch = true;
                current = current.resolve(caseInsensitiveMatch);
                appendSegment(actualPath, caseInsensitiveMatch);
                continue;
            }

            if (isLast) {
                // Try resolving with common JS/TS/style extensions
                String resolved = resolveWithExtension(entries, part);
                if (resolved != null) {
                    String expectedWithoutExt = stripKnownExtension(resolved);
                    if (!expectedWithoutExt.equals(part) && expectedWithoutExt.equalsIgnoreCase(part)) {
                        hadMismatch = true;
                    }
                    appendSegment(actualPath, resolved);
                    break;
                }
                // Try directory index files (rarely mismatches on index name itself, but catches earlier dir mismatch)
                return null;
            }
            return null;
        }

        return hadMismatch ? actualPath.toString() : null;
    }

    private static Map<String, String> getDirectoryEntries(Path dir, Map<Path, Map<String, String>> cache) {
        return cache.computeIfAbsent(dir, d -> {
            Map<String, String> map = new HashMap<>();
            if (!Files.isDirectory(d)) {
                return map;
            }
            try (Stream<Path> list = Files.list(d)) {
                for (Path p : list.toList()) {
                    String name = p.getFileName().toString();
                    map.put(name, name);
                }
            } catch (IOException ignored) {
                // ignore unreadable dir
            }
            return map;
        });
    }

    private static String findIgnoreCase(Map<String, String> entries, String target) {
        for (String name : entries.keySet()) {
            if (name.equalsIgnoreCase(target)) {
                return name;
            }
        }
        return null;
    }

    private static String resolveWithExtension(Map<String, String> entries, String baseName) {
        for (String ext : IMPORT_EXTENSIONS) {
            String exact = entries.get(baseName + ext);
            if (exact != null) {
                return exact;
            }
        }
        for (String ext : IMPORT_EXTENSIONS) {
            String ci = findIgnoreCase(entries, baseName + ext);
            if (ci != null) {
                return ci;
            }
        }
        return null;
    }

    private static String stripKnownExtension(String name) {
        int dot = name.lastIndexOf('.');
        return dot > 0 ? name.substring(0, dot) : name;
    }

    private static void appendSegment(StringBuilder sb, String segment) {
        if (sb.length() > 0) {
            sb.append('/');
        }
        sb.append(segment);
    }

    private static void scanNestedPackageJson(Path repoRoot, Path effectiveRoot, List<PreDeployWarning> warnings) {
        if (Files.exists(effectiveRoot.resolve("package.json"))) {
            return;
        }
        List<String> nestedDirs = new ArrayList<>();
        try {
            Files.walkFileTree(effectiveRoot, Set.of(), MAX_NESTED_SCAN_DEPTH, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                    if (!dir.equals(effectiveRoot) && IGNORED_DIRS.contains(dir.getFileName().toString())) {
                        return FileVisitResult.SKIP_SUBTREE;
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                    if (!file.getParent().equals(effectiveRoot) && "package.json".equals(file.getFileName().toString())) {
                        nestedDirs.add(toRelativePosix(repoRoot, file.getParent()));
                    }
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException ignored) {
            // Best-effort scan
        }

        for (String nestedDir : nestedDirs) {
            warnings.add(new PreDeployWarning(
                    "NESTED_PACKAGE_JSON",
                    PreDeployWarning.Severity.WARNING,
                    "Nested package.json detected",
                    "No package.json was found at the project root, but one exists in '" + nestedDir + "/package.json'. Set root_dir to '" + nestedDir + "' to build that app.",
                    nestedDir + "/package.json"
            ));
        }
    }

    private static void scanMissingLockfile(Path repoRoot, Path effectiveRoot, List<PreDeployWarning> warnings) {
        if (!Files.exists(effectiveRoot.resolve("package.json"))) {
            return;
        }
        for (PackageManager pm : PackageManager.values()) {
            if (Files.exists(effectiveRoot.resolve(pm.getLockfile()))) {
                return;
            }
        }
        String relRoot = toRelativePosix(repoRoot, effectiveRoot);
        warnings.add(new PreDeployWarning(
                "MISSING_LOCKFILE",
                PreDeployWarning.Severity.WARNING,
                "No lockfile found",
                "No package-lock.json, pnpm-lock.yaml, or yarn.lock was found. Falling back to `npm install`, which may give different versions across builds.",
                relRoot.isEmpty() ? "." : relRoot
        ));
    }

    private static List<PreDeployWarning> deduplicate(List<PreDeployWarning> warnings) {
        Set<String> seen = new LinkedHashSet<>();
        List<PreDeployWarning> result = new ArrayList<>();
        for (PreDeployWarning w : warnings) {
            String key = w.code() + "|" + (w.filePath() == null ? "" : w.filePath()) + "|" + w.title();
            if (seen.add(key)) {
                result.add(w);
            }
        }
        return result;
    }

    private static boolean hasExtension(String lowerName, Set<String> extensions) {
        for (String ext : extensions) {
            if (lowerName.endsWith(ext)) {
                return true;
            }
        }
        return false;
    }

    private static String toRelativePosix(Path root, Path target) {
        return root.relativize(target.toAbsolutePath().normalize()).toString().replace('\\', '/');
    }

    private static String readStringQuietly(Path file) {
        try {
            return Files.readString(file, StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        }
    }
}
