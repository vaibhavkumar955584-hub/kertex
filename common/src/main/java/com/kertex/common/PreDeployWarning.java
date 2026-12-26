package com.kertex.common;

public record PreDeployWarning(
        String code,
        Severity severity,
        String title,
        String detail,
        String filePath
) {
    public enum Severity {
        INFO,
        WARNING,
        CRITICAL
    }
}
