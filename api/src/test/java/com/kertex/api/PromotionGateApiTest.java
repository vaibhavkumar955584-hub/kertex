package com.kertex.api;

import com.kertex.api.domain.CliTokenEntity;
import com.kertex.api.domain.DeploymentEntity;
import com.kertex.api.domain.ProjectCurrentEntity;
import com.kertex.api.domain.UserEntity;
import com.kertex.api.dto.ApiDtos.CreateProjectRequest;
import com.kertex.api.dto.ApiDtos.DeploymentResponse;
import com.kertex.api.dto.ApiDtos.ProjectResponse;
import com.kertex.api.repository.CliTokenRepository;
import com.kertex.api.repository.DeploymentRepository;
import com.kertex.api.repository.ProjectCurrentRepository;
import com.kertex.api.repository.UserRepository;
import com.kertex.api.security.RateLimitFilter;
import com.kertex.api.security.WebhookSignatureVerifier;
import com.kertex.api.service.DeploymentService;
import com.kertex.api.service.ProjectService;
import com.kertex.common.DeploymentStatus;
import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "kertex.dev-auth-enabled=false",
        "kertex.rate-limit.max-requests=100"
})
@Transactional
class PromotionGateApiTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private CliTokenRepository cliTokenRepository;
    @Autowired private ProjectService projectService;
    @Autowired private DeploymentService deploymentService;
    @Autowired private DeploymentRepository deploymentRepository;
    @Autowired private ProjectCurrentRepository projectCurrentRepository;
    @Autowired private RateLimitFilter rateLimitFilter;

    private UserEntity userA;
    private String authA;
    private String authB;
    private ProjectResponse project;

    @BeforeEach
    void setUp() {
        rateLimitFilter.reset();
        userA = userRepository.save(new UserEntity(
                UUID.randomUUID(), 3001L, "alice-pg", "Alice", "alice-pg@kertex.local", null));
        UserEntity userB = userRepository.save(new UserEntity(
                UUID.randomUUID(), 3002L, "bob-pg", "Bob", "bob-pg@kertex.local", null));

        String tokenA = "ktx_pg_alice_0001";
        String tokenB = "ktx_pg_bob_0002";
        cliTokenRepository.save(new CliTokenEntity(
                UUID.randomUUID(), userA.getId(), "Alice PG", "ktx_pg_alice",
                WebhookSignatureVerifier.sha256Hex(tokenA.getBytes(StandardCharsets.UTF_8))));
        cliTokenRepository.save(new CliTokenEntity(
                UUID.randomUUID(), userB.getId(), "Bob PG", "ktx_pg_bob_0",
                WebhookSignatureVerifier.sha256Hex(tokenB.getBytes(StandardCharsets.UTF_8))));
        authA = "Bearer " + tokenA;
        authB = "Bearer " + tokenB;

        project = projectService.createProject(userA.getId(),
                new CreateProjectRequest("Gate App", "gate-app", "alice/gate-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));
    }

    @Test
    void crossUserReturns404AndInvalidPayloadReturns400() throws Exception {
        DeploymentResponse d = createReadyDeployment();

        mockMvc.perform(post("/api/deployments/{id}/verify", d.id())
                        .header("Authorization", authB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"PASSED\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/deployments/{id}/promote", d.id())
                        .header("Authorization", authB))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/deployments/{id}/verify", d.id())
                        .header("Authorization", authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_BROWSER_CHECK"));
    }

    @Test
    void blankPageAndCheckerFailuresNeverPromoteAndKeepOldLiveUp() throws Exception {
        DeploymentResponse live = createReadyDeployment();
        verifyAndPromoteOk(live.id());

        DeploymentResponse blank = createReadyDeployment();
        mockMvc.perform(post("/api/deployments/{id}/verify", blank.id())
                        .header("Authorization", authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"FAILED_BLANK_PAGE\",\"blockingErrors\":[\"Empty #root\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allowed").value(false))
                .andExpect(jsonPath("$.code").value("FAILED_BLANK_PAGE"));
        mockMvc.perform(post("/api/deployments/{id}/promote", blank.id()).header("Authorization", authA))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("FAILED_BLANK_PAGE"));

        DeploymentResponse err = createReadyDeployment();
        mockMvc.perform(post("/api/deployments/{id}/verify", err.id())
                        .header("Authorization", authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CHECKER_ERROR\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allowed").value(false));
        mockMvc.perform(post("/api/deployments/{id}/promote", err.id()).header("Authorization", authA))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CHECKER_ERROR"));

        DeploymentResponse timeout = createReadyDeployment();
        mockMvc.perform(post("/api/deployments/{id}/verify", timeout.id())
                        .header("Authorization", authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CHECKER_TIMEOUT\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allowed").value(false));
        mockMvc.perform(post("/api/deployments/{id}/promote", timeout.id()).header("Authorization", authA))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CHECKER_TIMEOUT"));

        assertEquals(live.id(), projectCurrentRepository.findById(project.id()).orElseThrow().getDeploymentId());
    }

    @Test
    void nonBlockingWarningsAllowPromotionAndSwitchLiveAtomically() throws Exception {
        DeploymentResponse d1 = createReadyDeployment();
        verifyAndPromoteOk(d1.id());

        DeploymentResponse d2 = createReadyDeployment();
        mockMvc.perform(post("/api/deployments/{id}/verify", d2.id())
                        .header("Authorization", authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"PASSED\",\"warnings\":[\"External font CDN returned 403\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allowed").value(true))
                .andExpect(jsonPath("$.code").value("PROMOTED"));

        mockMvc.perform(post("/api/deployments/{id}/promote", d2.id()).header("Authorization", authA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.decision.allowed").value(true))
                .andExpect(jsonPath("$.deployment.id").value(d2.id().toString()))
                .andExpect(jsonPath("$.deployment.isCurrent").value(true));

        assertEquals(d2.id(), projectCurrentRepository.findById(project.id()).orElseThrow().getDeploymentId());
    }

    @Test
    void staleSeqAndPinnedRollbackBlockPromotion() throws Exception {
        DeploymentResponse d1 = createReadyDeployment();
        DeploymentResponse d2 = createReadyDeployment();
        verifyAndPromoteOk(d2.id());

        mockMvc.perform(post("/api/deployments/{id}/verify", d1.id())
                        .header("Authorization", authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"PASSED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allowed").value(false))
                .andExpect(jsonPath("$.code").value("STALE_DEPLOYMENT"));
        mockMvc.perform(post("/api/deployments/{id}/promote", d1.id()).header("Authorization", authA))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STALE_DEPLOYMENT"));

        deploymentService.rollbackToDeployment(userA.getId(), d1.id());
        DeploymentResponse d3 = createReadyDeployment();
        mockMvc.perform(post("/api/deployments/{id}/verify", d3.id())
                        .header("Authorization", authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"PASSED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allowed").value(false))
                .andExpect(jsonPath("$.code").value("PINNED_ROLLBACK"));
        mockMvc.perform(post("/api/deployments/{id}/promote", d3.id()).header("Authorization", authA))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PINNED_ROLLBACK"));

        ProjectCurrentEntity current = projectCurrentRepository.findById(project.id()).orElseThrow();
        assertEquals(d1.id(), current.getDeploymentId());
        assertTrue(current.isPinned());
    }

    private DeploymentResponse createReadyDeployment() {
        DeploymentResponse d = deploymentService.triggerDeployment(userA.getId(), project.id(), null);
        DeploymentEntity entity = deploymentRepository.findById(d.id()).orElseThrow();
        entity.setStatus(DeploymentStatus.READY);
        deploymentRepository.save(entity);
        return d;
    }

    private void verifyAndPromoteOk(UUID deploymentId) throws Exception {
        mockMvc.perform(post("/api/deployments/{id}/verify", deploymentId)
                        .header("Authorization", authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"PASSED\",\"durationMs\":420,\"summary\":\"All checks passed\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allowed").value(true));
        mockMvc.perform(post("/api/deployments/{id}/promote", deploymentId)
                        .header("Authorization", authA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.decision.allowed").value(true));
    }
}
