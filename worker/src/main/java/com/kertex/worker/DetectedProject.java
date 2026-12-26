package com.kertex.worker;

import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import com.kertex.common.PreDeployWarning;

import java.nio.file.Path;
import java.util.List;

public record DetectedProject(
        FrameworkType framework,
        PackageManager packageManager,
        Path effectiveRoot,
        String rootDirRelative,
        String installCommand,
        String buildCommand,
        String outputDir,
        List<PreDeployWarning> warnings
) {}
