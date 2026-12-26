package com.kertex.common;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Pure comparator producing a {@link DeploymentComparison} between a current deployment
 * snapshot and the last prior READY deployment snapshot.
 */
public final class DeploymentComparator {

    private DeploymentComparator() {}

    public static DeploymentComparison compare(
            DeploymentComparison.Snapshot current,
            DeploymentComparison.Snapshot lastReady
    ) {
        if (current == null) {
            throw new IllegalArgumentException("current snapshot must not be null");
        }
        if (lastReady == null) {
            return new DeploymentComparison(
                    false,
                    false,
                    List.of(),
                    List.of(),
                    List.of(),
                    null,
                    "No prior READY deployment to compare against."
            );
        }

        boolean commitChanged = !Objects.equals(norm(current.commitSha()), norm(lastReady.commitSha()));

        List<DeploymentComparison.ConfigChange> configChanges = new ArrayList<>();
        diffConfig(configChanges, "branch", lastReady.branch(), current.branch());
        diffConfig(configChanges, "framework",
                lastReady.framework() == null ? null : lastReady.framework().name(),
                current.framework() == null ? null : current.framework().name());
        diffConfig(configChanges, "rootDir", lastReady.rootDir(), current.rootDir());
        diffConfig(configChanges, "buildCmd", lastReady.buildCmd(), current.buildCmd());
        diffConfig(configChanges, "outputDir", lastReady.outputDir(), current.outputDir());
        diffConfig(configChanges, "nodeVersion", lastReady.nodeVersion(), current.nodeVersion());

        Map<String, PreDeployWarning> baselineWarnings = indexWarnings(lastReady.warnings());
        Map<String, PreDeployWarning> currentWarnings = indexWarnings(current.warnings());

        List<PreDeployWarning> newWarnings = new ArrayList<>();
        for (Map.Entry<String, PreDeployWarning> e : currentWarnings.entrySet()) {
            if (!baselineWarnings.containsKey(e.getKey())) {
                newWarnings.add(e.getValue());
            }
        }

        List<PreDeployWarning> resolvedWarnings = new ArrayList<>();
        for (Map.Entry<String, PreDeployWarning> e : baselineWarnings.entrySet()) {
            if (!currentWarnings.containsKey(e.getKey())) {
                resolvedWarnings.add(e.getValue());
            }
        }

        Long durationDeltaMs = (current.durationMs() != null && lastReady.durationMs() != null)
                ? current.durationMs() - lastReady.durationMs()
                : null;

        String summary = buildSummary(commitChanged, configChanges.size(), newWarnings.size(), resolvedWarnings.size());

        return new DeploymentComparison(
                true,
                commitChanged,
                configChanges,
                newWarnings,
                resolvedWarnings,
                durationDeltaMs,
                summary
        );
    }

    private static void diffConfig(
            List<DeploymentComparison.ConfigChange> out,
            String key,
            String before,
            String after
    ) {
        String b = norm(before);
        String a = norm(after);
        if (!Objects.equals(b, a)) {
            out.add(new DeploymentComparison.ConfigChange(key, b, a));
        }
    }

    private static Map<String, PreDeployWarning> indexWarnings(List<PreDeployWarning> warnings) {
        Map<String, PreDeployWarning> map = new LinkedHashMap<>();
        for (PreDeployWarning w : warnings) {
            if (w == null) {
                continue;
            }
            String key = norm(w.code()) + "::" + norm(w.filePath());
            map.putIfAbsent(key, w);
        }
        return map;
    }

    private static String norm(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }

    private static String buildSummary(
            boolean commitChanged,
            int configChanges,
            int newWarnings,
            int resolvedWarnings
    ) {
        List<String> parts = new ArrayList<>();
        if (commitChanged) {
            parts.add("commit changed");
        }
        if (configChanges > 0) {
            parts.add(configChanges + (configChanges == 1 ? " config change" : " config changes"));
        }
        if (newWarnings > 0) {
            parts.add(newWarnings + (newWarnings == 1 ? " new warning" : " new warnings"));
        }
        if (resolvedWarnings > 0) {
            parts.add(resolvedWarnings + (resolvedWarnings == 1 ? " resolved warning" : " resolved warnings"));
        }
        if (parts.isEmpty()) {
            return "No commit, config, or warning changes since last READY deployment.";
        }
        return "Since last READY deployment: " + String.join(", ", parts) + ".";
    }
}
