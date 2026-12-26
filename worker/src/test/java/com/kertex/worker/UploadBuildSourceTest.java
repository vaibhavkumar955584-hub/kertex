package com.kertex.worker;

import org.apache.commons.compress.archivers.zip.UnixStat;
import org.apache.commons.compress.archivers.zip.ZipArchiveEntry;
import org.apache.commons.compress.archivers.zip.ZipArchiveOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class UploadBuildSourceTest {

    @TempDir
    Path tempDir;

    @Test
    void extractsCleanUploadZipSafely() throws IOException {
        Path zip = tempDir.resolve("clean.zip");
        try (ZipArchiveOutputStream zos = new ZipArchiveOutputStream(zip.toFile())) {
            putEntry(zos, "package.json", "{\"name\":\"cli-demo\"}");
            putEntry(zos, "src/index.html", "<h1>Hello Upload</h1>");
        }

        Path dest = tempDir.resolve("extracted");
        SafeZipExtractor.ExtractStats stats = SafeZipExtractor.extractSafely(zip, dest);

        assertEquals(2, stats.fileCount());
        assertTrue(stats.totalBytes() > 0);
        assertEquals("<h1>Hello Upload</h1>", Files.readString(dest.resolve("src/index.html")));
    }

    @Test
    void rejectsZipSlipAbsolutePathsAndSymlinks() throws IOException {
        // Zip-slip traversal
        Path slipZip = tempDir.resolve("slip.zip");
        try (ZipArchiveOutputStream zos = new ZipArchiveOutputStream(slipZip.toFile())) {
            putEntry(zos, "../escape.txt", "evil");
        }
        assertThrows(SecurityException.class,
                () -> SafeZipExtractor.extractSafely(slipZip, tempDir.resolve("d1")));

        // Unix absolute path
        Path absUnixZip = tempDir.resolve("abs-unix.zip");
        try (ZipArchiveOutputStream zos = new ZipArchiveOutputStream(absUnixZip.toFile())) {
            putEntry(zos, "/etc/passwd", "root");
        }
        assertThrows(SecurityException.class,
                () -> SafeZipExtractor.extractSafely(absUnixZip, tempDir.resolve("d2")));

        // Windows drive absolute path
        Path absWinZip = tempDir.resolve("abs-win.zip");
        try (ZipArchiveOutputStream zos = new ZipArchiveOutputStream(absWinZip.toFile())) {
            putEntry(zos, "C:/Windows/win.ini", "evil");
        }
        assertThrows(SecurityException.class,
                () -> SafeZipExtractor.extractSafely(absWinZip, tempDir.resolve("d3")));

        // Unix symlink entry
        Path symZip = tempDir.resolve("sym.zip");
        try (ZipArchiveOutputStream zos = new ZipArchiveOutputStream(symZip.toFile())) {
            ZipArchiveEntry sym = new ZipArchiveEntry("link.txt");
            sym.setUnixMode(UnixStat.LINK_FLAG | 0777);
            zos.putArchiveEntry(sym);
            zos.write("/etc/hosts".getBytes(StandardCharsets.UTF_8));
            zos.closeArchiveEntry();
        }
        assertThrows(SecurityException.class,
                () -> SafeZipExtractor.extractSafely(symZip, tempDir.resolve("d4")));
    }

    @Test
    void enforcesFileCountAndByteLimits() throws IOException {
        Path manyZip = tempDir.resolve("many.zip");
        try (ZipArchiveOutputStream zos = new ZipArchiveOutputStream(manyZip.toFile())) {
            for (int i = 0; i < 6; i++) {
                putEntry(zos, "f" + i + ".txt", "x");
            }
        }
        assertThrows(SecurityException.class,
                () -> SafeZipExtractor.extractSafely(manyZip, tempDir.resolve("d5"), 5, 1024 * 1024));

        Path bigZip = tempDir.resolve("big.zip");
        try (ZipArchiveOutputStream zos = new ZipArchiveOutputStream(bigZip.toFile())) {
            putEntry(zos, "big.txt", "a".repeat(2048));
        }
        assertThrows(SecurityException.class,
                () -> SafeZipExtractor.extractSafely(bigZip, tempDir.resolve("d6"), 100, 1024));
    }

    @Test
    void appendLogMasksSecretsBeforeInvokingLogSink() {
        StringBuilder buf = new StringBuilder();
        boolean[] truncated = {false};
        List<String> streamed = new ArrayList<>();
        String secret = "super-secret-value-1234";

        DockerBuildRunner.appendLog(buf, truncated, "TOKEN=" + secret + "\n", Map.of("API_TOKEN", secret), streamed::add);

        assertEquals(1, streamed.size());
        assertFalse(streamed.get(0).contains(secret));
        assertTrue(streamed.get(0).contains("***REDACTED:API_TOKEN***"));
        assertFalse(buf.toString().contains(secret));
    }

    private static void putEntry(ZipArchiveOutputStream zos, String name, String content) throws IOException {
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        ZipArchiveEntry entry = new ZipArchiveEntry(name);
        entry.setSize(bytes.length);
        zos.putArchiveEntry(entry);
        zos.write(bytes);
        zos.closeArchiveEntry();
    }
}
