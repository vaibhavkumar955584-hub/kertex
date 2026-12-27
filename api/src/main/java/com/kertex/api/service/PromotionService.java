package com.kertex.api.service;

import com.kertex.api.domain.DeploymentEntity;
import com.kertex.api.domain.ProjectCurrentEntity;
import com.kertex.api.domain.ProjectEntity;
import com.kertex.api.dto.ApiDtos.PromoteDeploymentResponse;
import com.kertex.api.dto.ApiDtos.VerifyDeploymentRequest;
import com.kertex.api.exception.ApiException;
import com.kertex.api.repository.ProjectCurrentRepository;
import com.kertex.common.BrowserCheckResult;
import com.kertex.common.PromotionGate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class PromotionService {

    private final DeploymentService deploymentService;
    private final ProjectCurrentRepository projectCurrentRepository;
    private final AccountGuardService accountGuardService;

    private final ConcurrentHashMap<UUID, BrowserCheckResult> checksByDeploymentId = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<UUID, Object> projectLocks = new ConcurrentHashMap<>();

    public PromotionService(
            DeploymentService deploymentService,
            ProjectCurrentRepository projectCurrentRepository,
            AccountGuardService accountGuardService
    ) {
        this.deploymentService = deploymentService;
        this.projectCurrentRepository = projectCurrentRepository;
        this.accountGuardService = accountGuardService;
    }

    @Transactional(readOnly = true)
    public PromotionGate.PromotionDecision recordVerification(UUID userId, UUID deploymentId, VerifyDeploymentRequest req) {
        accountGuardService.requireActiveUser(userId);
        DeploymentService.OwnedDeployment owned = deploymentService.requireOwnedDeployment(userId, deploymentId);

        if (req == null || req.status() == null) {
            throw ApiException.badRequest("INVALID_BROWSER_CHECK", "Browser check status is required");
        }
        if (req.durationMs() != null && req.durationMs() < 0) {
            throw ApiException.badRequest("INVALID_BROWSER_CHECK", "durationMs must be non-negative");
        }

        BrowserCheckResult result = new BrowserCheckResult(
                req.status(),
                req.blockingErrors(),
                req.warnings(),
                req.durationMs() == null ? 0L : req.durationMs(),
                req.checkedAt() == null || req.checkedAt().isBlank() ? Instant.now().toString() : req.checkedAt(),
                req.summary()
        );
        checksByDeploymentId.put(deploymentId, result);

        return evaluateGate(owned.project().getId(), owned.deployment(), result);
    }

    @Transactional
    public PromoteDeploymentResponse promote(UUID userId, UUID deploymentId) {
        accountGuardService.requireActiveUser(userId);
        DeploymentService.OwnedDeployment owned = deploymentService.requireOwnedDeployment(userId, deploymentId);
        ProjectEntity project = owned.project();
        DeploymentEntity target = owned.deployment();

        Object lock = projectLocks.computeIfAbsent(project.getId(), k -> new Object());
        synchronized (lock) {
            BrowserCheckResult check = checksByDeploymentId.get(deploymentId);
            PromotionGate.PromotionDecision decision = evaluateGate(project.getId(), target, check);
            if (!decision.allowed()) {
                throw ApiException.conflict(decision.code(), decision.reason());
            }

            ProjectCurrentEntity current = projectCurrentRepository.findById(project.getId())
                    .orElseGet(() -> new ProjectCurrentEntity(project.getId(), target.getId(), target.getSeq(), false));
            current.setDeploymentId(target.getId());
            current.setSeq(target.getSeq());
            current.setPinned(false);
            current.setUpdatedAt(Instant.now());
            projectCurrentRepository.saveAndFlush(current);

            return new PromoteDeploymentResponse(decision, deploymentService.getDeployment(userId, deploymentId));
        }
    }

    public Optional<BrowserCheckResult> getBrowserCheck(UUID deploymentId) {
        return Optional.ofNullable(checksByDeploymentId.get(deploymentId));
    }

    private PromotionGate.PromotionDecision evaluateGate(
            UUID projectId,
            DeploymentEntity target,
            BrowserCheckResult check
    ) {
        Optional<ProjectCurrentEntity> currentOpt = projectCurrentRepository.findById(projectId);
        boolean isPinned = currentOpt.map(ProjectCurrentEntity::isPinned).orElse(false);
        long liveSeq = currentOpt.map(ProjectCurrentEntity::getSeq).orElse(0L);
        return PromotionGate.canPromote(target.getStatus(), check, isPinned, target.getSeq(), liveSeq);
    }
}
