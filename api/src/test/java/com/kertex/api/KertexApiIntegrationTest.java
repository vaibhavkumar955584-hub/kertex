package com.kertex.api;

import com.kertex.api.domain.BuildLogEntity;
import com.kertex.api.domain.DeploymentEntity;
import com.kertex.api.domain.ProjectCurrentEntity;
import com.kertex.api.domain.UserEntity;
import com.kertex.api.dto.ApiDtos.CliUploadResponse;
import com.kertex.api.dto.ApiDtos.CreateProjectRequest;
import com.kertex.api.dto.ApiDtos.DeploymentResponse;
import com.kertex.api.dto.ApiDtos.EnvVarEntry;
import com.kertex.api.dto.ApiDtos.ProjectResponse;
import com.kertex.api.dto.ApiDtos.WebhookResultResponse;
import com.kertex.api.exception.ApiException;
import com.kertex.api.repository.BuildLogRepository;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class KertexApiIntegrationTest {

    @Autowired private UserRepository userRepository;
    @Autowired private ProjectService projectService;
    @Autowired private DeploymentService deploymentService;
    @Autowired private DeploymentRepository deploymentRepository;
    @Autowired private ProjectCurrentRepository projectCurrentRepository;
    @Autowired private BuildLogRepository buildLogRepository;
    @Autowired private WebhookService webhookService;

    private UUID userId;

    @BeforeEach
    void setUp() {
        UserEntity user = userRepository.findByLogin("test-user")
                .orElseGet(() -> userRepository.save(new UserEntity(
                        UUID.randomUUID(), 90001L, "test-user", "Test User", "test@kertex.local", null
                )));
        userId = user.getId();
    }

    @Test
    void slugValidationRejectsInvalidAndReservedSlugs() {
        assertThrows(IllegalArgumentException.class, () -> projectService.createProject(userId,
                new CreateProjectRequest("Bad", "UPPER_CASE", "org/repo", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", null, "dist", "20", true, Map.of())));
        assertThrows(IllegalArgumentException.class, () -> projectService.createProject(userId,
                new CreateProjectRequest("Reserved", "api", "org/repo", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", null, "dist", "20", true, Map.of())));
    }

    @Test
    void envVarsAreWriteOnlyAndMaskedOnRead() {
        ProjectResponse project = projectService.createProject(userId,
                new CreateProjectRequest("My App", "my-env-app", "org/env-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true,
                        Map.of("VITE_API_SECRET", "sk-super-secret-999")));

        List<EnvVarEntry> entries = projectService.getMaskedEnvVars(userId, project.id());
        assertEquals(1, entries.size());
        assertEquals("VITE_API_SECRET", entries.get(0).key());
        assertTrue(entries.get(0).isSet());
        assertEquals(ProjectService.MASKED_VALUE, entries.get(0).maskedValue());
        assertNotEquals("sk-super-secret-999", entries.get(0).maskedValue());
    }

    @Test
    void rollbackPinsProjectCurrent() {
        ProjectResponse project = projectService.createProject(userId,
                new CreateProjectRequest("Pin App", "pin-app", "org/pin-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));

        DeploymentResponse d1 = deploymentService.triggerDeployment(userId, project.id(), null);
        DeploymentEntity entity = deploymentRepository.findById(d1.id()).orElseThrow();
        entity.setStatus(DeploymentStatus.READY);
        entity.setFinishedAt(Instant.now());
        deploymentRepository.save(entity);

        DeploymentResponse rolled = deploymentService.rollbackToDeployment(userId, d1.id());
        assertTrue(rolled.isCurrent());
        assertTrue(rolled.isPinned());

        ProjectCurrentEntity current = projectCurrentRepository.findById(project.id()).orElseThrow();
        assertTrue(current.isPinned());
        assertEquals(d1.id(), current.getDeploymentId());
    }

    @Test
    void webhookEnforcesIdempotencyAndFiltersEvents() {
        projectService.createProject(userId,
                new CreateProjectRequest("Hook App", "hook-app", "acme/hook-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));

        byte[] pushBody = """
                {"ref":"refs/heads/main","after":"abc123","deleted":false,
                 "repository":{"full_name":"acme/hook-app"},
                 "head_commit":{"id":"abc123","message":"feat: deploy"}}
                """.getBytes(StandardCharsets.UTF_8);
        String sig = WebhookSignatureVerifier.signForSecret(pushBody, "test-webhook-secret");

        WebhookResultResponse first = webhookService.handleGithubWebhook("deliv-1", "push", sig, pushBody);
        assertEquals("DEPLOY_QUEUED", first.outcome());
        assertEquals(1, first.deploymentsTriggered());

        WebhookResultResponse dup = webhookService.handleGithubWebhook("deliv-1", "push", sig, pushBody);
        assertEquals("DUPLICATE_IGNORED", dup.outcome());
        assertEquals(0, dup.deploymentsTriggered());

        byte[] skipCiBody = """
                {"ref":"refs/heads/main","after":"def456","deleted":false,
                 "repository":{"full_name":"acme/hook-app"},
                 "head_commit":{"id":"def456","message":"docs: readme [skip ci]"}}
                """.getBytes(StandardCharsets.UTF_8);
        String skipSig = WebhookSignatureVerifier.signForSecret(skipCiBody, "test-webhook-secret");
        assertEquals("IGNORED_SKIP_CI", webhookService.handleGithubWebhook("deliv-2", "push", skipSig, skipCiBody).outcome());

        byte[] tagBody = """
                {"ref":"refs/tags/v1.0.0","after":"ghi789","deleted":false,
                 "repository":{"full_name":"acme/hook-app"},
                 "head_commit":{"id":"ghi789","message":"release"}}
                """.getBytes(StandardCharsets.UTF_8);
        String tagSig = WebhookSignatureVerifier.signForSecret(tagBody, "test-webhook-secret");
        assertEquals("IGNORED_TAG", webhookService.handleGithubWebhook("deliv-3", "push", tagSig, tagBody).outcome());

        assertThrows(ApiException.class, () -> webhookService.handleGithubWebhook("deliv-4", "push", "sha256=" + "0".repeat(64), pushBody));
    }

    @Test
    void errorReportRedactsProjectSecrets() {
        String secret = "super-sensitive-api-key-778899";
        ProjectResponse project = projectService.createProject(userId,
                new CreateProjectRequest("Err App", "err-app", "org/err-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true,
                        Map.of("API_TOKEN", secret)));

        DeploymentResponse d = deploymentService.triggerDeployment(userId, project.id(), null);
        DeploymentEntity entity = deploymentRepository.findById(d.id()).orElseThrow();
        entity.setStatus(DeploymentStatus.FAILED);
        entity.setErrorCode("BUILD_FAILED");
        deploymentRepository.save(entity);

        buildLogRepository.save(new BuildLogEntity(d.id(), 1, "stderr",
                "Build failed with API_TOKEN=" + secret));

        String md = deploymentService.exportErrorReport(userId, d.id(), "md");
        String json = deploymentService.exportErrorReport(userId, d.id(), "json");

        assertFalse(md.contains(secret), "Markdown report must redact secret value");
        assertFalse(json.contains(secret), "JSON report must redact secret value");
    }

    @Test
    void cliUploadQueuesDeploymentWithCliTriggerAndRejectsZipSlip() throws IOException {
        ProjectResponse project = projectService.createProject(userId,
                new CreateProjectRequest("CLI App", "cli-app", "org/cli-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));

        MockMultipartFile unsafeZip = new MockMultipartFile(
                "file", "bad.zip", "application/zip", createZipBytes("../escape.txt", "nope"));
        ApiException ex = assertThrows(ApiException.class,
                () -> deploymentService.uploadCliDeployment(userId, project.id(), unsafeZip, "main", null, "bad"));
        assertEquals("ZIP_SLIP_DETECTED", ex.getCode());
        assertEquals(0, deploymentRepository.findByProjectIdOrderBySeqDesc(project.id()).size());

        MockMultipartFile cleanZip = new MockMultipartFile(
                "file", "app.zip", "application/zip", createZipBytes("index.html", "<h1>ok</h1>"));
        CliUploadResponse uploaded = deploymentService.uploadCliDeployment(
                userId, project.id(), cleanZip, "main", "sha123", "cli deploy");
        assertEquals(DeploymentStatus.QUEUED, uploaded.status());

        DeploymentEntity saved = deploymentRepository.findById(uploaded.deploymentId()).orElseThrow();
        assertEquals("cli", saved.getTriggerSource());
    }

    @Test
    void suspendedUserIsRejectedWith403() {
        UserEntity user = userRepository.findById(userId).orElseThrow();
        user.setStatus("SUSPENDED");
        userRepository.save(user);

        ApiException ex = assertThrows(ApiException.class, () -> projectService.createProject(userId,
                new CreateProjectRequest("Blocked", "blocked-app", "org/blocked", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", null, "dist", "20", true, Map.of())));
        assertEquals(HttpStatus.FORBIDDEN, ex.getStatus());
        assertEquals("USER_SUSPENDED", ex.getCode());
    }

    @Test
    void concurrencyLimitRejectsWith429() {
        ProjectResponse project = projectService.createProject(userId,
                new CreateProjectRequest("Limit App", "limit-app", "org/limit-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));

        DeploymentResponse first = deploymentService.triggerDeployment(userId, project.id(), null);
        DeploymentEntity running = deploymentRepository.findById(first.id()).orElseThrow();
        running.setStatus(DeploymentStatus.BUILDING);
        deploymentRepository.save(running);

        ApiException runningLimit = assertThrows(ApiException.class,
                () -> deploymentService.triggerDeployment(userId, project.id(), null));
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, runningLimit.getStatus());
        assertEquals("CONCURRENCY_LIMIT_EXCEEDED", runningLimit.getCode());

        running.setStatus(DeploymentStatus.QUEUED);
        deploymentRepository.save(running);
        for (int i = 0; i < 4; i++) {
            deploymentService.triggerDeployment(userId, project.id(), null);
        }
        ApiException queuedLimit = assertThrows(ApiException.class,
                () -> deploymentService.triggerDeployment(userId, project.id(), null));
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, queuedLimit.getStatus());
        assertEquals("CONCURRENCY_LIMIT_EXCEEDED", queuedLimit.getCode());
    }

    private static byte[] createZipBytes(String entryName, String content) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream out = new ZipOutputStream(baos)) {
            out.putNextEntry(new ZipEntry(entryName));
            out.write(content.getBytes(StandardCharsets.UTF_8));
            out.closeEntry();
        }
        return baos.toByteArray();
    }
}
