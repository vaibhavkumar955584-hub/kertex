package com.kertex.api;

import com.kertex.api.domain.DeploymentEntity;
import com.kertex.api.domain.ProjectCurrentEntity;
import com.kertex.api.domain.UserEntity;
import com.kertex.api.dto.ApiDtos.CreateProjectRequest;
import com.kertex.api.dto.ApiDtos.DeploymentResponse;
import com.kertex.api.dto.ApiDtos.ProjectResponse;
import com.kertex.api.dto.ApiDtos.WebhookResultResponse;
import com.kertex.api.queue.BuildResultListener;
import com.kertex.api.repository.DeploymentRepository;
import com.kertex.api.repository.ProjectCurrentRepository;
import com.kertex.api.repository.UserRepository;
import com.kertex.api.security.WebhookSignatureVerifier;
import com.kertex.api.service.DeploymentService;
import com.kertex.api.service.ProjectService;
import com.kertex.api.service.WebhookService;
import com.kertex.common.DeploymentStatus;
import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import com.kertex.common.QueueContract;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class Phase3GitHubFlowTest {

    private static final String WEBHOOK_SECRET = "test-webhook-secret";

    @Autowired private UserRepository userRepository;
    @Autowired private ProjectService projectService;
    @Autowired private DeploymentService deploymentService;
    @Autowired private DeploymentRepository deploymentRepository;
    @Autowired private ProjectCurrentRepository projectCurrentRepository;
    @Autowired private WebhookService webhookService;
    @Autowired private BuildResultListener resultListener;

    private UUID userId;
    private ProjectResponse project;

    @BeforeEach
    void setUp() {
        UserEntity user = userRepository.findByLogin("test-user")
                .orElseGet(() -> userRepository.save(new UserEntity(
                        UUID.randomUUID(), 90001L, "test-user", "Test User", "test@kertex.local", null
                )));
        userId = user.getId();
        project = projectService.createProject(userId,
                new CreateProjectRequest("Flow App", "flow-app", "acme/flow-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));
    }

    @Test
    void signedPushCreatesExactlyOneDeploymentAndDuplicateDeliveryIsIgnored() {
        byte[] body = pushPayload("refs/heads/main", "sha-100", false, "feat: initial release");
        String sig = WebhookSignatureVerifier.signForSecret(body, WEBHOOK_SECRET);

        WebhookResultResponse first = webhookService.handleGithubWebhook("gh-flow-1", "push", sig, body);
        assertEquals("DEPLOY_QUEUED", first.outcome());
        assertEquals(1, first.deploymentsTriggered());

        WebhookResultResponse redelivery = webhookService.handleGithubWebhook("gh-flow-1", "push", sig, body);
        assertEquals("DUPLICATE_IGNORED", redelivery.outcome());
        assertEquals(0, redelivery.deploymentsTriggered());

        assertEquals(1, deploymentRepository.findByProjectIdOrderBySeqDesc(project.id()).size());
    }

    @Test
    void tagDeletedBranchAndSkipCiCreateZeroDeployments() {
        byte[] tag = pushPayload("refs/tags/v2.0.0", "sha-tag", false, "release v2");
        assertEquals("IGNORED_TAG", webhookService.handleGithubWebhook(
                "gh-tag", "push", WebhookSignatureVerifier.signForSecret(tag, WEBHOOK_SECRET), tag).outcome());

        byte[] deleted = pushPayload("refs/heads/feature-old", "0000000", true, "delete branch");
        assertEquals("IGNORED_DELETED_BRANCH", webhookService.handleGithubWebhook(
                "gh-del", "push", WebhookSignatureVerifier.signForSecret(deleted, WEBHOOK_SECRET), deleted).outcome());

        byte[] skipCi = pushPayload("refs/heads/main", "sha-skip", false, "docs: typo [skip ci]");
        assertEquals("IGNORED_SKIP_CI", webhookService.handleGithubWebhook(
                "gh-skip", "push", WebhookSignatureVerifier.signForSecret(skipCi, WEBHOOK_SECRET), skipCi).outcome());

        assertTrue(deploymentRepository.findByProjectIdOrderBySeqDesc(project.id()).isEmpty());
    }

    @Test
    void failedBuildLeavesPreviousReadyReleaseLive() {
        DeploymentResponse d1 = deploymentService.triggerDeployment(userId, project.id(), null);
        resultListener.applyResult(new QueueContract.BuildResultEvent(
                d1.id().toString(), project.id().toString(), project.slug(), d1.seq(),
                DeploymentStatus.READY, null, "sha-ready", FrameworkType.VITE, PackageManager.NPM,
                null, false, "build succeeded"
        ));

        DeploymentResponse d2 = deploymentService.triggerDeployment(userId, project.id(), null);
        String diagnosis = "{\"code\":\"OUTPUT_DIR_MISSING\",\"summary\":\"dist/ not found\"}";
        resultListener.applyResult(new QueueContract.BuildResultEvent(
                d2.id().toString(), project.id().toString(), project.slug(), d2.seq(),
                DeploymentStatus.FAILED, "OUTPUT_DIR_MISSING", "sha-fail", FrameworkType.VITE, PackageManager.NPM,
                diagnosis, false, "output dir missing"
        ));

        ProjectCurrentEntity current = projectCurrentRepository.findById(project.id()).orElseThrow();
        assertEquals(d1.id(), current.getDeploymentId());
        assertFalse(current.isPinned());

        DeploymentEntity failedEntity = deploymentRepository.findById(d2.id()).orElseThrow();
        assertEquals(DeploymentStatus.FAILED, failedEntity.getStatus());
        assertEquals(diagnosis, failedEntity.getDiagnosisJson());
    }

    @Test
    void rollbackPinsCurrentSoNewerReadyBuildDoesNotOverwrite() {
        DeploymentResponse d1 = deploymentService.triggerDeployment(userId, project.id(), null);
        resultListener.applyResult(new QueueContract.BuildResultEvent(
                d1.id().toString(), project.id().toString(), project.slug(), d1.seq(),
                DeploymentStatus.READY, null, "sha-1", FrameworkType.VITE, PackageManager.NPM,
                null, false, null
        ));

        DeploymentResponse d2 = deploymentService.triggerDeployment(userId, project.id(), null);
        resultListener.applyResult(new QueueContract.BuildResultEvent(
                d2.id().toString(), project.id().toString(), project.slug(), d2.seq(),
                DeploymentStatus.READY, null, "sha-2", FrameworkType.VITE, PackageManager.NPM,
                null, false, null
        ));
        assertEquals(d2.id(), projectCurrentRepository.findById(project.id()).orElseThrow().getDeploymentId());

        DeploymentResponse rolledBack = deploymentService.rollbackToDeployment(userId, d1.id());
        assertTrue(rolledBack.isCurrent());
        assertTrue(rolledBack.isPinned());

        DeploymentResponse d3 = deploymentService.triggerDeployment(userId, project.id(), null);
        resultListener.applyResult(new QueueContract.BuildResultEvent(
                d3.id().toString(), project.id().toString(), project.slug(), d3.seq(),
                DeploymentStatus.READY, null, "sha-3", FrameworkType.VITE, PackageManager.NPM,
                null, false, null
        ));

        ProjectCurrentEntity current = projectCurrentRepository.findById(project.id()).orElseThrow();
        assertEquals(d1.id(), current.getDeploymentId());
        assertTrue(current.isPinned());

        List<DeploymentEntity> all = deploymentRepository.findByProjectIdOrderBySeqDesc(project.id());
        assertEquals(3, all.size());
    }

    private static byte[] pushPayload(String ref, String after, boolean deleted, String message) {
        return """
                {"ref":"%s","after":"%s","deleted":%s,
                 "repository":{"full_name":"acme/flow-app"},
                 "head_commit":{"id":"%s","message":"%s"}}
                """.formatted(ref, after, deleted, after, message).getBytes(StandardCharsets.UTF_8);
    }
}
