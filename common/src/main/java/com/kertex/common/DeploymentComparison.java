package com.kertex.common;

import java.util.List;

/**
 * Structured diff between a deployment and the last prior READY deployment.
 */
public record DeploymentComparison(
        boolean hasBaseline,
        boolean commitChanged,
        List<ConfigChange> configChanges,
        List<PreDeployWarning> newWarnings,
        List<PreDeployWarning> resolvedWarnings,
        Long durationDeltaMs,
        String summary
) {
    public DeploymentComparison {
        configChanges = configChanges == null ? List.of() : List.copyOf(configChanges);
        newWarnings = newWarnings == null ? List.of() : List.copyOf(newWarnings);
        resolvedWarnings = resolvedWarnings == null ? List.of() : List.copyOf(resolvedWarnings);
    }

    public record ConfigChange(
            String key,
            String before,
            String after
    ) {}

    public record Snapshot(
            String deploymentId,
            long seq,
            String commitSha,
            String branch,
            FrameworkType framework,
            String rootDir,
            String buildCmd,
            String outputDir,
            String nodeVersion,
            String errorCode,
            Long durationMs,
            List<PreDeployWarning> warnings
    ) {
        public Snapshot {
            warnings = warnings == null ? List.of() : List.copyOf(warnings);
        }
    }
}
