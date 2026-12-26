package com.kertex.worker;

import com.kertex.common.QueueContract;

import java.util.Map;

public record BuildRequest(
        String deploymentId,
        String slug,
        String repoUrl,
        String ref,
        String rootDirOverride,
        String buildCmdOverride,
        String outputDirOverride,
        String nodeVersion,
        Map<String, String> envVars,
        QueueContract.SourceType sourceType,
        String uploadPath
) {
    public BuildRequest {
        if (envVars == null) {
            envVars = Map.of();
        }
        if (sourceType == null) {
            sourceType = QueueContract.SourceType.GIT;
        }
    }

    public BuildRequest(
            String deploymentId,
            String slug,
            String repoUrl,
            String ref,
            String rootDirOverride,
            String buildCmdOverride,
            String outputDirOverride,
            String nodeVersion,
            Map<String, String> envVars
    ) {
        this(deploymentId, slug, repoUrl, ref, rootDirOverride, buildCmdOverride, outputDirOverride,
                nodeVersion, envVars, QueueContract.SourceType.GIT, null);
    }
}
