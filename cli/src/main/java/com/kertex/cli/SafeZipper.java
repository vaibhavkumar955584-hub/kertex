package com.kertex.cli;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.Locale;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

public class SafeZipper {

    public static final int DEFAULT_MAX_FILES = 20_000;
    public static final long DEFAULT_MAX_TOTAL_BYTES = 250L * 1024 * 1024;
    private static final Set<String> DEFAULT_EXCLUDED_DIRS = Set.of("node_modules", ".git");

    private final int maxFiles;
    private final long maxTotalBytes;

    public SafeZipper() {
        this(DEFAULT_MAX_FILES, DEFAULT_MAX_TOTAL_BYTES);
    }

    public SafeZipper(int maxFiles, long maxTotalBytes) {
        if (maxFiles <= 0) {
            throw new IllegalArgumentException("maxFiles must be positive");
        }
        if (maxTotalBytes <= 0) {
            throw new IllegalArgumentException("maxTotalBytes must be positive");
        }
        this.maxFiles = maxFiles;
        this.maxTotalBytes = maxTotalBytes;
    }

    public ZipSummary zipDirectory(Path sourceDir, Path outputZip) throws IOException {
        Path normalizedSource = sourceDir.toAbsolutePath().normalize();
        if (!Files.isDirectory(normalizedSource)) {
            throw new IllegalArgumentException("Source path is not a directory: " + sourceDir);
        }

        Path normalizedOutput = outputZip.toAbsolutePath().normalize();
        if (normalizedOutput.getParent() != null) {
            Files.createDirectories(normalizedOutput.getParent());
        }

        int[] fileCount = {0};
        long[] totalBytes = {0L};
        int[] skippedSymlinks = {0};

        try (OutputStream fos = Files.newOutputStream(normalizedOutput);
             ZipOutputStream zos = new ZipOutputStream(fos)) {

            Files.walkFileTree(normalizedSource, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                    if (dir.equals(normalizedSource)) {
                        return FileVisitResult.CONTINUE;
                    }
                    if (Files.isSymbolicLink(dir)) {
                        skippedSymlinks[0]++;
                        return FileVisitResult.SKIP_SUBTREE;
                    }
                    Path namePath = dir.getFileName();
                    if (namePath != null && DEFAULT_EXCLUDED_DIRS.contains(namePath.toString())) {
                        return FileVisitResult.SKIP_SUBTREE;
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                    if (file.toAbsolutePath().normalize().equals(normalizedOutput)) {
                        return FileVisitResult.CONTINUE;
                    }
                    if (Files.isSymbolicLink(file)) {
                        skippedSymlinks[0]++;
                        return FileVisitResult.CONTINUE;
                    }
                    Path namePath = file.getFileName();
                    if (namePath != null && isExcludedFile(namePath.toString())) {
                        return FileVisitResult.CONTINUE;
                    }

                    fileCount[0]++;
                    if (fileCount[0] > maxFiles) {
                        throw new IOException("Too many files in archive (limit: " + maxFiles + ")");
                    }

                    String entryName = normalizedSource.relativize(file).toString().replace('\\', '/');
                    ZipEntry entry = new ZipEntry(entryName);
                    zos.putNextEntry(entry);

                    byte[] buffer = new byte[8192];
                    try (InputStream in = Files.newInputStream(file)) {
                        int read;
                        while ((read = in.read(buffer)) != -1) {
                            totalBytes[0] += read;
                            if (totalBytes[0] > maxTotalBytes) {
                                throw new IOException("Archive exceeds maximum uncompressed size limit (" + maxTotalBytes + " bytes)");
                            }
                            zos.write(buffer, 0, read);
                        }
                    }
                    zos.closeEntry();
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException e) {
            Files.deleteIfExists(normalizedOutput);
            throw e;
        }

        return new ZipSummary(outputZip, fileCount[0], totalBytes[0], skippedSymlinks[0]);
    }

    public static boolean isExcludedFile(String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        return lower.equals(".env") || lower.startsWith(".env.");
    }

    public record ZipSummary(Path zipFile, int fileCount, long totalBytes, int skippedSymlinks) {}
}
