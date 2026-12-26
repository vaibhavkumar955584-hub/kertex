package com.kertex.worker;

import com.kertex.common.DeploymentStatus;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class JobClaimGuardTest {

    @Test
    void validatesAllowedLifecycleTransitions() {
        assertTrue(JobClaimGuard.canTransition(DeploymentStatus.QUEUED, DeploymentStatus.BUILDING));
        assertTrue(JobClaimGuard.canTransition(DeploymentStatus.QUEUED, DeploymentStatus.CANCELLED));

        assertTrue(JobClaimGuard.canTransition(DeploymentStatus.BUILDING, DeploymentStatus.PUBLISHING));
        assertTrue(JobClaimGuard.canTransition(DeploymentStatus.BUILDING, DeploymentStatus.FAILED));
        assertTrue(JobClaimGuard.canTransition(DeploymentStatus.BUILDING, DeploymentStatus.CANCELLED));
        assertTrue(JobClaimGuard.canTransition(DeploymentStatus.BUILDING, DeploymentStatus.TIMED_OUT));

        assertTrue(JobClaimGuard.canTransition(DeploymentStatus.PUBLISHING, DeploymentStatus.READY));
        assertTrue(JobClaimGuard.canTransition(DeploymentStatus.PUBLISHING, DeploymentStatus.FAILED));
        assertTrue(JobClaimGuard.canTransition(DeploymentStatus.PUBLISHING, DeploymentStatus.CANCELLED));
        assertTrue(JobClaimGuard.canTransition(DeploymentStatus.PUBLISHING, DeploymentStatus.TIMED_OUT));

        assertDoesNotThrow(() -> JobClaimGuard.assertTransition(DeploymentStatus.QUEUED, DeploymentStatus.BUILDING));
    }

    @Test
    void rejectsInvalidAndTerminalTransitions() {
        assertFalse(JobClaimGuard.canTransition(DeploymentStatus.QUEUED, DeploymentStatus.READY));
        assertFalse(JobClaimGuard.canTransition(DeploymentStatus.QUEUED, DeploymentStatus.PUBLISHING));
        assertFalse(JobClaimGuard.canTransition(DeploymentStatus.BUILDING, DeploymentStatus.READY));
        assertFalse(JobClaimGuard.canTransition(DeploymentStatus.BUILDING, DeploymentStatus.QUEUED));
        assertFalse(JobClaimGuard.canTransition(DeploymentStatus.PUBLISHING, DeploymentStatus.BUILDING));
        assertFalse(JobClaimGuard.canTransition(null, DeploymentStatus.BUILDING));
        assertFalse(JobClaimGuard.canTransition(DeploymentStatus.QUEUED, null));

        for (DeploymentStatus terminal : new DeploymentStatus[]{
                DeploymentStatus.READY,
                DeploymentStatus.FAILED,
                DeploymentStatus.CANCELLED,
                DeploymentStatus.TIMED_OUT
        }) {
            assertTrue(JobClaimGuard.isTerminal(terminal));
            for (DeploymentStatus target : DeploymentStatus.values()) {
                assertFalse(JobClaimGuard.canTransition(terminal, target),
                        "Terminal state " + terminal + " must not transition to " + target);
            }
        }

        assertThrows(IllegalStateException.class,
                () -> JobClaimGuard.assertTransition(DeploymentStatus.READY, DeploymentStatus.BUILDING));
    }

    @Test
    void enforcesMonotonicSeqAndPinnedRollbackRule() {
        // Newer seq on unpinned project -> allowed
        JobClaimGuard.PublishDecision ok = JobClaimGuard.decidePublish(5, 4, false);
        assertTrue(ok.allowed());
        assertTrue(JobClaimGuard.canPublish(5, 4, false));

        // Older seq finishes after newer -> skipped
        JobClaimGuard.PublishDecision stale = JobClaimGuard.decidePublish(3, 4, false);
        assertFalse(stale.allowed());
        assertFalse(JobClaimGuard.canPublish(3, 4, false));
        assertTrue(stale.reason().toLowerCase().contains("stale"));

        // Duplicate seq -> skipped
        assertFalse(JobClaimGuard.canPublish(4, 4, false));

        // Newer seq on pinned project after rollback -> skipped
        JobClaimGuard.PublishDecision pinned = JobClaimGuard.decidePublish(10, 4, true);
        assertFalse(pinned.allowed());
        assertFalse(JobClaimGuard.canPublish(10, 4, true));
        assertTrue(pinned.reason().toLowerCase().contains("pinned"));
    }
}
