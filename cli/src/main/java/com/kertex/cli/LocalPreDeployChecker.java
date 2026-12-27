package com.kertex.cli;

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
 * Local pre-deploy scanner used by {@code kertex check}.
 * Never uploads files and never echoes matched secret values.
 */
public final class LocalPreDeployChecker {

    private static final long MAX_SCAN_FILE_BYTES = 1_048_576; // 1 MiB
    private static final int MAX_NESTED_DEPTH = 3;

    private static final Set<String> IGNORED_DIRS = Set.of(
            ".git", "node_modules", "dist", "build", "out", ".next", ".turbo", ".cache", "coverage"
    );

    private static final Set<String> SAFE_ENV_TEMPLATES = Set.of(
            ".env.example", ".env.sample", ".env.template", ".env.dist"
    );

    private static final Set<String> SOURCE_EXTENSIONS = Set.of(
            ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".vue", ".svelte", ".astro"
    );

    private static final Set<String> TEXT_EXTENSIONS = Set.of(
            ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".vue", ".svelte", ".astro",
            ".json", ".html", ".css", ".scss", ".yaml", ".yml", ".toml", ".sh", ".env", ".txt", ".md"
    );

    private static final List<String> IMPORT_EXTENSIONS = List.of(
            ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".json", ".vue", ".svelte", ".astro",
            ".css", ".scss", ".sass", ".less"
    );

    private static final Pattern OPENAI_ENV_PATTERN = Pattern.compile("\\bOPENAI_API_KEY\\s*=\\s*\\S+");
    private static final Pattern SK_KEY_PATTERN = Pattern.compile("\\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}");
    private static final Pattern AWS_KEY_PATTERN = Pattern.compile("\\bAKIA[0-9A-Z]{16}\\b");
    private static final Pattern PRIVATE_KEY_PATTERN = Pattern.compile("-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----");
    private static final Pattern LOCALHOST_URL_PATTERN = Pattern.compile("https?://(?:localhost|127\\.0\\.0\\.1):\\d+[^\\s'\"`)]*");
    private static final Pattern RELATIVE_IMPORT_PATTERN = Pattern.compile(
            "(?:\\bimport\\s+(?:[^'\"`;]*?\\s+from\\s+)?|\\bexport\\s+[^'\"`;]*?\\s+from\\s+|\\brequire\\s*\\(\\s*)['\"](\\.{1,2}/[^'\"`]+)['\"]"
    );

    private LocalPreDeployChecker() {}

    public static List<PreDeployWarning> scan(Path projectDir) {
        List<PreDeployWarning> warnings = new ArrayList<>();
        if (projectDir == null || !Files.isDirectory(projectDir)) {
            warnings.add(new PreDeployWarning(
                    "DIRECTORY_NOT_FOUND",
                    PreDeployWarning.Severity.CRITICAL,
                    "Project directory not found",
                    "Path '" + projectDir + "' does not exist or is not a directory.",
                    String.valueOf(projectDir)
            ));
            return warnings;
        }

        Path normRoot = projectDir.toAbsolutePath().normalize();
        scanEnvAndSecrets(normRoot, warnings);
        scanLocalhostUrls(normRoot, warnings);
        scanImportCaseMismatches(normRoot, warnings);
        scanNestedPackageJson(normRoot, warnings);
        scanMissingLockfile(normRoot, warnings);
        return deduplicate(warnings);
    }

    public static boolean hasBlockingIssues(List<PreDeployWarning> warnings, boolean strict) {
        for (PreDeployWarning w : warnings) {
            if (w.severity() == PreDeployWarning.Severity.CRITICAL) {
                return true;
            }
            if (strict && w.severity() == PreDeployWarning.Severity.WARNING) {
                return true;
            }
        }
        return false;
    }

    private static void scanEnvAndSecrets(Path root, List<PreDeployWarning> warnings) {
        try {
            Files.walkFileTree(root, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                    if (!dir.equals(root) && IGNORED_DIRS.contains(dir.getFileName().toString())) {
                        return FileVisitResult.SKIP_SUBTREE;
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                    if (!attrs.isRegularFile()) {
                        return FileVisitResult.CONTINUE;
                    }
                    String name = file.getFileName().toString();
                    String rel = toRelativePosix(root, file);

                    if (isCommittedEnvFile(name)) {
                        warnings.add(new PreDeployWarning(
                                "COMMITTED_ENV_FILE",
                                PreDeployWarning.Severity.CRITICAL,
                                "Committed .env file detected",
                                "Environment file '" + rel + "' is in your project folder. Remove it from git and store secrets in Kertex project settings.",
                                rel
                        ));
                    }

                    if (attrs.size() <= MAX_SCAN_FILE_BYTES && isTextFile(name)) {
                        String content = readUtf8Safe(file);
                        if (content != null && containsSecretPattern(content)) {
                            warnings.add(new PreDeployWarning(
                                    "SECRET_PATTERN_DETECTED",
                                    PreDeployWarning.Severity.CRITICAL,
                                    "Possible secret or API key detected",
                                    "File '" + rel + "' appears to contain a hardcoded secret or private key. Move it to Kertex environment variables and rotate the key.",
                                    rel
                            ));
                        }
                    }
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException ignored) {
            // Skip unreadable subtrees
        }
    }

    private static void scanLocalhostUrls(Path root, List<PreDeployWarning> warnings) {
        Path srcDir = root.resolve("src");
        if (!Files.isDirectory(srcDir)) {
            return;
        }
        try {
            Files.walkFileTree(srcDir, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                    if (!dir.equals(srcDir) && IGNORED_DIRS.contains(dir.getFileName().toString())) {
                        return FileVisitResult.SKIP_SUBTREE;
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                    if (!attrs.isRegularFile() || attrs.size() > MAX_SCAN_FILE_BYTES) {
                        return FileVisitResult.CONTINUE;
                    }
                    if (!hasExtension(file.getFileName().toString(), SOURCE_EXTENSIONS)) {
                        return FileVisitResult.CONTINUE;
                    }
                    String content = readUtf8Safe(file);
                    if (content != null && LOCALHOST_URL_PATTERN.matcher(content).find()) {
                        String rel = toRelativePosix(root, file);
                        warnings.add(new PreDeployWarning(
                                "HARDCODED_LOCALHOST_URL",
                                PreDeployWarning.Severity.WARNING,
                                "Hardcoded localhost URL in source",
                                "File '" + rel + "' references localhost or 127.0.0.1. Deployed users will not be able to reach your local machine; use an environment variable.",
                                rel
                        ));
                    }
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException ignored) {
            // Skip unreadable subtrees
        }
    }

    private static void scanImportCaseMismatches(Path root, List<PreDeployWarning> warnings) {
        Path srcDir = root.resolve("src");
        if (!Files.isDirectory(srcDir)) {
            return;
        }
        Map<Path, Map<String, String>> dirListingCache = new HashMap<>();
        try {
            Files.walkFileTree(srcDir, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                    if (!dir.equals(srcDir) && IGNORED_DIRS.contains(dir.getFileName().toString())) {
                        return FileVisitResult.SKIP_SUBTREE;
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                    if (!attrs.isRegularFile() || attrs.size() > MAX_SCAN_FILE_BYTES) {
                        return FileVisitResult.CONTINUE;
                    }
                    if (!hasExtension(file.getFileName().toString(), SOURCE_EXTENSIONS)) {
                        return FileVisitResult.CONTINUE;
                    }
                    String content = readUtf8Safe(file);
                    if (content == null) {
                        return FileVisitResult.CONTINUE;
                    }
                    Matcher matcher = RELATIVE_IMPORT_PATTERN.matcher(content);
                    while (matcher.find()) {
                        String importSpec = matcher.group(1);
                        String mismatch = findCaseMismatch(file.getParent(), importSpec, dirListingCache);
                        if (mismatch != null) {
                            String rel = toRelativePosix(root, file);
                            warnings.add(new PreDeployWarning(
                                    "IMPORT_CASE_MISMATCH",
                                    PreDeployWarning.Severity.CRITICAL,
                                    "Import path case mismatch",
                                    "File '" + rel + "' imports '" + importSpec + "' but disk entry is '" + mismatch
                                            + "'. This works on Windows/macOS but fails on Linux Docker builds.",
                                    rel
                            ));
                        }
                    }
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException ignored) {
            // Skip unreadable subtrees
        }
    }

    private static void scanNestedPackageJson(Path root, List<PreDeployWarning> warnings) {
        if (Files.isRegularFile(root.resolve("package.json"))) {
            return;
        }
        try {
            Files.walkFileTree(root, Set.of(), MAX_NESTED_DEPTH, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                    if (!dir.equals(root) && IGNORED_DIRS.contains(dir.getFileName().toString())) {
                        return FileVisitResult.SKIP_SUBTREE;
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                    if (attrs.isRegularFile() && "package.json".equals(file.getFileName().toString())
                            && !file.getParent().equals(root)) {
                        String rel = toRelativePosix(root, file);
                        String relDir = toRelativePosix(root, file.getParent());
                        warnings.add(new PreDeployWarning(
                                "NESTED_PACKAGE_JSON",
                                PreDeployWarning.Severity.WARNING,
                                "Nested package.json found",
                                "No package.json exists at root, but one was found at '" + rel
                                        + "'. Set rootDir to '" + relDir + "' in project settings.",
                                rel
                        ));
                    }
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException ignored) {
            // Skip unreadable subtrees
        }
    }

    private static void scanMissingLockfile(Path root, List<PreDeployWarning> warnings) {
        if (!Files.isRegularFile(root.resolve("package.json"))) {
            return;
        }
        boolean hasLockfile = Files.isRegularFile(root.resolve("package-lock.json"))
                || Files.isRegularFile(root.resolve("pnpm-lock.yaml"))
                || Files.isRegularFile(root.resolve("yarn.lock"))
                || Files.isRegularFile(root.resolve("bun.lockb"))
                || Files.isRegularFile(root.resolve("bun.lock"));
        if (!hasLockfile) {
            warnings.add(new PreDeployWarning(
                    "MISSING_LOCKFILE",
                    PreDeployWarning.Severity.WARNING,
                    "Missing lockfile",
                    "package.json was found without package-lock.json, pnpm-lock.yaml, yarn.lock, or bun.lock. Commit a lockfile for reproducible builds.",
                    "package.json"
            ));
        }
    }

    private static String findCaseMismatch(Path baseDir, String importSpec, Map<Path, Map<String, String>> cache) {
        if (baseDir == null || importSpec == null || importSpec.isBlank()) {
            return null;
        }
        String[] parts = importSpec.split("/");
        Path current = baseDir.normalize();
        for (int i = 0; i < parts.length; i++) {
            String segment = parts[i];
            if (segment.isEmpty() || ".".equals(segment)) {
                continue;
            }
            if ("..".equals(segment)) {
                current = current.getParent();
                if (current == null) {
                    return null;
                }
                continue;
            }
            Map<String, String> entries = cache.computeIfAbsent(current, LocalPreDeployChecker::listExactEntries);
            if (entries.containsValue(segment)) {
                current = current.resolve(segment);
                continue;
            }
            String lower = segment.toLowerCase(Locale.ROOT);
            if (entries.containsKey(lower)) {
                return entries.get(lower);
            }
            if (i == parts.length - 1) {
                for (String ext : IMPORT_EXTENSIONS) {
                    String candidate = segment + ext;
                    if (entries.containsValue(candidate)) {
                        return null;
                    }
                    String candidateLower = candidate.toLowerCase(Locale.ROOT);
                    if (entries.containsKey(candidateLower)) {
                        return entries.get(candidateLower);
                    }
                }
            }
            return null;
        }
        return null;
    }

    private static Map<String, String> listExactEntries(Path dir) {
        Map<String, String> map = new HashMap<>();
        try (Stream<Path> stream = Files.list(dir)) {
            stream.forEach(p -> {
                String name = p.getFileName().toString();
                map.putIfAbsent(name.toLowerCase(Locale.ROOT), name);
            });
        } catch (IOException ignored) {
            // Unreadable directory
        }
        return map;
    }

    private static boolean isCommittedEnvFile(String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (SAFE_ENV_TEMPLATES.contains(lower)) {
            return false;
        }
        return lower.equals(".env") || lower.startsWith(".env.");
    }

    private static boolean isTextFile(String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (lower.equals(".env") || lower.startsWith(".env.")) {
            return true;
        }
        return hasExtension(lower, TEXT_EXTENSIONS);
    }

    private static boolean hasExtension(String fileName, Set<String> extensions) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        int dot = lower.lastIndexOf('.');
        if (dot < 0) {
            return false;
        }
        return extensions.contains(lower.substring(dot));
    }

    private static boolean containsSecretPattern(String content) {
        return OPENAI_ENV_PATTERN.matcher(content).find()
                || SK_KEY_PATTERN.matcher(content).find()
                || AWS_KEY_PATTERN.matcher(content).find()
                || PRIVATE_KEY_PATTERN.matcher(content).find();
    }

    private static String readUtf8Safe(Path file) {
        try {
            return Files.readString(file, StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        }
    }

    private static String toRelativePosix(Path root, Path file) {
        return root.relativize(file).toString().replace('\\', '/');
    }

    private static List<PreDeployWarning> deduplicate(List<PreDeployWarning> warnings) {
        Set<String> seen = new LinkedHashSet<>();
        List<PreDeployWarning> unique = new ArrayList<>();
        for (PreDeployWarning w : warnings) {
            String key = w.code() + "|" + w.filePath() + "|" + w.detail();
            if (seen.add(key)) {
                unique.add(w);
            }
        }
        return unique;
    }
}
