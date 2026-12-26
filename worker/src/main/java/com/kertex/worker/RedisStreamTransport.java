package com.kertex.worker;

import com.kertex.common.QueueContract;

import java.util.List;
import java.util.Optional;

/**
 * Abstraction over Redis Streams operations so {@link RedisStreamWorker} can be
 * unit-tested with an in-memory fake transport.
 */
public interface RedisStreamTransport extends AutoCloseable {

    record ClaimedJob(String streamEntryId, QueueContract.BuildJobMessage job, int deliveryCount) {}

    void ensureGroup();

    Optional<ClaimedJob> readNext(String consumerName, long blockMillis);

    List<ClaimedJob> claimStale(String consumerName, long minIdleMillis, int count);

    void ack(String streamEntryId);

    void publishLog(QueueContract.BuildLogEvent event);

    void publishResult(QueueContract.BuildResultEvent event);

    void renewHeartbeat(String deploymentId, long ttlSeconds);

    @Override
    void close();
}
