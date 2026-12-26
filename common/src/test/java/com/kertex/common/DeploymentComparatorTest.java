package com.kertex.common;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class DeploymentComparatorTest {

    @Test
    void compareWithNoBaselineReturnsHasBaselineFalse() {
        DeploymentComparison.Snapshot current = new DeploymentComparison.Snapshot(
                "dep-1", 1L, "aaa111", "main", FrameworkType.VITE, ".", "npm run build", "dist", "20",
                "BUILD_FAILED", 4500L, List.of()
        );

        DeploymentComparison diff = DeploymentComparator.compare(current, null);
        assertFalse(diff.hasBaseline());
        assertFalse(diff.commitChanged());
        assertTrue(diff.configChanges().isEmpty());
        assertTrue(diff.newWarnings().isEmpty());
        assertTrue(diff.resolvedWarnings().isEmpty());
        assertNull(diff.durationDeltaMs());
        assertTrue(diff.summary().contains("No prior READY deployment"));
    }

    @Test
    void compareDetectsCommitConfigWarningAndDurationDeltas() {
        PreDeployWarning kept = new PreDeployWarning(
                "LOCALHOST_URL", PreDeployWarning.Severity.WARNING,
                "Localhost URL", "Found localhost", "src/api.ts"
        );
        PreDeployWarning resolved = new PreDeployWarning(
                "MULTIPLE_LOCKFILES", PreDeployWarning.Severity.WARNING,
                "Multiple lockfiles", "Extra lockfile", "."
        );
        PreDeployWarning added = new PreDeployWarning(
                "HARDCODED_SECRET", PreDeployWarning.Severity.CRITICAL,
                "Hardcoded secret", "Token leaked", "src/config.ts"
        );

        DeploymentComparison.Snapshot lastReady = new DeploymentComparison.Snapshot(
                "dep-1", 1L, "aaa111", "main", FrameworkType.VITE, ".", "npm run build", "dist", "20",
                null, 5000L, List.of(kept, resolved)
        );
        DeploymentComparison.Snapshot current = new DeploymentComparison.Snapshot(
                "dep-2", 2L, "bbb222", "main", FrameworkType.VITE, "web", "npm run build", "build", "20",
                "OUTPUT_NOT_FOUND", 7200L, List.of(kept, added)
        );

        DeploymentComparison diff = DeploymentComparator.compare(current, lastReady);
        assertTrue(diff.hasBaseline());
        assertTrue(diff.commitChanged());
        assertEquals(2200L, diff.durationDeltaMs());

        assertEquals(List.of(
                new DeploymentComparison.ConfigChange("rootDir", ".", "web"),
                new DeploymentComparison.ConfigChange("outputDir", "dist", "build")
        ), diff.configChanges());

        assertEquals(List.of(added), diff.newWarnings());
        assertEquals(List.of(resolved), diff.resolvedWarnings());
        assertTrue(diff.summary().contains("commit changed"));
        assertTrue(diff.summary().contains("2 config changes"));
        assertTrue(diff.summary().contains("1 new warning"));
        assertTrue(diff.summary().contains("1 resolved warning"));
    }

    @Test
    void compareWithIdenticalSnapshotsReportsNoChanges() {
        PreDeployWarning w = new PreDeployWarning(
                "LOCALHOST_URL", PreDeployWarning.Severity.WARNING,
                "Localhost URL", "Found localhost", "src/api.ts"
        );
        DeploymentComparison.Snapshot s1 = new DeploymentComparison.Snapshot(
                "dep-1", 1L, "aaa111", "main", FrameworkType.VITE, ".", "npm run build", "dist", "20",
                null, 5000L, List.of(w)
        );
        DeploymentComparison.Snapshot s2 = new DeploymentComparison.Snapshot(
                "dep-2", 2L, "aaa111", "main", FrameworkType.VITE, ".", "npm run build", "dist", "20",
                null, 5000L, List.of(w)
        );

        DeploymentComparison diff = DeploymentComparator.compare(s2, s1);
        assertTrue(diff.hasBaseline());
        assertFalse(diff.commitChanged());
        assertTrue(diff.configChanges().isEmpty());
        assertTrue(diff.newWarnings().isEmpty());
        assertTrue(diff.resolvedWarnings().isEmpty());
        assertEquals(0L, diff.durationDeltaMs());
        assertEquals("No commit, config, or warning changes since last READY deployment.", diff.summary());
    }

    @Test
    void rejectsNullCurrentSnapshot() {
        assertThrows(IllegalArgumentException.class, () -> DeploymentComparator.compare(null, null));
    }
}
