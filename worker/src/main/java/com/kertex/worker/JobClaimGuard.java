package com.kertex.worker;

import com.kertex.common.DeploymentStatus;

import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

/**
 * Concurrency guard for worker job lifecycle transitions and monotonic release publishing.
 */
public final class JobClaimGuard {

    private static final Map<DeploymentStatus, Set<DeploymentStatus>> ALLOWED_TRANSITIONS =
            new EnumMap<>(DeploymentStatus.class);

    static {
        ALLOWED_TRANSITIONS.put(DeploymentStatus.QUEUED, EnumSet.of(
                DeploymentStatus.BUILDING,
                DeploymentStatus.CANCELLED
        ));
        ALLOWED_TRANSITIONS.put(DeploymentStatus.BUILDING, EnumSet.of(
                DeploymentStatus.PUBLISHING,
                DeploymentStatus.FAILED,
                DeploymentStatus.CANCELLED,
                DeploymentStatus.TIMED_OUT
        ));
        ALLOWED_TRANSITIONS.put(DeploymentStatus.PUBLISHING, EnumSet.of(
                DeploymentStatus.READY,
                DeploymentStatus.FAILED,
                DeploymentStatus.CANCELLED,
                DeploymentStatus.TIMED_OUT
        ));
        // Terminal states have no outgoing transitions.
        ALLOWED_TRANSITIONS.put(DeploymentStatus.READY, EnumSet.noneOf(DeploymentStatus.class));
        ALLOWED_TRANSITIONS.put(DeploymentStatus.FAILED, EnumSet.noneOf(DeploymentStatus.class));
        ALLOWED_TRANSITIONS.put(DeploymentStatus.CANCELLED, EnumSet.noneOf(DeploymentStatus.class));
        ALLOWED_TRANSITIONS.put(DeploymentStatus.TIMED_OUT, EnumSet.noneOf(DeploymentStatus.class));
    }

    private JobClaimGuard() {}

    public record PublishDecision(boolean allowed, String reason) {}

    public static boolean isTerminal(DeploymentStatus status) {
        return status == DeploymentStatus.READY
                || status == DeploymentStatus.FAILED
                || status == DeploymentStatus.CANCELLED
                || status == DeploymentStatus.TIMED_OUT;
    }

    public static boolean canTransition(DeploymentStatus from, DeploymentStatus to) {
        if (from == null || to == null) {
            return false;
        }
        Set<DeploymentStatus> allowed = ALLOWED_TRANSITIONS.get(from);
        return allowed != null && allowed.contains(to);
    }

    public static void assertTransition(DeploymentStatus from, DeploymentStatus to) {
        if (!canTransition(from, to)) {
            throw new IllegalStateException("Invalid deployment status transition: " + from + " -> " + to);
        }
    }

    /**
     * Enforces the monotonic {@code seq} publishing rule:
     * <ul>
     *   <li>If the project is pinned after a rollback, skip publishing.</li>
     *   <li>If {@code jobSeq <= latestPublishedSeq}, skip publishing (older/duplicate build finished late).</li>
     *   <li>Otherwise allow publishing.</li>
     * </ul>
     */
    public static PublishDecision decidePublish(long jobSeq, long latestPublishedSeq, boolean projectPinned) {
        if (projectPinned) {
            return new PublishDecision(false, "Project is pinned after rollback; skipping automatic publish for seq " + jobSeq + ".");
        }
        if (jobSeq <= latestPublishedSeq) {
            return new PublishDecision(false, "Stale build seq " + jobSeq + " <= latest published seq " + latestPublishedSeq + "; skipping publish.");
        }
        return new PublishDecision(true, "Allowed: seq " + jobSeq + " > latest published seq " + latestPublishedSeq + ".");
    }

    public static boolean canPublish(long jobSeq, long latestPublishedSeq, boolean projectPinned) {
        return decidePublish(jobSeq, latestPublishedSeq, projectPinned).allowed();
    }
}
