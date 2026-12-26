package com.kertex.worker;

import com.kertex.common.DeploymentStatus;
import com.kertex.common.ErrorDiagnosis;
import com.kertex.common.ErrorExplainer;
import com.kertex.common.ErrorPromptExporter;
import com.kertex.common.FrameworkType;
import com.kertex.common.PreDeployWarning;
import com.kertex.common.QueueContract;
import com.kertex.common.SlugValidator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

/**
 * Runs a single frontend build inside an ephemeral, hardened, non-root Docker container.
 * Never mounts the Docker socket or host folders into the build container.
 */
public final class DockerBuildRunner {

    private static final Logger log = LoggerFactory.getLogger(DockerBuildRunner.class);
    private static final int MAX_LOG_CHARS = 512_000;
    private static final long BUILD_TIMEOUT_SECONDS = 600; // 10 minutes
    private static final long DEFAULT_MIN_FREE_BYTES = 512L * 1024 * 1024; // 512 MiB
    private static final int DEFAULT_KEEP_RECENT_RELEASES = 5;

    private final String buildImage;
    private final Path sitesRoot;
    private final String buildNetwork;
    private final AtomicPublisher publisher;
    private final GitCloner gitCloner;

    public DockerBuildRunner(String buildImage, Path sitesRoot) {
        this(buildImage, sitesRoot, System.getenv("KERTEX_BUILD_NETWORK"));
    }

    public DockerBuildRunner(String buildImage, Path sitesRoot, String buildNetwork) {
        this.buildImage = buildImage;
        this.sitesRoot = sitesRoot.toAbsolutePath().normalize();
        this.buildNetwork = (buildNetwork != null && !buildNetwork.isBlank()) ? buildNetwork.trim() : null;
        this.publisher = new AtomicPublisher(this.sitesRoot);
        this.gitCloner = new GitCloner(120);
    }

    public BuildResult run(BuildRequest req) {
        return run(req, null);
    }

    public BuildResult run(BuildRequest req, Consumer<String> logSink) {
        Instant startedAt = Instant.now();
        StringBuilder logBuf = new StringBuilder();
        boolean[] truncated = {false};
        List<PreDeployWarning> warnings = new ArrayList<>();
        String containerName = "kertex-build-" + req.deploymentId().replaceAll("[^a-zA-Z0-9_-]", "");
        Path workspace = null;
        DetectedProject detected = null;
        String commitSha = "unknown";

        try {
            SlugValidator.requireValid(req.slug());
            try {
                ReleasePruner.PruneResult prune = ReleasePruner.pruneIfLowDiskSpace(
                        sitesRoot, DEFAULT_MIN_FREE_BYTES, DEFAULT_KEEP_RECENT_RELEASES);
                if (!prune.deletedReleases().isEmpty()) {
                    appendLog(logBuf, truncated,
                            "[kertex] Low disk space detected; pruned " + prune.deletedReleases().size() + " old release(s).\n",
                            req.envVars(), logSink);
                }
            } catch (IOException e) {
                log.warn("Pre-build disk space check/prune failed: {}", e.getMessage());
            }

            workspace = Files.createTempDirectory("kertex-ws-" + req.deploymentId() + "-");
            Path repoDir = workspace.resolve("repo");
            Path inputTar = workspace.resolve("input.tar");
            Path outputTar = workspace.resolve("output.tar");
            Path outputDirLocal = workspace.resolve("output");

            if (req.sourceType() == QueueContract.SourceType.UPLOAD) {
                if (req.uploadPath() == null || req.uploadPath().isBlank()) {
                    throw new IllegalArgumentException("uploadPath is required for UPLOAD source builds");
                }
                Path uploadZip = Path.of(req.uploadPath());
                appendLog(logBuf, truncated, "[kertex] Extracting uploaded archive " + uploadZip.getFileName() + "...\n", req.envVars(), logSink);
                SafeZipExtractor.ExtractStats stats = SafeZipExtractor.extractSafely(uploadZip, repoDir);
                commitSha = "upload";
                appendLog(logBuf, truncated,
                        "[kertex] Extracted " + stats.fileCount() + " file(s) (" + stats.totalBytes() + " bytes)\n",
                        req.envVars(), logSink);
            } else {
                appendLog(logBuf, truncated, "[kertex] Cloning " + req.repoUrl() + (req.ref() != null ? " (" + req.ref() + ")" : "") + "...\n", req.envVars(), logSink);
                GitCloner.CloneResult clone = gitCloner.cloneShallow(req.repoUrl(), req.ref(), repoDir);
                commitSha = clone.commitSha();
                appendLog(logBuf, truncated, "[kertex] Checked out commit " + commitSha + "\n", req.envVars(), logSink);
            }

            // Run pre-deploy scan against repoDir first so warnings (e.g. nested package.json)
            // are preserved even if framework detection fails.
            mergeWarnings(warnings, PreDeployScanner.scan(repoDir));

            detected = FrameworkDetector.detect(
                    repoDir,
                    req.rootDirOverride(),
                    req.buildCmdOverride(),
                    req.outputDirOverride()
            );
            mergeWarnings(warnings, detected.warnings());
            if (!detected.effectiveRoot().normalize().equals(repoDir.toAbsolutePath().normalize())) {
                mergeWarnings(warnings, PreDeployScanner.scan(repoDir, detected.effectiveRoot()));
            }
            for (PreDeployWarning w : warnings) {
                appendLog(logBuf, truncated,
                        "[kertex] Pre-deploy warning [" + w.severity() + "] " + w.title()
                                + (w.filePath() != null && !w.filePath().isBlank() ? " (" + w.filePath() + ")" : "")
                                + "\n",
                        req.envVars(), logSink);
            }
            appendLog(logBuf, truncated,
                    "[kertex] Detected " + detected.framework().getDisplayName()
                            + (detected.packageManager() != null ? " (" + detected.packageManager().name().toLowerCase() + ")" : "")
                            + " · root=" + detected.rootDirRelative()
                            + " · output=" + detected.outputDir() + "\n",
                    req.envVars(), logSink);

            // Plain HTML needs no container build — validate & publish directly.
            if (detected.framework() == FrameworkType.PLAIN_HTML && detected.buildCommand() == null) {
                Path publishSource = detected.effectiveRoot().resolve(detected.outputDir()).normalize();
                AtomicPublisher.PublishResult pub = publisher.publishFromDirectory(req.slug(), req.deploymentId(), publishSource);
                appendLog(logBuf, truncated, "[kertex] Published plain HTML site to " + pub.liveLink() + "\n", req.envVars(), logSink);
                return new BuildResult(
                        req.deploymentId(), req.slug(), DeploymentStatus.READY,
                        detected.framework(), null, detected.rootDirRelative(), null, detected.outputDir(),
                        commitSha, pub.releaseDir(), pub.liveLink(),
                        logBuf.toString(), truncated[0], null, null, warnings, startedAt, Instant.now()
                );
            }

            appendLog(logBuf, truncated, "[kertex] Packing source archive (excluding .git and node_modules)...\n", req.envVars(), logSink);
            TarArchiver.packDirectory(detected.effectiveRoot(), inputTar);

            // Create ephemeral hardened build container
            String buildScript = buildShellScript(detected.installCommand(), detected.buildCommand(), detected.outputDir());
            List<String> createCmd = buildCreateCommand(containerName, buildImage, buildNetwork, req.envVars(), buildScript);

            ExecResult createRes = exec(createCmd, 60, logBuf, truncated, req.envVars(), logSink);
            if (createRes.exitCode() != 0) {
                return fail(req, detected, commitSha, logBuf, truncated[0], warnings, startedAt, "DOCKER_CREATE_FAILED");
            }

            ExecResult cpInRes = exec(List.of("docker", "cp", inputTar.toString(), containerName + ":/tmp/input.tar"), 60, logBuf, truncated, req.envVars(), logSink);
            if (cpInRes.exitCode() != 0) {
                return fail(req, detected, commitSha, logBuf, truncated[0], warnings, startedAt, "ARCHIVE_COPY_FAILED");
            }

            appendLog(logBuf, truncated, "[kertex] Running isolated build in container...\n", req.envVars(), logSink);
            ExecResult startRes = exec(List.of("docker", "start", "-a", containerName), BUILD_TIMEOUT_SECONDS, logBuf, truncated, req.envVars(), logSink);

            if (startRes.timedOut()) {
                return fail(req, detected, commitSha, logBuf, truncated[0], warnings, startedAt, "TIMED_OUT");
            }
            if (startRes.exitCode() == 137) {
                return fail(req, detected, commitSha, logBuf, truncated[0], warnings, startedAt, "OUT_OF_MEMORY");
            }
            if (startRes.exitCode() != 0) {
                return fail(req, detected, commitSha, logBuf, truncated[0], warnings, startedAt, "BUILD_FAILED");
            }

            // Copy built output out of container
            Files.createDirectories(outputDirLocal);
            ExecResult cpOutRes = exec(
                    List.of("docker", "cp", containerName + ":/workspace/" + detected.outputDir() + "/.", outputDirLocal.toString()),
                    60, logBuf, truncated, req.envVars(), logSink
            );
            if (cpOutRes.exitCode() != 0) {
                appendLog(logBuf, truncated, "[kertex] Output directory `" + detected.outputDir() + "` was not found after build.\n", req.envVars(), logSink);
                probeFallbackOutputDirs(containerName, detected.outputDir(), logBuf, truncated, req.envVars(), logSink);
                return fail(req, detected, commitSha, logBuf, truncated[0], warnings, startedAt, "OUTPUT_NOT_FOUND");
            }

            // Validate & publish atomically (pack/validate rejects symlinks and traversal)
            TarArchiver.validatePublishedDir(outputDirLocal);
            AtomicPublisher.PublishResult pub = publisher.publishFromDirectory(req.slug(), req.deploymentId(), outputDirLocal);
            appendLog(logBuf, truncated, "[kertex] Published atomically to " + pub.liveLink() + "\n", req.envVars(), logSink);

            return new BuildResult(
                    req.deploymentId(), req.slug(), DeploymentStatus.READY,
                    detected.framework(), detected.packageManager(),
                    detected.rootDirRelative(), detected.buildCommand(), detected.outputDir(),
                    commitSha, pub.releaseDir(), pub.liveLink(),
                    logBuf.toString(), truncated[0], null, null, warnings, startedAt, Instant.now()
            );
        } catch (GitCloner.CommitNotFoundException e) {
            appendLog(logBuf, truncated, "[kertex] " + e.getMessage() + "\n", req.envVars(), logSink);
            return fail(req, detected, commitSha, logBuf, truncated[0], warnings, startedAt, "COMMIT_NOT_FOUND");
        } catch (FrameworkDetector.MissingPackageJsonException e) {
            appendLog(logBuf, truncated, "[kertex] " + e.getMessage() + "\n", req.envVars(), logSink);
            return fail(req, detected, commitSha, logBuf, truncated[0], warnings, startedAt, "MISSING_PACKAGE_JSON");
        } catch (SecurityException e) {
            appendLog(logBuf, truncated, "[kertex] SECURITY ERROR: " + e.getMessage() + "\n", req.envVars(), logSink);
            return fail(req, detected, commitSha, logBuf, truncated[0], warnings, startedAt, "UNSAFE_OUTPUT");
        } catch (Exception e) {
            appendLog(logBuf, truncated, "[kertex] ERROR: " + e.getMessage() + "\n", req.envVars(), logSink);
            String msg = e.getMessage() != null ? e.getMessage() : "";
            String code;
            if (msg.contains("COMMIT_NOT_FOUND")) {
                code = "COMMIT_NOT_FOUND";
            } else if (msg.contains("EMPTY_OUTPUT")) {
                code = "EMPTY_OUTPUT";
            } else if (msg.contains("REPO_TOO_LARGE")) {
                code = "REPO_TOO_LARGE";
            } else {
                code = "BUILD_FAILED";
            }
            return fail(req, detected, commitSha, logBuf, truncated[0], warnings, startedAt, code);
        } finally {
            // Always clean up container and workspace
            try {
                execQuiet(List.of("docker", "rm", "-f", containerName), 15);
            } catch (Exception e) {
                log.warn("Failed to remove container {}: {}", containerName, e.getMessage());
            }
            if (workspace != null) {
                try {
                    AtomicPublisher.deleteRecursively(workspace);
                } catch (IOException e) {
                    log.warn("Failed to delete workspace {}: {}", workspace, e.getMessage());
                }
            }
        }
    }

    private static String buildShellScript(String installCmd, String buildCmd, String outputDir) {
        return "set -eu\n"
                + "tar -xf /tmp/input.tar -C /workspace\n"
                + "rm -f /tmp/input.tar\n"
                + (installCmd != null ? installCmd + "\n" : "")
                + (buildCmd != null ? buildCmd + "\n" : "")
                + "if [ ! -d '/workspace/" + outputDir.replace("'", "") + "' ]; then "
                + "for d in dist build out; do if [ -f \"/workspace/$d/index.html\" ]; then echo \"FOUND_OUTPUT_DIR=$d\"; fi; done; "
                + "fi\n";
    }

    private void probeFallbackOutputDirs(String containerName, String configured, StringBuilder logBuf, boolean[] truncated, Map<String, String> secrets, Consumer<String> logSink) {
        for (String candidate : List.of("dist", "build", "out")) {
            if (candidate.equals(configured)) continue;
            try {
                ExecResult r = execQuiet(List.of("docker", "cp", containerName + ":/workspace/" + candidate + "/index.html", "-"), 10);
                if (r.exitCode() == 0) {
                    appendLog(logBuf, truncated, "FOUND_OUTPUT_DIR=" + candidate + "\n", secrets, logSink);
                }
            } catch (Exception ignored) {
            }
        }
    }

    /**
     * Builds the hardened {@code docker create} command without mounting the Docker socket
     * or any host folders. When {@code buildNetwork} is configured (via {@code KERTEX_BUILD_NETWORK}),
     * attaches the container to that isolated network.
     */
    static List<String> buildCreateCommand(
            String containerName,
            String buildImage,
            String buildNetwork,
            Map<String, String> envVars,
            String buildScript
    ) {
        List<String> createCmd = new ArrayList<>(List.of(
                "docker", "create",
                "--name", containerName,
                "--cap-drop=ALL",
                "--security-opt=no-new-privileges",
                "--user", "1000:1000",
                "--memory=1024m",
                "--cpus=1",
                "--pids-limit=256",
                "-w", "/workspace",
                "-e", "CI=true",
                "-e", "HOME=/tmp"
        ));
        if (buildNetwork != null && !buildNetwork.isBlank()) {
            createCmd.add("--network");
            createCmd.add(buildNetwork.trim());
        }
        if (envVars != null) {
            for (Map.Entry<String, String> env : envVars.entrySet()) {
                createCmd.add("-e");
                createCmd.add(env.getKey() + "=" + env.getValue());
            }
        }
        createCmd.add(buildImage);
        createCmd.add("sh");
        createCmd.add("-c");
        createCmd.add(buildScript);
        return createCmd;
    }

    static ErrorDiagnosis diagnoseFailure(String errorCode, String fullLog, String outputDir) {
        ErrorDiagnosis diagnosis = ErrorExplainer.explain(errorCode, fullLog, outputDir);
        if ("COMMIT_NOT_FOUND".equals(errorCode) && "Build failed".equals(diagnosis.title())) {
            return new ErrorDiagnosis(
                    "COMMIT_NOT_FOUND",
                    "Requested branch or commit was not found",
                    "The target branch or commit no longer exists in the remote repository (for example after a force-push or branch deletion).",
                    "Push the latest commit or update the project's default branch in Settings, then trigger a new deployment.",
                    diagnosis.matchedLineNumber(),
                    diagnosis.matchedLine(),
                    null
            );
        }
        return diagnosis;
    }

    private BuildResult fail(
            BuildRequest req,
            DetectedProject detected,
            String commitSha,
            StringBuilder logBuf,
            boolean truncated,
            List<PreDeployWarning> warnings,
            Instant startedAt,
            String errorCode
    ) {
        DeploymentStatus status = "TIMED_OUT".equals(errorCode) ? DeploymentStatus.TIMED_OUT : DeploymentStatus.FAILED;
        String outputDir = detected != null ? detected.outputDir() : (req.outputDirOverride() != null ? req.outputDirOverride() : "dist");
        String fullLog = logBuf.toString();
        ErrorDiagnosis diagnosis = diagnoseFailure(errorCode, fullLog, outputDir);
        return new BuildResult(
                req.deploymentId(),
                req.slug(),
                status,
                detected != null ? detected.framework() : null,
                detected != null ? detected.packageManager() : null,
                detected != null ? detected.rootDirRelative() : ".",
                detected != null ? detected.buildCommand() : req.buildCmdOverride(),
                outputDir,
                commitSha,
                null,
                null,
                fullLog,
                truncated,
                errorCode,
                diagnosis,
                warnings,
                startedAt,
                Instant.now()
        );
    }

    private static ExecResult exec(List<String> cmd, long timeoutSec, StringBuilder logBuf, boolean[] truncated, Map<String, String> secrets, Consumer<String> logSink)
            throws IOException, InterruptedException {
        ProcessBuilder pb = new ProcessBuilder(cmd);
        pb.redirectErrorStream(true);
        Process p = pb.start();
        Thread reader = new Thread(() -> {
            try (BufferedReader br = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    appendLog(logBuf, truncated, line + "\n", secrets, logSink);
                }
            } catch (IOException ignored) {
            }
        });
        reader.start();

        boolean finished = p.waitFor(timeoutSec, TimeUnit.SECONDS);
        if (!finished) {
            p.destroyForcibly();
            reader.join(2000);
            appendLog(logBuf, truncated, "[kertex] Build timed out after " + timeoutSec + "s\n", secrets, logSink);
            return new ExecResult(124, true);
        }
        reader.join(2000);
        return new ExecResult(p.exitValue(), false);
    }

    private static ExecResult execQuiet(List<String> cmd, long timeoutSec) throws IOException, InterruptedException {
        ProcessBuilder pb = new ProcessBuilder(cmd);
        pb.redirectErrorStream(true);
        pb.redirectOutput(ProcessBuilder.Redirect.DISCARD);
        Process p = pb.start();
        boolean finished = p.waitFor(timeoutSec, TimeUnit.SECONDS);
        if (!finished) {
            p.destroyForcibly();
            return new ExecResult(124, true);
        }
        return new ExecResult(p.exitValue(), false);
    }

    static synchronized void appendLog(StringBuilder buf, boolean[] truncated, String line, Map<String, String> secrets, Consumer<String> logSink) {
        String masked = ErrorPromptExporter.maskSecrets(line, secrets);
        if (logSink != null) {
            logSink.accept(masked);
        }
        if (buf.length() >= MAX_LOG_CHARS) {
            truncated[0] = true;
            return;
        }
        buf.append(masked);
        if (buf.length() >= MAX_LOG_CHARS) {
            buf.setLength(MAX_LOG_CHARS);
            truncated[0] = true;
        }
    }

    private static void mergeWarnings(List<PreDeployWarning> target, List<PreDeployWarning> incoming) {
        if (incoming == null || incoming.isEmpty()) {
            return;
        }
        for (PreDeployWarning w : incoming) {
            boolean exists = target.stream().anyMatch(existing ->
                    existing.code().equals(w.code())
                            && java.util.Objects.equals(existing.filePath(), w.filePath())
                            && existing.title().equals(w.title()));
            if (!exists) {
                target.add(w);
            }
        }
    }

    private record ExecResult(int exitCode, boolean timedOut) {}
}
