package com.kertex.api.queue;

import com.kertex.common.QueueContract;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.connection.stream.RecordId;
import org.springframework.data.redis.connection.stream.StreamRecords;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.util.Map;

@Component
@ConditionalOnProperty(name = "kertex.queue-mode", havingValue = "redis")
public class RedisBuildQueuePublisher implements BuildQueuePublisher {

    private final StringRedisTemplate redisTemplate;

    public RedisBuildQueuePublisher(StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    @Override
    public void publish(QueueContract.BuildJobMessage job) {
        if (job == null) {
            throw new IllegalArgumentException("BuildJobMessage must not be null");
        }
        String payload = QueueContract.toJson(job);
        RecordId id = redisTemplate.opsForStream().add(
                StreamRecords.string(Map.of(
                        "deploymentId", job.deploymentId(),
                        "payload", payload
                )).withStreamKey(QueueContract.BUILD_STREAM)
        );
        if (id == null) {
            throw new IllegalStateException("Redis XADD returned null record id for deployment " + job.deploymentId());
        }
    }
}
