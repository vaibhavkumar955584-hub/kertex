package com.kertex.worker;

import com.kertex.common.DeploymentStatus;
import com.kertex.common.ErrorDiagnosis;
import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import com.kertex.common.PreDeployWarning;

import java.nio.file.Path;
import java.time.Instant;
import java.util.List;

public record BuildResult(
        String deploymentId,
        String slug,
        DeploymentStatus status,
        FrameworkType framework,
        PackageManager packageManager,
        String rootDir,
        String buildCommand,
        String outputDir,
        String commitSha,
        Path releaseDir,
        Path liveLink,
        String log,
        boolean logTruncated,
        String errorCode,
        ErrorDiagnosis diagnosis,
        List<PreDeployWarning> warnings,
        Instant startedAt,
        Instant finishedAt
) {}
