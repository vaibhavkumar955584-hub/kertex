package com.kertex.api;

import com.kertex.api.exception.ApiException;
import com.kertex.api.security.SafeZipValidator;
import org.apache.commons.compress.archivers.zip.ZipArchiveEntry;
import org.apache.commons.compress.archivers.zip.ZipArchiveOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class SafeZipValidatorTest {

    @TempDir
    Path tempDir;

    @Test
    void acceptsCleanZipArchive() throws IOException {
        Path zip = tempDir.resolve("clean.zip");
        try (ZipArchiveOutputStream out = new ZipArchiveOutputStream(zip)) {
            addEntry(out, "index.html", "<h1>Hello</h1>", false);
            addEntry(out, "src/main.js", "console.log('ok');", false);
        }

        SafeZipValidator.ValidationResult result = new SafeZipValidator().validate(zip);
        assertEquals(2, result.fileCount());
        assertEquals(32L, result.totalUnpackedBytes());
    }

    @Test
    void rejectsZipSlipTraversal() throws IOException {
        Path zip = tempDir.resolve("slip.zip");
        try (ZipArchiveOutputStream out = new ZipArchiveOutputStream(zip)) {
            addEntry(out, "../evil.txt", "boom", false);
        }

        ApiException ex = assertThrows(ApiException.class, () -> new SafeZipValidator().validate(zip));
        assertEquals("ZIP_SLIP_DETECTED", ex.getCode());
    }

    @Test
    void rejectsAbsolutePaths() throws IOException {
        Path unixZip = tempDir.resolve("abs-unix.zip");
        try (ZipArchiveOutputStream out = new ZipArchiveOutputStream(unixZip)) {
            addEntry(out, "/etc/passwd", "nope", false);
        }
        assertEquals("ZIP_ABSOLUTE_PATH",
                assertThrows(ApiException.class, () -> new SafeZipValidator().validate(unixZip)).getCode());

        Path winZip = tempDir.resolve("abs-win.zip");
        try (ZipArchiveOutputStream out = new ZipArchiveOutputStream(winZip)) {
            addEntry(out, "C:\\Windows\\system32\\cmd.exe", "nope", false);
        }
        assertEquals("ZIP_ABSOLUTE_PATH",
                assertThrows(ApiException.class, () -> new SafeZipValidator().validate(winZip)).getCode());
    }

    @Test
    void rejectsUnixSymlink() throws IOException {
        Path zip = tempDir.resolve("symlink.zip");
        try (ZipArchiveOutputStream out = new ZipArchiveOutputStream(zip)) {
            addEntry(out, "link-to-secret", "/etc/shadow", true);
        }

        ApiException ex = assertThrows(ApiException.class, () -> new SafeZipValidator().validate(zip));
        assertEquals("ZIP_SYMLINK_FORBIDDEN", ex.getCode());
    }

    @Test
    void rejectsFileCountAndSizeLimits() throws IOException {
        Path manyZip = tempDir.resolve("many.zip");
        try (ZipArchiveOutputStream out = new ZipArchiveOutputStream(manyZip)) {
            addEntry(out, "a.txt", "1", false);
            addEntry(out, "b.txt", "2", false);
            addEntry(out, "c.txt", "3", false);
        }
        SafeZipValidator countLimited = new SafeZipValidator(2, 1024);
        assertEquals("ZIP_TOO_MANY_FILES",
                assertThrows(ApiException.class, () -> countLimited.validate(manyZip)).getCode());

        Path bigZip = tempDir.resolve("big.zip");
        try (ZipArchiveOutputStream out = new ZipArchiveOutputStream(bigZip)) {
            addEntry(out, "payload.txt", "0123456789abcdef", false);
        }
        SafeZipValidator sizeLimited = new SafeZipValidator(10, 10);
        assertEquals("ZIP_TOO_LARGE",
                assertThrows(ApiException.class, () -> sizeLimited.validate(bigZip)).getCode());
    }

    private static void addEntry(ZipArchiveOutputStream out, String name, String content, boolean symlink)
            throws IOException {
        ZipArchiveEntry entry = new ZipArchiveEntry(name);
        if (symlink) {
            entry.setUnixMode(0120777);
        }
        byte[] data = content.getBytes(StandardCharsets.UTF_8);
        entry.setSize(data.length);
        out.putArchiveEntry(entry);
        out.write(data);
        out.closeArchiveEntry();
    }
}
