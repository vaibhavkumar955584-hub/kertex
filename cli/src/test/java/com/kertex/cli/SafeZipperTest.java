package com.kertex.cli;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SafeZipperTest {

    @TempDir
    Path tempDir;

    @Test
    void excludesNodeModulesGitAndEnvFiles() throws IOException {
        Path src = tempDir.resolve("app");
        Files.createDirectories(src.resolve("src"));
        Files.createDirectories(src.resolve("node_modules/pkg"));
        Files.createDirectories(src.resolve(".git/objects"));

        Files.writeString(src.resolve("package.json"), "{\"name\":\"demo\"}");
        Files.writeString(src.resolve("src/main.ts"), "console.log('hi');");
        Files.writeString(src.resolve("node_modules/pkg/index.js"), "module.exports = {};");
        Files.writeString(src.resolve(".git/objects/abc"), "gitdata");
        Files.writeString(src.resolve(".env"), "SECRET=123");
        Files.writeString(src.resolve(".env.local"), "TOKEN=456");
        Files.writeString(src.resolve(".env.production"), "KEY=789");

        Path outZip = tempDir.resolve("out.zip");
        SafeZipper.ZipSummary summary = new SafeZipper().zipDirectory(src, outZip);
        List<String> entries = readEntries(outZip);

        assertEquals(2, summary.fileCount());
        assertTrue(entries.contains("package.json"));
        assertTrue(entries.contains("src/main.ts"));
        assertFalse(entries.stream().anyMatch(e -> e.startsWith("node_modules/")));
        assertFalse(entries.stream().anyMatch(e -> e.startsWith(".git/")));
        assertFalse(entries.stream().anyMatch(e -> e.contains(".env")));
    }

    @Test
    void skipsSymlinksWhenSupportedByOs() throws IOException {
        Path src = tempDir.resolve("sym-app");
        Files.createDirectories(src);
        Path target = tempDir.resolve("outside-secret.txt");
        Files.writeString(target, "top-secret");
        Files.writeString(src.resolve("index.html"), "<html></html>");

        Path link = src.resolve("link.txt");
        boolean createdSymlink;
        try {
            Files.createSymbolicLink(link, target);
            createdSymlink = true;
        } catch (UnsupportedOperationException | SecurityException | IOException e) {
            createdSymlink = false;
        }

        Path outZip = tempDir.resolve("sym.zip");
        SafeZipper.ZipSummary summary = new SafeZipper().zipDirectory(src, outZip);
        List<String> entries = readEntries(outZip);

        assertTrue(entries.contains("index.html"));
        if (createdSymlink) {
            assertEquals(1, summary.skippedSymlinks());
            assertFalse(entries.contains("link.txt"));
        }
    }

    @Test
    void enforcesMaxFileCountLimit() throws IOException {
        Path src = tempDir.resolve("many-files");
        Files.createDirectories(src);
        Files.writeString(src.resolve("a.txt"), "a");
        Files.writeString(src.resolve("b.txt"), "b");
        Files.writeString(src.resolve("c.txt"), "c");

        Path outZip = tempDir.resolve("many.zip");
        SafeZipper zipper = new SafeZipper(2, 1024 * 1024);

        IOException ex = assertThrows(IOException.class, () -> zipper.zipDirectory(src, outZip));
        assertTrue(ex.getMessage().contains("Too many files"));
        assertFalse(Files.exists(outZip), "Partial archive should be deleted on failure");
    }

    @Test
    void enforcesMaxByteSizeLimit() throws IOException {
        Path src = tempDir.resolve("large-app");
        Files.createDirectories(src);
        Files.writeString(src.resolve("big.txt"), "x".repeat(200), StandardCharsets.UTF_8);

        Path outZip = tempDir.resolve("large.zip");
        SafeZipper zipper = new SafeZipper(100, 100);

        IOException ex = assertThrows(IOException.class, () -> zipper.zipDirectory(src, outZip));
        assertTrue(ex.getMessage().contains("maximum uncompressed size"));
        assertFalse(Files.exists(outZip), "Partial archive should be deleted on failure");
    }

    @Test
    void handlesPathsWithSpacesCorrectly() throws IOException {
        Path src = tempDir.resolve("my frontend app");
        Path nested = src.resolve("src components");
        Files.createDirectories(nested);
        Files.writeString(src.resolve("package.json"), "{\"name\":\"spaced\"}");
        Files.writeString(nested.resolve("Hello World.tsx"), "export default () => <div/>;");

        Path outZip = tempDir.resolve("my output archive.zip");
        SafeZipper.ZipSummary summary = new SafeZipper().zipDirectory(src, outZip);
        List<String> entries = readEntries(outZip);

        assertEquals(2, summary.fileCount());
        assertTrue(entries.contains("package.json"));
        assertTrue(entries.contains("src components/Hello World.tsx"));
    }

    @Test
    void protectsAgainstZipBombExpansion() throws IOException {
        Path src = tempDir.resolve("bomb-app");
        Files.createDirectories(src);
        // Highly compressible content mimicking a zip bomb payload
        Files.writeString(src.resolve("zeros.txt"), "0".repeat(10_000), StandardCharsets.UTF_8);

        Path outZip = tempDir.resolve("bomb.zip");
        SafeZipper zipper = new SafeZipper(100, 1_024);

        IOException ex = assertThrows(IOException.class, () -> zipper.zipDirectory(src, outZip));
        assertTrue(ex.getMessage().contains("maximum uncompressed size"));
        assertFalse(Files.exists(outZip), "Rejected zip-bomb archive must not be left on disk");
    }

    private static List<String> readEntries(Path zipFile) throws IOException {
        List<String> names = new ArrayList<>();
        try (ZipInputStream zis = new ZipInputStream(Files.newInputStream(zipFile))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                names.add(entry.getName());
            }
        }
        return names;
    }
}
