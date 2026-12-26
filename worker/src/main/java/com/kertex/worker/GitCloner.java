package com.kertex.worker;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Shallow-clones a repository into an isolated workspace directory using ProcessBuilder
 * (no shell interpolation).
 */
public final class GitCloner {

    public static final long DEFAULT_MAX_REPO_BYTES = 500L * 1024 * 1024; // 500 MiB

    private static final Pattern COMMIT_NOT_FOUND_PATTERN = Pattern.compile(
            "not found in upstream origin"
                    + "|couldn't find remote ref"
                    + "|remote branch .* not found"
                    + "|did not match any file\\(s\\) known to git"
                    + "|is not a commit"
                    + "|reference is not a tree"
                    + "|could not parse object"
                    + "|bad object"
                    + "|no such ref"
                    + "|unable to read tree"
                    + "|upload-pack: not our ref",
            Pattern.CASE_INSENSITIVE
    );

    private final long timeoutSeconds;
    private final long maxRepoBytes;

    public GitCloner(long timeoutSeconds) {
        this(timeoutSeconds, DEFAULT_MAX_REPO_BYTES);
    }

    public GitCloner(long timeoutSeconds, long maxRepoBytes) {
        this.timeoutSeconds = timeoutSeconds;
        this.maxRepoBytes = maxRepoBytes;
    }

    public CloneResult cloneShallow(String repoUrl, String ref, Path targetDir) throws IOException, InterruptedException {
        if (repoUrl == null || repoUrl.isBlank()) {
            throw new IllegalArgumentException("repoUrl cannot be blank");
        }
        if (repoUrl.startsWith("-")) {
            throw new IllegalArgumentException("Invalid repoUrl");
        }
        Files.createDirectories(targetDir.getParent());

        List<String> cmd;
        if (ref != null && !ref.isBlank()) {
            if (ref.startsWith("-")) {
                throw new IllegalArgumentException("Invalid git ref");
            }
            cmd = List.of("git", "clone", "--config", "transfer.fsckObjects=true", "--depth", "1", "--branch", ref, "--single-branch", repoUrl, targetDir.toString());
        } else {
            cmd = List.of("git", "clone", "--config", "transfer.fsckObjects=true", "--depth", "1", repoUrl, targetDir.toString());
        }

        CommandResult res = run(cmd, null, timeoutSeconds);
        if (res.exitCode() != 0) {
            if (isCommitNotFoundOutput(res.output())) {
                throw new CommitNotFoundException(
                        "COMMIT_NOT_FOUND: Requested branch or commit could not be found (it may have been deleted or force-pushed). " + res.output().trim()
                );
            }
            throw new IOException("Git clone failed (exit " + res.exitCode() + "): " + res.output());
        }

        long repoSize = computeDirectorySize(targetDir);
        if (repoSize > maxRepoBytes) {
            throw new IOException("REPO_TOO_LARGE: Cloned repository exceeds maximum allowed size (" + maxRepoBytes + " bytes).");
        }

        CommandResult shaRes = run(List.of("git", "-C", targetDir.toString(), "rev-parse", "--short", "HEAD"), null, 15);
        String sha = shaRes.exitCode() == 0 ? shaRes.output().trim() : "unknown";
        return new CloneResult(targetDir, sha, res.output());
    }

    public static boolean isCommitNotFoundOutput(String output) {
        return output != null && COMMIT_NOT_FOUND_PATTERN.matcher(output).find();
    }

    public static long computeDirectorySize(Path dir) throws IOException {
        long[] total = {0L};
        Files.walkFileTree(dir, new SimpleFileVisitor<>() {
            @Override
            public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) {
                if (attrs.isRegularFile() && !Files.isSymbolicLink(file)) {
                    total[0] += attrs.size();
                }
                return FileVisitResult.CONTINUE;
            }
        });
        return total[0];
    }

    public static class CommitNotFoundException extends IOException {
        public CommitNotFoundException(String message) {
            super(message);
        }
    }

    private static CommandResult run(List<String> command, Path cwd, long timeoutSec) throws IOException, InterruptedException {
        ProcessBuilder pb = new ProcessBuilder(command);
        pb.redirectErrorStream(true);
        if (cwd != null) {
            pb.directory(cwd.toFile());
        }
        Process p = pb.start();
        StringBuilder out = new StringBuilder();
        Thread reader = new Thread(() -> {
            try (BufferedReader br = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    if (out.length() < 128_000) {
                        out.append(line).append('\n');
                    }
                }
            } catch (IOException ignored) {
            }
        });
        reader.start();

        boolean finished = p.waitFor(timeoutSec, TimeUnit.SECONDS);
        if (!finished) {
            p.destroyForcibly();
            reader.join(2000);
            return new CommandResult(124, out + "\nTimed out after " + timeoutSec + "s\n");
        }
        reader.join(2000);
        return new CommandResult(p.exitValue(), out.toString());
    }

    public record CloneResult(Path repoDir, String commitSha, String log) {}
    private record CommandResult(int exitCode, String output) {}
}
