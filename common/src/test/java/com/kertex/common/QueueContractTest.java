package com.kertex.common;

import org.junit.jupiter.api.Test;

import java.io.UncheckedIOException;

import static org.junit.jupiter.api.Assertions.*;

class QueueContractTest {

    @Test
    void constantsAndKeyHelpersMatchContract() {
        assertEquals("kertex:builds", QueueContract.BUILD_STREAM);
        assertEquals("kertex-workers", QueueContract.WORKER_GROUP);
        assertEquals("kertex:results", QueueContract.RESULTS_STREAM);
        assertEquals("kertex-api", QueueContract.API_RESULTS_GROUP);
        assertEquals("kertex:logs:", QueueContract.LOG_STREAM_PREFIX);
        assertEquals("kertex:hb:", QueueContract.HEARTBEAT_PREFIX);

        assertEquals("kertex:logs:dep-123", QueueContract.logStreamFor("dep-123"));
        assertEquals("kertex:hb:dep-123", QueueContract.heartbeatKeyFor("dep-123"));

        assertThrows(IllegalArgumentException.class, () -> QueueContract.logStreamFor(null));
        assertThrows(IllegalArgumentException.class, () -> QueueContract.logStreamFor("  "));
        assertThrows(IllegalArgumentException.class, () -> QueueContract.heartbeatKeyFor(null));
        assertThrows(IllegalArgumentException.class, () -> QueueContract.heartbeatKeyFor(""));
    }

    @Test
    void buildJobMessageRoundTripsJson() {
        QueueContract.BuildJobMessage gitJob = new QueueContract.BuildJobMessage(
                "dep-1",
                "proj-1",
                "my-app",
                42L,
                QueueContract.SourceType.GIT,
                "https://github.com/org/my-app.git",
                "main",
                "abc1234",
                null,
                "web",
                "npm run build",
                "dist",
                "20",
                1
        );

        String json = QueueContract.toJson(gitJob);
        assertEquals(gitJob, QueueContract.parseBuildJob(json));

        QueueContract.BuildJobMessage uploadJob = new QueueContract.BuildJobMessage(
                "dep-2",
                "proj-2",
                "static-site",
                7L,
                QueueContract.SourceType.UPLOAD,
                null,
                null,
                null,
                "/srv/uploads/dep-2.zip",
                ".",
                null,
                ".",
                "20",
                2
        );

        String uploadJson = QueueContract.toJson(uploadJob);
        assertEquals(uploadJob, QueueContract.parseBuildJob(uploadJson));
    }

    @Test
    void buildLogEventRoundTripsJson() {
        QueueContract.BuildLogEvent event = new QueueContract.BuildLogEvent(
                "dep-1",
                "vite v5.4.0 building for production...",
                1735153086000L,
                false
        );

        String json = QueueContract.toJson(event);
        assertEquals(event, QueueContract.parseBuildLog(json));

        QueueContract.BuildLogEvent eofEvent = new QueueContract.BuildLogEvent(
                "dep-1",
                "",
                1735153089000L,
                true
        );
        assertEquals(eofEvent, QueueContract.parseBuildLog(QueueContract.toJson(eofEvent)));
    }

    @Test
    void buildResultEventRoundTripsJson() {
        QueueContract.BuildResultEvent event = new QueueContract.BuildResultEvent(
                "dep-1",
                "proj-1",
                "my-app",
                42L,
                DeploymentStatus.FAILED,
                "BUILD_FAILED",
                "abc1234",
                FrameworkType.VITE,
                PackageManager.NPM,
                "{\"code\":\"BUILD_FAILED\"}",
                true,
                "last lines of log"
        );

        String json = QueueContract.toJson(event);
        assertEquals(event, QueueContract.parseBuildResult(json));
    }

    @Test
    void deserializationIgnoresUnknownFieldsAndRejectsInvalidInput() {
        String withExtra = """
                {
                  "deploymentId": "dep-9",
                  "line": "hello",
                  "ts": 100,
                  "eof": true,
                  "futureField": "ignored"
                }
                """;
        QueueContract.BuildLogEvent parsed = QueueContract.parseBuildLog(withExtra);
        assertEquals("dep-9", parsed.deploymentId());
        assertEquals("hello", parsed.line());
        assertEquals(100L, parsed.ts());
        assertTrue(parsed.eof());

        assertThrows(IllegalArgumentException.class, () -> QueueContract.parseBuildJob(""));
        assertThrows(IllegalArgumentException.class, () -> QueueContract.parseBuildLog(null));
        assertThrows(IllegalArgumentException.class, () -> QueueContract.toJson((QueueContract.BuildJobMessage) null));
        assertThrows(UncheckedIOException.class, () -> QueueContract.parseBuildResult("{not-json"));
    }
}
