package com.kertex.worker;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

/**
 * Checks free disk space before building and prunes oldest non-live releases
 * in `_releases/` while never deleting any release referenced by `<slug>/current`.
 */
public final class ReleasePruner {

    private static final Logger log = LoggerFactory.getLogger(ReleasePruner.class);
    private static final String RELEASES_DIR = "_releases";

    private ReleasePruner() {}

    public record PruneResult(
            long freeBytesBefore,
            long freeBytesAfter,
            boolean belowThreshold,
            List<String> deletedReleases,
            Set<String> protectedReleases
    ) {}

    public static long getUsableSpaceBytes(Path path) throws IOException {
        Path existing = path.toAbsolutePath().normalize();
        while (existing != null && !Files.exists(existing)) {
            existing = existing.getParent();
        }
        if (existing == null) {
            throw new IOException("Could not determine filesystem for path: " + path);
        }
        return Files.getFileStore(existing).getUsableSpace();
    }

    public static PruneResult pruneIfLowDiskSpace(Path sitesRoot, long minFreeBytes, int keepRecentCount) throws IOException {
        return pruneIfLowDiskSpace(sitesRoot, minFreeBytes, keepRecentCount, Set.of());
    }

    public static PruneResult pruneIfLowDiskSpace(
            Path sitesRoot,
            long minFreeBytes,
            int keepRecentCount,
            Set<String> extraProtectedIds
    ) throws IOException {
        long freeBefore = getUsableSpaceBytes(sitesRoot);
        Set<String> liveIds = collectLiveReleaseIds(sitesRoot, extraProtectedIds);
        if (freeBefore >= minFreeBytes) {
            return new PruneResult(freeBefore, freeBefore, false, List.of(), liveIds);
        }

        PruneResult result = pruneOldReleases(sitesRoot, keepRecentCount, extraProtectedIds);
        long freeAfter = getUsableSpaceBytes(sitesRoot);

        // If still below threshold, prune all remaining non-live releases.
        if (freeAfter < minFreeBytes && keepRecentCount > 0) {
            PruneResult aggressive = pruneOldReleases(sitesRoot, 0, extraProtectedIds);
            List<String> combined = new ArrayList<>(result.deletedReleases());
            combined.addAll(aggressive.deletedReleases());
            freeAfter = getUsableSpaceBytes(sitesRoot);
            return new PruneResult(freeBefore, freeAfter, true, combined, aggressive.protectedReleases());
        }

        return new PruneResult(freeBefore, freeAfter, true, result.deletedReleases(), result.protectedReleases());
    }

    public static PruneResult pruneOldReleases(Path sitesRoot, int keepRecentCount, Set<String> extraProtectedIds) throws IOException {
        Path normSites = sitesRoot.toAbsolutePath().normalize();
        long freeBefore = getUsableSpaceBytes(normSites);
        Set<String> protectedIds = collectLiveReleaseIds(normSites, extraProtectedIds);
        Path releasesDir = normSites.resolve(RELEASES_DIR);
        if (!Files.isDirectory(releasesDir)) {
            return new PruneResult(freeBefore, freeBefore, false, List.of(), protectedIds);
        }

        List<Path> candidates = new ArrayList<>();
        try (Stream<Path> list = Files.list(releasesDir)) {
            for (Path entry : list.toList()) {
                if (!Files.isDirectory(entry)) {
                    continue;
                }
                String releaseId = entry.getFileName().toString();
                if (protectedIds.contains(releaseId)) {
                    continue;
                }
                candidates.add(entry);
            }
        }

        // Oldest first by lastModifiedTime, then by name for deterministic ordering.
        candidates.sort(Comparator.comparing(ReleasePruner::lastModifiedQuietly)
                .thenComparing(p -> p.getFileName().toString()));

        int maxToDelete = Math.max(0, candidates.size() - Math.max(0, keepRecentCount));
        List<String> deleted = new ArrayList<>();

        for (int i = 0; i < maxToDelete; i++) {
            Path release = candidates.get(i);
            String releaseId = release.getFileName().toString();
            if (protectedIds.contains(releaseId)) {
                continue;
            }
            AtomicPublisher.deleteRecursively(release);
            deleted.add(releaseId);
            log.info("Pruned old release {}", releaseId);
        }

        long freeAfter = getUsableSpaceBytes(normSites);
        return new PruneResult(freeBefore, freeAfter, false, deleted, protectedIds);
    }

    /**
     * Collects all release IDs currently referenced by any `<slug>/current` symlink
     * (plus any explicitly protected IDs provided by the caller).
     */
    public static Set<String> collectLiveReleaseIds(Path sitesRoot, Set<String> extraProtectedIds) throws IOException {
        Set<String> protectedIds = new HashSet<>();
        if (extraProtectedIds != null) {
            protectedIds.addAll(extraProtectedIds);
        }

        Path normSites = sitesRoot.toAbsolutePath().normalize();
        if (!Files.isDirectory(normSites)) {
            return protectedIds;
        }
        Path releasesDir = normSites.resolve(RELEASES_DIR).normalize();

        try (Stream<Path> slugDirs = Files.list(normSites)) {
            for (Path slugDir : slugDirs.toList()) {
                if (!Files.isDirectory(slugDir)) {
                    continue;
                }
                String name = slugDir.getFileName().toString();
                if (RELEASES_DIR.equals(name) || name.startsWith(".")) {
                    continue;
                }

                Path current = slugDir.resolve("current");
                if (Files.isSymbolicLink(current)) {
                    try {
                        Path rawTarget = Files.readSymbolicLink(current);
                        Path resolved = rawTarget.isAbsolute()
                                ? rawTarget.normalize()
                                : current.getParent().resolve(rawTarget).normalize();
                        if (resolved.startsWith(releasesDir) && resolved.getFileName() != null) {
                            protectedIds.add(resolved.getFileName().toString());
                        } else if (rawTarget.getFileName() != null) {
                            protectedIds.add(rawTarget.getFileName().toString());
                        }
                    } catch (IOException e) {
                        log.warn("Could not read symlink {}: {}", current, e.getMessage());
                    }
                } else if (Files.isDirectory(current)) {
                    // Fallback for non-symlink directory swaps (e.g. Windows dev):
                    // protect release ID recorded in sibling marker file if present.
                    Path marker = slugDir.resolve(".current-release");
                    if (Files.isRegularFile(marker)) {
                        try {
                            String id = Files.readString(marker).trim();
                            if (!id.isEmpty()) {
                                protectedIds.add(id);
                            }
                        } catch (IOException ignored) {
                            // Ignore unreadable marker
                        }
                    }
                }
            }
        }
        return protectedIds;
    }

    private static FileTime lastModifiedQuietly(Path path) {
        try {
            return Files.getLastModifiedTime(path);
        } catch (IOException e) {
            return FileTime.fromMillis(0);
        }
    }
}
