package com.kertex.common;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.UncheckedIOException;

/**
 * Shared Redis Streams queue contract between the API and worker modules.
 */
public final class QueueContract {

    public static final String BUILD_STREAM = "kertex:builds";
    public static final String WORKER_GROUP = "kertex-workers";
    public static final String RESULTS_STREAM = "kertex:results";
    public static final String API_RESULTS_GROUP = "kertex-api";
    public static final String LOG_STREAM_PREFIX = "kertex:logs:";
    public static final String HEARTBEAT_PREFIX = "kertex:hb:";

    private static final ObjectMapper MAPPER = new ObjectMapper()
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);

    private QueueContract() {
    }

    public static String logStreamFor(String deploymentId) {
        return LOG_STREAM_PREFIX + requireDeploymentId(deploymentId);
    }

    public static String heartbeatKeyFor(String deploymentId) {
        return HEARTBEAT_PREFIX + requireDeploymentId(deploymentId);
    }

    private static String requireDeploymentId(String deploymentId) {
        if (deploymentId == null || deploymentId.isBlank()) {
            throw new IllegalArgumentException("deploymentId must not be null or blank");
        }
        return deploymentId;
    }

    public enum SourceType {
        GIT,
        UPLOAD
    }

    public record BuildJobMessage(
            String deploymentId,
            String projectId,
            String slug,
            long seq,
            SourceType sourceType,
            String repoUrl,
            String ref,
            String commitSha,
            String uploadPath,
            String rootDir,
            String buildCmd,
            String outputDir,
            String nodeVersion,
            int attempt
    ) {
    }

    public record BuildLogEvent(
            String deploymentId,
            String line,
            long ts,
            boolean eof
    ) {
    }

    public record BuildResultEvent(
            String deploymentId,
            String projectId,
            String slug,
            long seq,
            DeploymentStatus status,
            String errorCode,
            String commitSha,
            FrameworkType framework,
            PackageManager packageManager,
            String diagnosisJson,
            boolean logTruncated,
            String logTail
    ) {
    }

    public static String toJson(BuildJobMessage message) {
        return writeJson(message);
    }

    public static BuildJobMessage parseBuildJob(String json) {
        return readJson(json, BuildJobMessage.class);
    }

    public static String toJson(BuildLogEvent event) {
        return writeJson(event);
    }

    public static BuildLogEvent parseBuildLog(String json) {
        return readJson(json, BuildLogEvent.class);
    }

    public static String toJson(BuildResultEvent event) {
        return writeJson(event);
    }

    public static BuildResultEvent parseBuildResult(String json) {
        return readJson(json, BuildResultEvent.class);
    }

    private static String writeJson(Object value) {
        if (value == null) {
            throw new IllegalArgumentException("value must not be null");
        }
        try {
            return MAPPER.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new UncheckedIOException("Failed to serialize " + value.getClass().getSimpleName(), e);
        }
    }

    private static <T> T readJson(String json, Class<T> type) {
        if (json == null || json.isBlank()) {
            throw new IllegalArgumentException("json must not be null or blank");
        }
        try {
            return MAPPER.readValue(json, type);
        } catch (JsonProcessingException e) {
            throw new UncheckedIOException("Failed to deserialize " + type.getSimpleName(), e);
        }
    }
}
