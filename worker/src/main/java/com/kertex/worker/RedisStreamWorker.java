package com.kertex.worker;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kertex.common.DeploymentStatus;
import com.kertex.common.ErrorDiagnosis;
import com.kertex.common.QueueContract;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

/**
 * Daemon worker loop consuming build jobs from Redis Streams using {@link QueueContract}.
 * Claims jobs via {@code XREADGROUP}, reclaims stale jobs via {@code XAUTOCLAIM} (max 1 retry),
 * renews heartbeats, streams masked log lines, publishes final results, and {@code XACK}s.
 */
public final class RedisStreamWorker {

    private static final Logger log = LoggerFactory.getLogger(RedisStreamWorker.class);
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final int MAX_LOG_TAIL_CHARS = 16_000;
    private static final int MAX_ATTEMPTS = 2;

    @FunctionalInterface
    public interface JobExecutor {
        BuildResult execute(BuildRequest request, Consumer<String> logSink);
    }

    private final RedisStreamTransport transport;
    private final JobExecutor executor;
    private final String consumerName;
    private final long blockMillis;
    private final long staleIdleMillis;
    private final long heartbeatTtlSeconds;
    private final AtomicBoolean running = new AtomicBoolean(false);

    public RedisStreamWorker(
            RedisStreamTransport transport,
            DockerBuildRunner runner,
            String consumerName
    ) {
        this(transport, runner::run, consumerName, 2000L, 60_000L, 30L);
    }

    public RedisStreamWorker(
            RedisStreamTransport transport,
            JobExecutor executor,
            String consumerName,
            long blockMillis,
            long staleIdleMillis,
            long heartbeatTtlSeconds
    ) {
        this.transport = transport;
        this.executor = executor;
        this.consumerName = consumerName;
        this.blockMillis = blockMillis;
        this.staleIdleMillis = staleIdleMillis;
        this.heartbeatTtlSeconds = heartbeatTtlSeconds;
    }

    public void runForever() {
        transport.ensureGroup();
        running.set(true);
        log.info("Kertex Redis worker daemon started (consumer={})", consumerName);
        while (running.get() && !Thread.currentThread().isInterrupted()) {
            try {
                processOnce();
            } catch (Exception e) {
                log.error("Error in worker loop: {}", e.getMessage(), e);
                try {
                    Thread.sleep(1000);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        }
        log.info("Kertex Redis worker daemon stopped (consumer={})", consumerName);
    }

    public void stop() {
        running.set(false);
    }

    /**
     * Attempts to reclaim one stale job first via {@code XAUTOCLAIM}; otherwise reads
     * the next new job via {@code XREADGROUP}.
     *
     * @return {@code true} if a job was processed, {@code false} if idle.
     */
    public boolean processOnce() {
        List<RedisStreamTransport.ClaimedJob> stale = transport.claimStale(consumerName, staleIdleMillis, 1);
        if (stale != null && !stale.isEmpty()) {
            handleClaimedJob(stale.get(0), true);
            return true;
        }

        Optional<RedisStreamTransport.ClaimedJob> next = transport.readNext(consumerName, blockMillis);
        if (next.isPresent()) {
            handleClaimedJob(next.get(), false);
            return true;
        }
        return false;
    }

    private void handleClaimedJob(RedisStreamTransport.ClaimedJob claimed, boolean reclaimed) {
        QueueContract.BuildJobMessage job = claimed.job();
        int currentAttempt = reclaimed ? job.attempt() + 1 : Math.max(1, job.attempt());

        if (reclaimed && job.attempt() >= MAX_ATTEMPTS) {
            log.warn("Job {} exceeded max retries (attempt={}); failing with WORKER_CRASHED_MAX_RETRIES",
                    job.deploymentId(), job.attempt());
            failMaxRetries(claimed);
            return;
        }

        // Enforce QUEUED -> BUILDING transition
        JobClaimGuard.assertTransition(DeploymentStatus.QUEUED, DeploymentStatus.BUILDING);
        transport.renewHeartbeat(job.deploymentId(), heartbeatTtlSeconds);

        ScheduledExecutorService heartbeatScheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "kertex-hb-" + job.deploymentId());
            t.setDaemon(true);
            return t;
        });
        long periodSeconds = Math.max(1, heartbeatTtlSeconds / 3);
        heartbeatScheduler.scheduleAtFixedRate(
                () -> {
                    try {
                        transport.renewHeartbeat(job.deploymentId(), heartbeatTtlSeconds);
                    } catch (Exception e) {
                        log.warn("Heartbeat renewal failed for {}: {}", job.deploymentId(), e.getMessage());
                    }
                },
                periodSeconds, periodSeconds, TimeUnit.SECONDS
        );

        try {
            BuildRequest req = new BuildRequest(
                    job.deploymentId(),
                    job.slug(),
                    job.repoUrl(),
                    job.ref(),
                    job.rootDir(),
                    job.buildCmd(),
                    job.outputDir(),
                    job.nodeVersion(),
                    Map.of(),
                    job.sourceType(),
                    job.uploadPath()
            );

            Consumer<String> logSink = line -> transport.publishLog(new QueueContract.BuildLogEvent(
                    job.deploymentId(),
                    line,
                    System.currentTimeMillis(),
                    false
            ));

            BuildResult result = executor.execute(req, logSink);

            // Validate BUILDING -> PUBLISHING -> READY or BUILDING -> terminal status
            if (result.status() == DeploymentStatus.READY) {
                JobClaimGuard.assertTransition(DeploymentStatus.BUILDING, DeploymentStatus.PUBLISHING);
                JobClaimGuard.assertTransition(DeploymentStatus.PUBLISHING, DeploymentStatus.READY);
            } else {
                JobClaimGuard.assertTransition(DeploymentStatus.BUILDING, result.status());
            }

            transport.publishLog(new QueueContract.BuildLogEvent(
                    job.deploymentId(),
                    "",
                    System.currentTimeMillis(),
                    true
            ));

            QueueContract.BuildResultEvent event = new QueueContract.BuildResultEvent(
                    job.deploymentId(),
                    job.projectId(),
                    job.slug(),
                    job.seq(),
                    result.status(),
                    result.errorCode(),
                    result.commitSha(),
                    result.framework(),
                    result.packageManager(),
                    serializeDiagnosis(result.diagnosis()),
                    result.logTruncated(),
                    tail(result.log(), MAX_LOG_TAIL_CHARS)
            );
            transport.publishResult(event);
            transport.ack(claimed.streamEntryId());
            log.info("Finished job {} (attempt={}, status={})", job.deploymentId(), currentAttempt, result.status());
        } finally {
            heartbeatScheduler.shutdownNow();
        }
    }

    private void failMaxRetries(RedisStreamTransport.ClaimedJob claimed) {
        QueueContract.BuildJobMessage job = claimed.job();
        String msg = "[kertex] Build failed: worker crashed after maximum retries (" + MAX_ATTEMPTS + ").\n";
        ErrorDiagnosis diagnosis = new ErrorDiagnosis(
                "WORKER_CRASHED_MAX_RETRIES",
                "Worker crashed before build finished",
                "The build job was interrupted unexpectedly and exceeded the maximum retry count.",
                "Trigger a new deployment. If this keeps happening, check your project memory usage and build logs.",
                null,
                null,
                null
        );

        transport.publishLog(new QueueContract.BuildLogEvent(job.deploymentId(), msg, System.currentTimeMillis(), false));
        transport.publishLog(new QueueContract.BuildLogEvent(job.deploymentId(), "", System.currentTimeMillis(), true));

        QueueContract.BuildResultEvent event = new QueueContract.BuildResultEvent(
                job.deploymentId(),
                job.projectId(),
                job.slug(),
                job.seq(),
                DeploymentStatus.FAILED,
                "WORKER_CRASHED_MAX_RETRIES",
                job.commitSha(),
                null,
                null,
                serializeDiagnosis(diagnosis),
                false,
                msg
        );
        transport.publishResult(event);
        transport.ack(claimed.streamEntryId());
    }

    private static String serializeDiagnosis(ErrorDiagnosis diagnosis) {
        if (diagnosis == null) {
            return null;
        }
        try {
            return MAPPER.writeValueAsString(diagnosis);
        } catch (Exception e) {
            return null;
        }
    }

    private static String tail(String text, int maxChars) {
        if (text == null || text.isEmpty()) {
            return "";
        }
        if (text.length() <= maxChars) {
            return text;
        }
        return text.substring(text.length() - maxChars);
    }
}
