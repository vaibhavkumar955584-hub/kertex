package com.kertex.worker;

import org.apache.commons.compress.archivers.zip.ZipArchiveEntry;
import org.apache.commons.compress.archivers.zip.ZipFile;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Enumeration;

/**
 * Safe zip extractor for CLI {@code UPLOAD} builds.
 * Rejects zip-slip ({@code ..}), absolute paths, null bytes, Unix symlinks,
 * excessive file counts, and excessive unpacked byte sizes.
 */
public final class SafeZipExtractor {

    public static final int DEFAULT_MAX_FILES = 20_000;
    public static final long DEFAULT_MAX_BYTES = 250L * 1024 * 1024; // 250 MiB

    private SafeZipExtractor() {}

    public static ExtractStats extractSafely(Path zipPath, Path destDir) throws IOException {
        return extractSafely(zipPath, destDir, DEFAULT_MAX_FILES, DEFAULT_MAX_BYTES);
    }

    public static ExtractStats extractSafely(Path zipPath, Path destDir, int maxFiles, long maxBytes) throws IOException {
        if (zipPath == null || !Files.isRegularFile(zipPath)) {
            throw new IOException("Upload archive does not exist: " + zipPath);
        }
        Files.createDirectories(destDir);
        Path normalizedDest = destDir.toAbsolutePath().normalize();

        int fileCount = 0;
        long totalBytes = 0;

        try (ZipFile zipFile = ZipFile.builder().setFile(zipPath.toFile()).get()) {
            Enumeration<ZipArchiveEntry> entries = zipFile.getEntries();
            while (entries.hasMoreElements()) {
                ZipArchiveEntry entry = entries.nextElement();
                String rawName = entry.getName();
                if (rawName == null || rawName.indexOf('\0') >= 0) {
                    throw new SecurityException("Rejected zip entry with invalid name");
                }
                if (entry.isUnixSymlink()) {
                    throw new SecurityException("Rejected unsafe symlink in upload archive: " + rawName);
                }

                String name = rawName.replace('\\', '/');
                if (name.startsWith("/") || name.matches("^[A-Za-z]:/.*") || name.contains("..")) {
                    throw new SecurityException("Rejected unsafe path in upload archive: " + rawName);
                }

                Path target = normalizedDest.resolve(name).normalize();
                if (!target.startsWith(normalizedDest)) {
                    throw new SecurityException("Zip entry escapes destination directory: " + rawName);
                }

                if (entry.isDirectory()) {
                    Files.createDirectories(target);
                    continue;
                }

                fileCount++;
                if (fileCount > maxFiles) {
                    throw new SecurityException("Upload archive exceeds maximum file count (" + maxFiles + ")");
                }

                Path parent = target.getParent();
                if (parent != null) {
                    Files.createDirectories(parent);
                }

                try (InputStream in = zipFile.getInputStream(entry);
                     OutputStream out = Files.newOutputStream(target)) {
                    byte[] buf = new byte[8192];
                    int read;
                    while ((read = in.read(buf)) != -1) {
                        totalBytes += read;
                        if (totalBytes > maxBytes) {
                            throw new SecurityException("Upload archive exceeds maximum allowed size (" + maxBytes + " bytes)");
                        }
                        out.write(buf, 0, read);
                    }
                }
            }
        }

        return new ExtractStats(fileCount, totalBytes);
    }

    public record ExtractStats(int fileCount, long totalBytes) {}
}
