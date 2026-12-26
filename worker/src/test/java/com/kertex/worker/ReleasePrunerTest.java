package com.kertex.worker;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Instant;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class ReleasePrunerTest {

    @TempDir
    Path tempDir;

    @Test
    void prunesOldestNonLiveReleasesAndNeverDeletesLiveOrProtected() throws IOException {
        Path sitesRoot = tempDir.resolve("sites");
        Path releases = sitesRoot.resolve("_releases");
        Files.createDirectories(releases);

        Instant base = Instant.parse("2025-01-01T00:00:00Z");
        createRelease(releases, "dep-1", base.plusSeconds(10)); // oldest, LIVE via symlink or marker
        createRelease(releases, "dep-2", base.plusSeconds(20)); // oldest non-live -> pruned
        createRelease(releases, "dep-3", base.plusSeconds(30)); // non-live -> pruned
        createRelease(releases, "dep-4", base.plusSeconds(40)); // explicitly protected -> kept
        createRelease(releases, "dep-5", base.plusSeconds(50)); // newest non-live -> kept (keepRecent=1)

        // Publish dep-1 via AtomicPublisher (creates symlink on Linux/dev-mode Windows, or dir swap + marker on Windows)
        Path projectDir = sitesRoot.resolve("demo-app");
        Files.createDirectories(projectDir);
        Path current = projectDir.resolve("current");
        Path relTarget = projectDir.relativize(releases.resolve("dep-1"));
        try {
            Files.createSymbolicLink(current, relTarget);
        } catch (UnsupportedOperationException | IOException e) {
            Files.createDirectories(current);
            Files.writeString(current.resolve("index.html"), "<h1>dep-1</h1>");
            Files.writeString(projectDir.resolve(".current-release"), "dep-1");
        }

        ReleasePruner.PruneResult result = ReleasePruner.pruneOldReleases(sitesRoot, 1, Set.of("dep-4"));

        assertTrue(result.protectedReleases().contains("dep-1"));
        assertTrue(result.protectedReleases().contains("dep-4"));
        assertEquals(2, result.deletedReleases().size());
        assertTrue(result.deletedReleases().contains("dep-2"));
        assertTrue(result.deletedReleases().contains("dep-3"));

        // Verify live, protected, and most recent remain on disk
        assertTrue(Files.isDirectory(releases.resolve("dep-1")));
        assertFalse(Files.exists(releases.resolve("dep-2")));
        assertFalse(Files.exists(releases.resolve("dep-3")));
        assertTrue(Files.isDirectory(releases.resolve("dep-4")));
        assertTrue(Files.isDirectory(releases.resolve("dep-5")));
    }

    @Test
    void pruneIfLowDiskSpaceSkipsWhenEnoughSpaceAndPrunesWhenThresholdTooHigh() throws IOException {
        Path sitesRoot = tempDir.resolve("sites-threshold");
        Path releases = sitesRoot.resolve("_releases");
        Files.createDirectories(releases);

        Instant base = Instant.parse("2025-01-01T00:00:00Z");
        createRelease(releases, "old-1", base.plusSeconds(10));
        createRelease(releases, "old-2", base.plusSeconds(20));
        createRelease(releases, "live-3", base.plusSeconds(30));

        // 0 bytes threshold -> nothing pruned
        ReleasePruner.PruneResult skipped = ReleasePruner.pruneIfLowDiskSpace(sitesRoot, 0L, 1, Set.of("live-3"));
        assertFalse(skipped.belowThreshold());
        assertTrue(skipped.deletedReleases().isEmpty());
        assertTrue(Files.isDirectory(releases.resolve("old-1")));

        // Long.MAX_VALUE threshold -> triggers pruning, still never deletes live-3
        ReleasePruner.PruneResult pruned = ReleasePruner.pruneIfLowDiskSpace(sitesRoot, Long.MAX_VALUE, 1, Set.of("live-3"));
        assertTrue(pruned.belowThreshold());
        assertTrue(pruned.deletedReleases().contains("old-1"));
        assertTrue(pruned.deletedReleases().contains("old-2"));
        assertTrue(Files.isDirectory(releases.resolve("live-3")));
    }

    private static void createRelease(Path releasesDir, String id, Instant modified) throws IOException {
        Path dir = releasesDir.resolve(id);
        Files.createDirectories(dir);
        Files.writeString(dir.resolve("index.html"), "<h1>" + id + "</h1>");
        Files.setLastModifiedTime(dir, FileTime.from(modified));
    }
}
