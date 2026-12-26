package com.kertex.api.queue;

import com.kertex.common.QueueContract;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

@Component
@ConditionalOnProperty(name = "kertex.queue-mode", havingValue = "memory", matchIfMissing = true)
public class InMemoryBuildQueuePublisher implements BuildQueuePublisher {

    private final CopyOnWriteArrayList<QueueContract.BuildJobMessage> published = new CopyOnWriteArrayList<>();

    @Override
    public void publish(QueueContract.BuildJobMessage job) {
        if (job == null) {
            throw new IllegalArgumentException("BuildJobMessage must not be null");
        }
        published.add(job);
    }

    public List<QueueContract.BuildJobMessage> getPublished() {
        return List.copyOf(published);
    }

    public void clear() {
        published.clear();
    }
}
