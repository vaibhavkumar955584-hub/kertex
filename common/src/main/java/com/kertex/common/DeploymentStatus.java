package com.kertex.common;

public enum DeploymentStatus {
    QUEUED,
    BUILDING,
    PUBLISHING,
    READY,
    FAILED,
    CANCELLED,
    TIMED_OUT
}
