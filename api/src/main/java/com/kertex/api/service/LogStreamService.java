package com.kertex.api.service;

import com.kertex.api.domain.BuildLogEntity;
import com.kertex.api.dto.ApiDtos.BuildLogLineResponse;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

@Service
public class LogStreamService {

    private final DeploymentService deploymentService;

    public LogStreamService(DeploymentService deploymentService) {
        this.deploymentService = deploymentService;
    }

    public SseEmitter streamLogs(UUID userId, UUID deploymentId) {
        List<BuildLogEntity> lines = deploymentService.getLogs(userId, deploymentId);
        SseEmitter emitter = new SseEmitter(30_000L);
        try {
            for (BuildLogEntity line : lines) {
                emitter.send(SseEmitter.event()
                        .id(String.valueOf(line.getLineNumber()))
                        .name("log")
                        .data(new BuildLogLineResponse(
                                line.getLineNumber(),
                                line.getStream(),
                                line.getMessage(),
                                line.getCreatedAt()
                        )));
            }
            emitter.send(SseEmitter.event().name("done").data("stream_complete"));
            emitter.complete();
        } catch (IOException e) {
            emitter.completeWithError(e);
        }
        return emitter;
    }
}
