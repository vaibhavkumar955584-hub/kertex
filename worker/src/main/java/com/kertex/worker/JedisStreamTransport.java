package com.kertex.worker;

import com.kertex.common.QueueContract;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import redis.clients.jedis.JedisPooled;
import redis.clients.jedis.StreamEntryID;
import redis.clients.jedis.exceptions.JedisDataException;
import redis.clients.jedis.params.XAutoClaimParams;
import redis.clients.jedis.params.XReadGroupParams;
import redis.clients.jedis.resps.StreamEntry;

import java.net.URI;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Production {@link RedisStreamTransport} backed by Jedis and {@link QueueContract}.
 */
public final class JedisStreamTransport implements RedisStreamTransport {

    private static final Logger log = LoggerFactory.getLogger(JedisStreamTransport.class);
    private static final String PAYLOAD_FIELD = "payload";

    private final JedisPooled jedis;

    public JedisStreamTransport(String redisUrl) {
        this.jedis = new JedisPooled(URI.create(redisUrl));
    }

    @Override
    public void ensureGroup() {
        try {
            jedis.xgroupCreate(QueueContract.BUILD_STREAM, QueueContract.WORKER_GROUP, new StreamEntryID("0-0"), true);
        } catch (JedisDataException e) {
            if (e.getMessage() == null || !e.getMessage().contains("BUSYGROUP")) {
                throw e;
            }
        }
    }

    @Override
    public Optional<ClaimedJob> readNext(String consumerName, long blockMillis) {
        XReadGroupParams params = XReadGroupParams.xReadGroupParams()
                .count(1)
                .block((int) Math.max(0, blockMillis));

        List<Map.Entry<String, List<StreamEntry>>> response = jedis.xreadGroup(
                QueueContract.WORKER_GROUP,
                consumerName,
                params,
                Map.of(QueueContract.BUILD_STREAM, StreamEntryID.UNRECEIVED_ENTRY)
        );
        if (response == null || response.isEmpty()) {
            return Optional.empty();
        }
        for (Map.Entry<String, List<StreamEntry>> stream : response) {
            List<StreamEntry> entries = stream.getValue();
            if (entries != null && !entries.isEmpty()) {
                return parseEntry(entries.get(0), 1);
            }
        }
        return Optional.empty();
    }

    @Override
    public List<ClaimedJob> claimStale(String consumerName, long minIdleMillis, int count) {
        XAutoClaimParams params = XAutoClaimParams.xAutoClaimParams().count(Math.max(1, count));
        Map.Entry<StreamEntryID, List<StreamEntry>> claimed = jedis.xautoclaim(
                QueueContract.BUILD_STREAM,
                QueueContract.WORKER_GROUP,
                consumerName,
                minIdleMillis,
                new StreamEntryID("0-0"),
                params
        );
        if (claimed == null || claimed.getValue() == null || claimed.getValue().isEmpty()) {
            return List.of();
        }
        List<ClaimedJob> result = new ArrayList<>();
        for (StreamEntry entry : claimed.getValue()) {
            parseEntry(entry, 2).ifPresent(result::add);
        }
        return result;
    }

    @Override
    public void ack(String streamEntryId) {
        jedis.xack(QueueContract.BUILD_STREAM, QueueContract.WORKER_GROUP, new StreamEntryID(streamEntryId));
    }

    @Override
    public void publishLog(QueueContract.BuildLogEvent event) {
        String stream = QueueContract.logStreamFor(event.deploymentId());
        jedis.xadd(stream, StreamEntryID.NEW_ENTRY, Map.of(PAYLOAD_FIELD, QueueContract.toJson(event)));
    }

    @Override
    public void publishResult(QueueContract.BuildResultEvent event) {
        jedis.xadd(QueueContract.RESULTS_STREAM, StreamEntryID.NEW_ENTRY,
                Map.of(PAYLOAD_FIELD, QueueContract.toJson(event)));
    }

    @Override
    public void renewHeartbeat(String deploymentId, long ttlSeconds) {
        String key = QueueContract.heartbeatKeyFor(deploymentId);
        jedis.setex(key, Math.max(1, ttlSeconds), String.valueOf(Instant.now().toEpochMilli()));
    }

    @Override
    public void close() {
        jedis.close();
    }

    private Optional<ClaimedJob> parseEntry(StreamEntry entry, int defaultDeliveryCount) {
        Map<String, String> fields = entry.getFields();
        String payload = fields != null ? fields.get(PAYLOAD_FIELD) : null;
        if (payload == null || payload.isBlank()) {
            log.warn("Skipping build stream entry {} with missing payload; acking.", entry.getID());
            ack(entry.getID().toString());
            return Optional.empty();
        }
        try {
            QueueContract.BuildJobMessage job = QueueContract.parseBuildJob(payload);
            return Optional.of(new ClaimedJob(entry.getID().toString(), job, defaultDeliveryCount));
        } catch (Exception e) {
            log.warn("Skipping malformed build stream entry {}: {}", entry.getID(), e.getMessage());
            ack(entry.getID().toString());
            return Optional.empty();
        }
    }
}
