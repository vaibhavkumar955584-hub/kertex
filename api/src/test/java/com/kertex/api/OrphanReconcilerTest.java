package com.kertex.api;

import com.kertex.api.domain.DeploymentEntity;
import com.kertex.api.domain.ProjectCurrentEntity;
import com.kertex.api.domain.UserEntity;
import com.kertex.api.dto.ApiDtos.CreateProjectRequest;
import com.kertex.api.dto.ApiDtos.DeploymentResponse;
import com.kertex.api.dto.ApiDtos.ProjectResponse;
import com.kertex.api.queue.BuildResultListener;
import com.kertex.api.queue.InMemoryBuildQueuePublisher;
import com.kertex.api.queue.OrphanDeploymentReconciler;
import com.kertex.api.repository.BuildLogRepository;
import com.kertex.api.repository.DeploymentRepository;
import com.kertex.api.repository.ProjectCurrentRepository;
import com.kertex.api.repository.UserRepository;
import com.kertex.api.service.DeploymentService;
import com.kertex.api.service.ProjectService;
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

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class OrphanReconcilerTest {

    @Autowired private UserRepository userRepository;
    @Autowired private ProjectService projectService;
    @Autowired private DeploymentService deploymentService;
    @Autowired private DeploymentRepository deploymentRepository;
    @Autowired private ProjectCurrentRepository projectCurrentRepository;
    @Autowired private BuildLogRepository buildLogRepository;
    @Autowired private InMemoryBuildQueuePublisher queuePublisher;
    @Autowired private OrphanDeploymentReconciler reconciler;
    @Autowired private BuildResultListener resultListener;

    private UUID userId;

    @BeforeEach
    void setUp() {
        queuePublisher.clear();
        UserEntity user = userRepository.findByLogin("test-user")
                .orElseGet(() -> userRepository.save(new UserEntity(
                        UUID.randomUUID(), 90001L, "test-user", "Test User", "test@kertex.local", null
                )));
        userId = user.getId();
    }

    @Test
    void reconcilerRequeuesStaleQueuedDeployments() {
        ProjectResponse project = projectService.createProject(userId,
                new CreateProjectRequest("Orphan App", "orphan-app", "org/orphan-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));

        DeploymentResponse d = deploymentService.triggerDeployment(userId, project.id(), null);
        DeploymentEntity entity = deploymentRepository.findById(d.id()).orElseThrow();
        entity.setCreatedAt(Instant.now().minus(Duration.ofMinutes(10)));
        deploymentRepository.save(entity);

        queuePublisher.clear();
        int requeued = reconciler.requeueStaleQueued(Duration.ofMinutes(2));
        assertEquals(1, requeued);
        assertEquals(1, queuePublisher.getPublished().size());
        assertEquals(d.id().toString(), queuePublisher.getPublished().get(0).deploymentId());
    }

    @Test
    void buildResultListenerRespectsMonotonicSeqAndPinnedRollback() {
        ProjectResponse project = projectService.createProject(userId,
                new CreateProjectRequest("Result App", "result-app", "org/result-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));

        DeploymentResponse d1 = deploymentService.triggerDeployment(userId, project.id(), null);
        DeploymentResponse d2 = deploymentService.triggerDeployment(userId, project.id(), null);

        resultListener.applyResult(new QueueContract.BuildResultEvent(
                d2.id().toString(), project.id().toString(), project.slug(), d2.seq(),
                DeploymentStatus.READY, null, "sha2", FrameworkType.VITE, PackageManager.NPM,
                null, false, "line1\nline2"
        ));
        ProjectCurrentEntity afterD2 = projectCurrentRepository.findById(project.id()).orElseThrow();
        assertEquals(d2.id(), afterD2.getDeploymentId());
        assertEquals(2, buildLogRepository.findByDeploymentIdOrderByLineNumberAsc(d2.id()).size());

        // Older seq finishing later must NOT overwrite newer current deployment
        resultListener.applyResult(new QueueContract.BuildResultEvent(
                d1.id().toString(), project.id().toString(), project.slug(), d1.seq(),
                DeploymentStatus.READY, null, "sha1", FrameworkType.VITE, PackageManager.NPM,
                null, false, null
        ));
        assertEquals(d2.id(), projectCurrentRepository.findById(project.id()).orElseThrow().getDeploymentId());

        // Rollback pins project_current so newer seq finishing must NOT overwrite it
        deploymentService.rollbackToDeployment(userId, d1.id());
        assertTrue(projectCurrentRepository.findById(project.id()).orElseThrow().isPinned());

        DeploymentResponse d3 = deploymentService.triggerDeployment(userId, project.id(), null);
        resultListener.applyResult(new QueueContract.BuildResultEvent(
                d3.id().toString(), project.id().toString(), project.slug(), d3.seq(),
                DeploymentStatus.READY, null, "sha3", FrameworkType.VITE, PackageManager.NPM,
                null, false, null
        ));
        ProjectCurrentEntity afterD3 = projectCurrentRepository.findById(project.id()).orElseThrow();
        assertEquals(d1.id(), afterD3.getDeploymentId());
        assertTrue(afterD3.isPinned());
    }
}
