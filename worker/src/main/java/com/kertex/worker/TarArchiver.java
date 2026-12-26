package com.kertex.worker;

import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.apache.commons.compress.archivers.tar.TarArchiveOutputStream;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.Set;

/**
 * Safe tar packer/extractor that:
 * - Excludes .git and node_modules when packing build input
 * - Rejects symlinks, hard links, absolute paths, and ../ traversal on extract
 * - Enforces file count and total extracted size limits
 */
public final class TarArchiver {

    private static final Set<String> EXCLUDED_DIRS = Set.of(".git", "node_modules");
    public static final int DEFAULT_MAX_FILES = 20_000;
    public static final long DEFAULT_MAX_BYTES = 250L * 1024 * 1024; // 250 MB

    private TarArchiver() {}

    public static void packDirectory(Path sourceDir, Path targetTar) throws IOException {
        try (OutputStream fos = Files.newOutputStream(targetTar);
             BufferedOutputStream bos = new BufferedOutputStream(fos);
             TarArchiveOutputStream tos = new TarArchiveOutputStream(bos)) {
            tos.setLongFileMode(TarArchiveOutputStream.LONGFILE_POSIX);

            Path normalizedRoot = sourceDir.toAbsolutePath().normalize();
            Files.walkFileTree(normalizedRoot, new SimpleFileVisitor<>() {
                @Override
                public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) {
                    if (!dir.equals(normalizedRoot)) {
                        String name = dir.getFileName().toString();
                        if (EXCLUDED_DIRS.contains(name)) {
                            return FileVisitResult.SKIP_SUBTREE;
                        }
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                    if (Files.isSymbolicLink(file)) {
                        // Never pack symlinks into the build container
                        return FileVisitResult.CONTINUE;
                    }
                    String rel = normalizedRoot.relativize(file).toString().replace('\\', '/');
                    TarArchiveEntry entry = new TarArchiveEntry(file.toFile(), rel);
                    tos.putArchiveEntry(entry);
                    Files.copy(file, tos);
                    tos.closeArchiveEntry();
                    return FileVisitResult.CONTINUE;
                }
            });
            tos.finish();
        }
    }

    public static ExtractStats extractSafely(Path tarFile, Path destDir, int maxFiles, long maxBytes) throws IOException {
        Files.createDirectories(destDir);
        Path normalizedDest = destDir.toAbsolutePath().normalize();
        int fileCount = 0;
        long totalBytes = 0;

        try (InputStream fis = Files.newInputStream(tarFile);
             BufferedInputStream bis = new BufferedInputStream(fis);
             TarArchiveInputStream tis = new TarArchiveInputStream(bis)) {
            TarArchiveEntry entry;
            while ((entry = tis.getNextEntry()) != null) {
                if (entry.isSymbolicLink() || entry.isLink()) {
                    throw new SecurityException("Rejected unsafe symlink/link in archive: " + entry.getName());
                }

                String name = entry.getName().replace('\\', '/');
                if (name.startsWith("/") || name.matches("^[A-Za-z]:/.*") || name.contains("..")) {
                    throw new SecurityException("Rejected unsafe path in archive: " + entry.getName());
                }

                Path target = normalizedDest.resolve(name).normalize();
                if (!target.startsWith(normalizedDest)) {
                    throw new SecurityException("Archive entry escapes destination directory: " + entry.getName());
                }

                if (entry.isDirectory()) {
                    Files.createDirectories(target);
                    continue;
                }

                fileCount++;
                if (fileCount > maxFiles) {
                    throw new SecurityException("Build output exceeds maximum file count (" + maxFiles + ")");
                }

                Path parent = target.getParent();
                if (parent != null) {
                    Files.createDirectories(parent);
                }

                try (OutputStream out = Files.newOutputStream(target)) {
                    byte[] buf = new byte[8192];
                    int read;
                    while ((read = tis.read(buf)) != -1) {
                        totalBytes += read;
                        if (totalBytes > maxBytes) {
                            throw new SecurityException("Build output exceeds maximum allowed size (" + maxBytes + " bytes)");
                        }
                        out.write(buf, 0, read);
                    }
                }
            }
        }

        return new ExtractStats(fileCount, totalBytes);
    }

    public static void validatePublishedDir(Path releaseDir) throws IOException {
        if (!Files.isDirectory(releaseDir)) {
            throw new IOException("Release directory does not exist: " + releaseDir);
        }
        try (var stream = Files.walk(releaseDir)) {
            boolean hasSymlink = stream.anyMatch(Files::isSymbolicLink);
            if (hasSymlink) {
                throw new SecurityException("Build output contains symlinks, which are forbidden.");
            }
        }
        Path indexHtml = releaseDir.resolve("index.html");
        if (!Files.isRegularFile(indexHtml) || Files.size(indexHtml) == 0) {
            throw new IOException("EMPTY_OUTPUT: Missing or empty index.html in build output.");
        }
    }

    public record ExtractStats(int fileCount, long totalBytes) {}
}
