package com.kertex.worker;

import com.kertex.common.ErrorDiagnosis;
import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveOutputStream;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class SecurityHardeningTest {

    @TempDir
    Path tempDir;

    @Test
    void tarBombExceedingMaxFileCountIsRejected() throws IOException {
        Path tar = tempDir.resolve("many-files.tar");
        try (OutputStream fos = Files.newOutputStream(tar);
             TarArchiveOutputStream tos = new TarArchiveOutputStream(fos)) {
            byte[] data = "x".getBytes(StandardCharsets.UTF_8);
            for (int i = 0; i < 6; i++) {
                TarArchiveEntry entry = new TarArchiveEntry("file-" + i + ".txt");
                entry.setSize(data.length);
                tos.putArchiveEntry(entry);
                tos.write(data);
                tos.closeArchiveEntry();
            }
        }

        SecurityException ex = assertThrows(SecurityException.class,
                () -> TarArchiver.extractSafely(tar, tempDir.resolve("out-files"), 5, 1024 * 1024));
        assertTrue(ex.getMessage().toLowerCase().contains("file count"));
    }

    @Test
    void tarExceedingMaxExtractedBytesIsRejected() throws IOException {
        Path tar = tempDir.resolve("oversized.tar");
        try (OutputStream fos = Files.newOutputStream(tar);
             TarArchiveOutputStream tos = new TarArchiveOutputStream(fos)) {
            byte[] chunk = new byte[2048];
            TarArchiveEntry entry = new TarArchiveEntry("big.bin");
            entry.setSize(chunk.length);
            tos.putArchiveEntry(entry);
            tos.write(chunk);
            tos.closeArchiveEntry();
        }

        SecurityException ex = assertThrows(SecurityException.class,
                () -> TarArchiver.extractSafely(tar, tempDir.resolve("out-bytes"), 100, 1024));
        assertTrue(ex.getMessage().toLowerCase().contains("maximum allowed size"));
    }

    @Test
    void validatePublishedDirRejectsNestedSymlink() throws IOException {
        Path releaseDir = tempDir.resolve("release");
        Path nested = releaseDir.resolve("assets");
        Files.createDirectories(nested);
        Files.writeString(releaseDir.resolve("index.html"), "<h1>ok</h1>");
        Path outside = tempDir.resolve("secret.txt");
        Files.writeString(outside, "top-secret");

        Path symlink = nested.resolve("leak.txt");
        try {
            Files.createSymbolicLink(symlink, outside);
        } catch (UnsupportedOperationException | IOException e) {
            Assumptions.abort("OS does not permit symlink creation without elevated privileges: " + e.getMessage());
        }

        SecurityException ex = assertThrows(SecurityException.class,
                () -> TarArchiver.validatePublishedDir(releaseDir));
        assertTrue(ex.getMessage().toLowerCase().contains("symlink"));
    }

    @Test
    void gitClonerDetectsCommitNotFoundAndDiagnosesClearly() {
        assertTrue(GitCloner.isCommitNotFoundOutput("fatal: Remote branch old-feature not found in upstream origin"));
        assertTrue(GitCloner.isCommitNotFoundOutput("error: pathspec 'abc123' did not match any file(s) known to git"));
        assertTrue(GitCloner.isCommitNotFoundOutput("fatal: couldn't find remote ref refs/heads/deleted"));
        assertTrue(GitCloner.isCommitNotFoundOutput("fatal: bad object deadbeef"));
        assertFalse(GitCloner.isCommitNotFoundOutput("fatal: Could not resolve host: github.com"));

        ErrorDiagnosis diagnosis = DockerBuildRunner.diagnoseFailure(
                "COMMIT_NOT_FOUND",
                "fatal: Remote branch old-feature not found in upstream origin",
                "dist"
        );
        assertEquals("COMMIT_NOT_FOUND", diagnosis.code());
        assertTrue(diagnosis.title().toLowerCase().contains("commit") || diagnosis.explanation().toLowerCase().contains("force-push"));
    }

    @Test
    void dockerCreateCommandEnforcesHardeningAndOptionalBuildNetwork() {
        List<String> cmd = DockerBuildRunner.buildCreateCommand(
                "kertex-build-test",
                "kertex-builder:latest",
                "kertex-build-net",
                Map.of("VITE_API_URL", "https://api.example.com"),
                "npm run build"
        );

        assertTrue(cmd.contains("--cap-drop=ALL"));
        assertTrue(cmd.contains("--security-opt=no-new-privileges"));
        assertTrue(cmd.contains("--user"));
        assertTrue(cmd.contains("1000:1000"));
        assertTrue(cmd.contains("--memory=1024m"));
        assertTrue(cmd.contains("--cpus=1"));
        assertTrue(cmd.contains("--pids-limit=256"));
        int netIdx = cmd.indexOf("--network");
        assertTrue(netIdx >= 0 && "kertex-build-net".equals(cmd.get(netIdx + 1)));

        // Never mount Docker socket or host folders
        for (String arg : cmd) {
            assertFalse(arg.equals("-v") || arg.equals("--volume") || arg.equals("--mount"));
            assertFalse(arg.contains("docker.sock"));
        }

        List<String> noNetCmd = DockerBuildRunner.buildCreateCommand(
                "kertex-build-local",
                "kertex-builder:latest",
                null,
                Map.of(),
                "npm run build"
        );
        assertFalse(noNetCmd.contains("--network"));
    }
}
