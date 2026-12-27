package com.kertex.api.controller;

import com.kertex.api.dto.ApiDtos.ApplyFixAndRetryRequest;
import com.kertex.api.dto.ApiDtos.DeploymentResponse;
import com.kertex.api.dto.ApiDtos.PromoteDeploymentResponse;
import com.kertex.api.dto.ApiDtos.VerifyDeploymentRequest;
import com.kertex.api.security.CurrentUser;
import com.kertex.api.service.DeploymentService;
import com.kertex.api.service.LogStreamService;
import com.kertex.api.service.PromotionService;
import com.kertex.common.DeploymentComparison;
import com.kertex.common.PromotionGate;
import com.kertex.common.ReadinessScore;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.UUID;

@RestController
@RequestMapping("/api/deployments")
public class DeploymentController {

    private final DeploymentService deploymentService;
    private final LogStreamService logStreamService;
    private final PromotionService promotionService;

    public DeploymentController(
            DeploymentService deploymentService,
            LogStreamService logStreamService,
            PromotionService promotionService
    ) {
        this.deploymentService = deploymentService;
        this.logStreamService = logStreamService;
        this.promotionService = promotionService;
    }

    @GetMapping("/{id}")
    public DeploymentResponse get(@PathVariable UUID id) {
        return deploymentService.getDeployment(CurrentUser.requireId(), id);
    }

    @GetMapping(value = "/{id}/logs/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamLogs(@PathVariable UUID id) {
        return logStreamService.streamLogs(CurrentUser.requireId(), id);
    }

    @GetMapping("/{id}/error-report")
    public ResponseEntity<String> errorReport(
            @PathVariable UUID id,
            @RequestParam(value = "format", defaultValue = "md") String format
    ) {
        String report = deploymentService.exportErrorReport(CurrentUser.requireId(), id, format);
        MediaType contentType = "json".equalsIgnoreCase(format.trim())
                ? MediaType.APPLICATION_JSON
                : MediaType.TEXT_MARKDOWN;
        return ResponseEntity.ok().contentType(contentType).body(report);
    }

    @PostMapping("/{id}/cancel")
    public DeploymentResponse cancel(@PathVariable UUID id) {
        return deploymentService.cancelDeployment(CurrentUser.requireId(), id);
    }

    @PostMapping("/{id}/rollback")
    public DeploymentResponse rollback(@PathVariable UUID id) {
        return deploymentService.rollbackToDeployment(CurrentUser.requireId(), id);
    }

    @PostMapping("/{id}/apply-fix-and-retry")
    public ResponseEntity<DeploymentResponse> applyFixAndRetry(
            @PathVariable UUID id,
            @Valid @RequestBody ApplyFixAndRetryRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(deploymentService.applyFixAndRetry(CurrentUser.requireId(), id, req));
    }

    @GetMapping("/{id}/readiness")
    public ReadinessScore readiness(@PathVariable UUID id) {
        return deploymentService.getReadiness(CurrentUser.requireId(), id);
    }

    @GetMapping("/{id}/compare")
    public DeploymentComparison compare(@PathVariable UUID id) {
        return deploymentService.compareDeployment(CurrentUser.requireId(), id);
    }

    @PostMapping("/{id}/verify")
    public PromotionGate.PromotionDecision verify(
            @PathVariable UUID id,
            @RequestBody(required = false) VerifyDeploymentRequest req
    ) {
        return promotionService.recordVerification(CurrentUser.requireId(), id, req);
    }

    @PostMapping("/{id}/promote")
    public PromoteDeploymentResponse promote(@PathVariable UUID id) {
        return promotionService.promote(CurrentUser.requireId(), id);
    }
}
