package com.kertex.api.security;

import com.kertex.api.exception.ApiException;
import org.apache.commons.compress.archivers.zip.ZipArchiveEntry;
import org.apache.commons.compress.archivers.zip.ZipFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.Enumeration;
import java.util.regex.Pattern;

/**
 * Validates uploaded CLI zip archives before queueing builds.
 * Rejects zip-slip paths, absolute paths, symlinks, excess file counts, and excess unpacked bytes.
 */
public class SafeZipValidator {

    public static final int DEFAULT_MAX_FILES = 20_000;
    public static final long DEFAULT_MAX_UNPACKED_BYTES = 250L * 1024 * 1024;
    private static final Pattern WINDOWS_DRIVE = Pattern.compile("^[A-Za-z]:.*");

    private final int maxFiles;
    private final long maxUnpackedBytes;

    public record ValidationResult(int fileCount, long totalUnpackedBytes) {}

    public SafeZipValidator() {
        this(DEFAULT_MAX_FILES, DEFAULT_MAX_UNPACKED_BYTES);
    }

    public SafeZipValidator(int maxFiles, long maxUnpackedBytes) {
        this.maxFiles = maxFiles;
        this.maxUnpackedBytes = maxUnpackedBytes;
    }

    public ValidationResult validate(Path zipPath) {
        if (zipPath == null) {
            throw ApiException.badRequest("INVALID_UPLOAD", "Upload archive is required");
        }
        int fileCount = 0;
        long totalBytes = 0L;
        byte[] buffer = new byte[8192];

        try (ZipFile zip = ZipFile.builder().setPath(zipPath).get()) {
            Enumeration<ZipArchiveEntry> entries = zip.getEntries();
            while (entries.hasMoreElements()) {
                ZipArchiveEntry entry = entries.nextElement();
                String rawName = entry.getName();
                validateEntryName(rawName);

                if (entry.isUnixSymlink()) {
                    throw ApiException.badRequest("ZIP_SYMLINK_FORBIDDEN",
                            "Symlinks are not allowed in uploaded archives: " + rawName);
                }

                if (entry.isDirectory()) {
                    continue;
                }

                fileCount++;
                if (fileCount > maxFiles) {
                    throw ApiException.badRequest("ZIP_TOO_MANY_FILES",
                            "Uploaded archive exceeds maximum file count of " + maxFiles);
                }

                try (InputStream in = zip.getInputStream(entry)) {
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        totalBytes += read;
                        if (totalBytes > maxUnpackedBytes) {
                            throw ApiException.badRequest("ZIP_TOO_LARGE",
                                    "Uploaded archive exceeds maximum unpacked size of " + maxUnpackedBytes + " bytes");
                        }
                    }
                }
            }
        } catch (ApiException e) {
            throw e;
        } catch (IOException e) {
            throw ApiException.badRequest("INVALID_ZIP", "Uploaded file is not a valid zip archive");
        }

        if (fileCount == 0) {
            throw ApiException.badRequest("EMPTY_UPLOAD", "Uploaded archive contains no files");
        }
        return new ValidationResult(fileCount, totalBytes);
    }

    private void validateEntryName(String rawName) {
        if (rawName == null || rawName.isBlank()) {
            throw ApiException.badRequest("INVALID_ZIP_PATH", "Zip entry name cannot be blank");
        }
        if (rawName.indexOf('\0') >= 0) {
            throw ApiException.badRequest("INVALID_ZIP_PATH", "Zip entry name contains null byte");
        }
        String normalized = rawName.replace('\\', '/');
        if (normalized.startsWith("/") || WINDOWS_DRIVE.matcher(normalized).matches()) {
            throw ApiException.badRequest("ZIP_ABSOLUTE_PATH",
                    "Absolute paths are not allowed in uploaded archives: " + rawName);
        }
        String[] parts = normalized.split("/");
        int depth = 0;
        for (String part : parts) {
            if (part.isEmpty() || ".".equals(part)) {
                continue;
            }
            if ("..".equals(part)) {
                throw ApiException.badRequest("ZIP_SLIP_DETECTED",
                        "Path traversal ('..') is not allowed in uploaded archives: " + rawName);
            }
            depth++;
        }
        if (depth == 0) {
            throw ApiException.badRequest("INVALID_ZIP_PATH", "Invalid zip entry path: " + rawName);
        }
    }
}
