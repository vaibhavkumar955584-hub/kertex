package com.kertex.worker;

import com.kertex.common.DeploymentStatus;
import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import com.kertex.common.QueueContract;
import org.junit.jupiter.api.Test;

import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class RedisStreamWorkerTest {

    @Test
    void claimsJobStreamsLogsWithEofPublishesResultAndAcks() {
        FakeTransport transport = new FakeTransport();
        QueueContract.BuildJobMessage job = new QueueContract.BuildJobMessage(
                "dep-100", "proj-1", "demo-app", 1L,
                QueueContract.SourceType.GIT, "https://github.com/org/demo.git", "main", null,
                null, ".", "npm run build", "dist", "20", 1
        );
        transport.enqueueNew("1-0", job);

        RedisStreamWorker worker = new RedisStreamWorker(
                transport,
                (req, logSink) -> {
                    logSink.accept("[kertex] building " + req.slug() + "\n");
                    logSink.accept("[kertex] done\n");
                    return new BuildResult(
                            req.deploymentId(), req.slug(), DeploymentStatus.READY,
                            FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist",
                            "abc1234", Path.of("/srv/sites/_releases/dep-100"), Path.of("/srv/sites/demo-app/current"),
                            "[kertex] building demo-app\n[kertex] done\n", false, null, null, List.of(),
                            Instant.now(), Instant.now()
                    );
                },
                "worker-test", 10L, 60_000L, 30L
        );

        assertTrue(worker.processOnce());
        assertFalse(worker.processOnce());

        // Heartbeat renewed
        assertTrue(transport.heartbeats.contains("dep-100"));

        // Live logs + EOF
        assertEquals(3, transport.logs.size());
        assertEquals("[kertex] building demo-app\n", transport.logs.get(0).line());
        assertFalse(transport.logs.get(0).eof());
        assertTrue(transport.logs.get(2).eof());

        // Result published
        assertEquals(1, transport.results.size());
        QueueContract.BuildResultEvent res = transport.results.get(0);
        assertEquals("dep-100", res.deploymentId());
        assertEquals(1L, res.seq());
        assertEquals(DeploymentStatus.READY, res.status());
        assertEquals("abc1234", res.commitSha());

        // Entry ACKed
        assertEquals(List.of("1-0"), transport.acked);
    }

    @Test
    void reclaimsStaleJobAndRetriesOnceThenFailsAfterMaxRetries() {
        FakeTransport transport = new FakeTransport();
        AtomicInteger executions = new AtomicInteger(0);

        // Stale job with attempt=1 -> allowed 1 retry
        QueueContract.BuildJobMessage retryable = new QueueContract.BuildJobMessage(
                "dep-retry", "proj-1", "demo-app", 2L,
                QueueContract.SourceType.GIT, "https://github.com/org/demo.git", "main", null,
                null, ".", "npm run build", "dist", "20", 1
        );
        transport.enqueueStale("2-0", retryable, 2);

        // Stale job with attempt=2 -> exceeds max retries, must NOT execute
        QueueContract.BuildJobMessage exhausted = new QueueContract.BuildJobMessage(
                "dep-crash", "proj-1", "demo-app", 3L,
                QueueContract.SourceType.UPLOAD, null, null, "upload",
                "/srv/uploads/dep-crash.zip", ".", "npm run build", "dist", "20", 2
        );
        transport.enqueueStale("3-0", exhausted, 3);

        RedisStreamWorker worker = new RedisStreamWorker(
                transport,
                (req, logSink) -> {
                    executions.incrementAndGet();
                    return new BuildResult(
                            req.deploymentId(), req.slug(), DeploymentStatus.READY,
                            FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist",
                            "deadbeef", Path.of("/srv/sites/_releases/dep-retry"), Path.of("/srv/sites/demo-app/current"),
                            "ok\n", false, null, null, List.of(),
                            Instant.now(), Instant.now()
                    );
                },
                "worker-test", 10L, 60_000L, 30L
        );

        assertTrue(worker.processOnce()); // retries dep-retry
        assertTrue(worker.processOnce()); // fails dep-crash

        assertEquals(1, executions.get());
        assertEquals(2, transport.results.size());
        assertEquals("dep-retry", transport.results.get(0).deploymentId());
        assertEquals(DeploymentStatus.READY, transport.results.get(0).status());

        QueueContract.BuildResultEvent crashed = transport.results.get(1);
        assertEquals("dep-crash", crashed.deploymentId());
        assertEquals(DeploymentStatus.FAILED, crashed.status());
        assertEquals("WORKER_CRASHED_MAX_RETRIES", crashed.errorCode());
        assertNotNull(crashed.diagnosisJson());

        // Both entries ACKed and dep-crash got EOF log event
        assertEquals(List.of("2-0", "3-0"), transport.acked);
        assertTrue(transport.logs.stream().anyMatch(l -> "dep-crash".equals(l.deploymentId()) && l.eof()));
    }

    private static final class FakeTransport implements RedisStreamTransport {
        final Deque<ClaimedJob> newJobs = new ArrayDeque<>();
        final Deque<ClaimedJob> staleJobs = new ArrayDeque<>();
        final List<String> acked = new ArrayList<>();
        final List<QueueContract.BuildLogEvent> logs = new ArrayList<>();
        final List<QueueContract.BuildResultEvent> results = new ArrayList<>();
        final List<String> heartbeats = new ArrayList<>();

        void enqueueNew(String id, QueueContract.BuildJobMessage job) {
            newJobs.add(new ClaimedJob(id, job, 1));
        }

        void enqueueStale(String id, QueueContract.BuildJobMessage job, int deliveryCount) {
            staleJobs.add(new ClaimedJob(id, job, deliveryCount));
        }

        @Override
        public void ensureGroup() {}

        @Override
        public Optional<ClaimedJob> readNext(String consumerName, long blockMillis) {
            return Optional.ofNullable(newJobs.pollFirst());
        }

        @Override
        public List<ClaimedJob> claimStale(String consumerName, long minIdleMillis, int count) {
            ClaimedJob next = staleJobs.pollFirst();
            return next == null ? List.of() : List.of(next);
        }

        @Override
        public void ack(String streamEntryId) {
            acked.add(streamEntryId);
        }

        @Override
        public void publishLog(QueueContract.BuildLogEvent event) {
            logs.add(event);
        }

        @Override
        public void publishResult(QueueContract.BuildResultEvent event) {
            results.add(event);
        }

        @Override
        public void renewHeartbeat(String deploymentId, long ttlSeconds) {
            heartbeats.add(deploymentId);
        }

        @Override
        public void close() {}
    }
}
