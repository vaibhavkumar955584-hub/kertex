package com.kertex.worker;

import com.kertex.common.SlugValidator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.FileSystemException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Comparator;
import java.util.stream.Stream;

/**
 * Publishes validated build outputs into `_releases/<deploymentId>/` and atomically
 * repoints `<slug>/current` to the new release.
 */
public final class AtomicPublisher {

    private static final Logger log = LoggerFactory.getLogger(AtomicPublisher.class);
    private final Path sitesRoot;

    public AtomicPublisher(Path sitesRoot) {
        this.sitesRoot = sitesRoot.toAbsolutePath().normalize();
    }

    public Path releaseDirFor(String deploymentId) {
        return sitesRoot.resolve("_releases").resolve(deploymentId);
    }

    public Path currentLinkFor(String slug) {
        SlugValidator.requireValid(slug);
        return sitesRoot.resolve(slug).resolve("current");
    }

    public PublishResult publishFromTar(String slug, String deploymentId, Path outputTar) throws IOException {
        SlugValidator.requireValid(slug);
        Path releaseDir = releaseDirFor(deploymentId);
        if (Files.exists(releaseDir)) {
            deleteRecursively(releaseDir);
        }
        Files.createDirectories(releaseDir);

        TarArchiver.extractSafely(outputTar, releaseDir, TarArchiver.DEFAULT_MAX_FILES, TarArchiver.DEFAULT_MAX_BYTES);
        TarArchiver.validatePublishedDir(releaseDir);

        Path liveLink = repointCurrent(slug, releaseDir);
        return new PublishResult(releaseDir, liveLink);
    }

    public PublishResult publishFromDirectory(String slug, String deploymentId, Path builtDir) throws IOException {
        SlugValidator.requireValid(slug);
        TarArchiver.validatePublishedDir(builtDir);

        Path releaseDir = releaseDirFor(deploymentId);
        if (Files.exists(releaseDir)) {
            deleteRecursively(releaseDir);
        }
        copyDirectoryNoSymlinks(builtDir, releaseDir);
        TarArchiver.validatePublishedDir(releaseDir);

        Path liveLink = repointCurrent(slug, releaseDir);
        return new PublishResult(releaseDir, liveLink);
    }

    public Path repointCurrent(String slug, Path releaseDir) throws IOException {
        Path projectDir = sitesRoot.resolve(slug);
        Files.createDirectories(projectDir);
        Path current = projectDir.resolve("current");
        Path tempLink = projectDir.resolve(".current-" + System.nanoTime());

        // Use relative symlink target so Caddy mounted at /srv/sites resolves it cleanly inside Docker.
        Path relativeTarget = projectDir.relativize(releaseDir.toAbsolutePath().normalize());

        try {
            Files.createSymbolicLink(tempLink, relativeTarget);
            try {
                Files.move(tempLink, current, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(tempLink, current, StandardCopyOption.REPLACE_EXISTING);
            }
            return current;
        } catch (UnsupportedOperationException | FileSystemException symlinkErr) {
            // Windows without Developer Mode may disallow symlinks; copy-swap cleanly for local dev.
            Files.deleteIfExists(tempLink);
            log.warn("Symlink creation unavailable ({}); falling back to directory swap for local dev.", symlinkErr.getMessage());
            Path stagingDir = projectDir.resolve(".current-stage-" + System.nanoTime());
            copyDirectoryNoSymlinks(releaseDir, stagingDir);
            if (Files.exists(current)) {
                Path oldDir = projectDir.resolve(".current-old-" + System.nanoTime());
                Files.move(current, oldDir);
                Files.move(stagingDir, current);
                deleteRecursively(oldDir);
            } else {
                Files.move(stagingDir, current);
            }
            Path releaseName = releaseDir.getFileName();
            if (releaseName != null) {
                Files.writeString(projectDir.resolve(".current-release"), releaseName.toString());
            }
            return current;
        }
    }

    private static void copyDirectoryNoSymlinks(Path source, Path target) throws IOException {
        Path normalizedSrc = source.toAbsolutePath().normalize();
        Files.createDirectories(target);
        try (Stream<Path> walk = Files.walk(normalizedSrc)) {
            for (Path p : walk.toList()) {
                if (Files.isSymbolicLink(p)) {
                    throw new SecurityException("Refusing to copy symlink: " + p);
                }
                Path dest = target.resolve(normalizedSrc.relativize(p));
                if (Files.isDirectory(p)) {
                    Files.createDirectories(dest);
                } else {
                    Files.copy(p, dest, StandardCopyOption.REPLACE_EXISTING);
                }
            }
        }
    }

    public static void deleteRecursively(Path dir) throws IOException {
        if (!Files.exists(dir)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException ignored) {
                    // Best-effort cleanup
                }
            });
        }
    }

    public record PublishResult(Path releaseDir, Path liveLink) {}
}
