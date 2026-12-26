package com.kertex.api.queue;

import com.kertex.common.QueueContract;

public interface BuildQueuePublisher {
    void publish(QueueContract.BuildJobMessage job);
}
