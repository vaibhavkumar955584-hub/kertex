package com.kertex.api;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kertex.api.domain.CliTokenEntity;
import com.kertex.api.domain.DeploymentEntity;
import com.kertex.api.domain.ProjectEntity;
import com.kertex.api.domain.UserEntity;
import com.kertex.api.dto.ApiDtos.CreateProjectRequest;
import com.kertex.api.dto.ApiDtos.DeploymentResponse;
import com.kertex.api.dto.ApiDtos.ProjectResponse;
import com.kertex.api.repository.CliTokenRepository;
import com.kertex.api.repository.DeploymentRepository;
import com.kertex.api.repository.ProjectRepository;
import com.kertex.api.repository.UserRepository;
import com.kertex.api.security.RateLimitFilter;
import com.kertex.api.security.WebhookSignatureVerifier;
import com.kertex.api.service.DeploymentService;
import com.kertex.api.service.ProjectService;
import com.kertex.common.DeploymentStatus;
import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import com.kertex.common.PreDeployWarning;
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
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
class OvernightFeaturesTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private CliTokenRepository cliTokenRepository;
    @Autowired private ProjectService projectService;
    @Autowired private ProjectRepository projectRepository;
    @Autowired private DeploymentService deploymentService;
    @Autowired private DeploymentRepository deploymentRepository;
    @Autowired private RateLimitFilter rateLimitFilter;

    private UserEntity userA;
    private UserEntity userB;
    private String authA;
    private String authB;

    @BeforeEach
    void setUp() {
        rateLimitFilter.reset();
        userA = userRepository.save(new UserEntity(
                UUID.randomUUID(), 2001L, "alice-ov", "Alice", "alice-ov@kertex.local", null));
        userB = userRepository.save(new UserEntity(
                UUID.randomUUID(), 2002L, "bob-ov", "Bob", "bob-ov@kertex.local", null));

        String tokenA = "ktx_ov_alice_0001";
        String tokenB = "ktx_ov_bob_0002";
        cliTokenRepository.save(new CliTokenEntity(
                UUID.randomUUID(), userA.getId(), "Alice OV", "ktx_ov_alice",
                WebhookSignatureVerifier.sha256Hex(tokenA.getBytes(StandardCharsets.UTF_8))));
        cliTokenRepository.save(new CliTokenEntity(
                UUID.randomUUID(), userB.getId(), "Bob OV", "ktx_ov_bob_0",
                WebhookSignatureVerifier.sha256Hex(tokenB.getBytes(StandardCharsets.UTF_8))));
        authA = "Bearer " + tokenA;
        authB = "Bearer " + tokenB;
    }

    @Test
    void applyFixAndRetryUpdatesOutputDirAndQueuesFixRetryDeployment() throws Exception {
        ProjectResponse project = projectService.createProject(userA.getId(),
                new CreateProjectRequest("Fix App", "fix-app", "alice/fix-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "build", "20", true, Map.of()));
        DeploymentResponse failed = deploymentService.triggerDeployment(userA.getId(), project.id(), null);
        DeploymentEntity failedEntity = deploymentRepository.findById(failed.id()).orElseThrow();
        failedEntity.setStatus(DeploymentStatus.FAILED);
        failedEntity.setErrorCode("OUTPUT_DIR_MISSING");
        deploymentRepository.save(failedEntity);

        mockMvc.perform(post("/api/deployments/{id}/apply-fix-and-retry", failed.id())
                        .header("Authorization", authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"settingKey\":\"output_dir\",\"suggestedValue\":\"dist\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("QUEUED"))
                .andExpect(jsonPath("$.triggerSource").value("FIX_RETRY"));

        ProjectEntity updated = projectRepository.findById(project.id()).orElseThrow();
        assertEquals("dist", updated.getOutputDir());
    }

    @Test
    void applyFixAndRetryRejectsUnknownKeyAndPathTraversal() throws Exception {
        ProjectResponse project = projectService.createProject(userA.getId(),
                new CreateProjectRequest("Attack App", "attack-app", "alice/attack-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));
        DeploymentResponse dep = deploymentService.triggerDeployment(userA.getId(), project.id(), null);
        DeploymentEntity depEntity = deploymentRepository.findById(dep.id()).orElseThrow();
        depEntity.setStatus(DeploymentStatus.FAILED);
        deploymentRepository.save(depEntity);

        mockMvc.perform(post("/api/deployments/{id}/apply-fix-and-retry", dep.id())
                        .header("Authorization", authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"settingKey\":\"env_secret\",\"suggestedValue\":\"hack\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_FIX_SETTING"));

        mockMvc.perform(post("/api/deployments/{id}/apply-fix-and-retry", dep.id())
                        .header("Authorization", authA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"settingKey\":\"root_dir\",\"suggestedValue\":\"../etc\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_FIX_SETTING"));
    }

    @Test
    void crossUserAccessReturns404OnOvernightEndpoints() throws Exception {
        ProjectResponse project = projectService.createProject(userA.getId(),
                new CreateProjectRequest("Iso App", "iso-app", "alice/iso-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));
        DeploymentResponse dep = deploymentService.triggerDeployment(userA.getId(), project.id(), null);

        mockMvc.perform(post("/api/deployments/{id}/apply-fix-and-retry", dep.id())
                        .header("Authorization", authB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"settingKey\":\"output_dir\",\"suggestedValue\":\"dist\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/deployments/{id}/readiness", dep.id()).header("Authorization", authB))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/deployments/{id}/compare", dep.id()).header("Authorization", authB))
                .andExpect(status().isNotFound());
    }

    @Test
    void readinessReturnsScoreAndMatchingDeductions() throws Exception {
        ProjectResponse project = projectService.createProject(userA.getId(),
                new CreateProjectRequest("Ready App", "ready-app", "alice/ready-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", false, Map.of()));
        DeploymentResponse dep = deploymentService.triggerDeployment(userA.getId(), project.id(), null);
        DeploymentEntity entity = deploymentRepository.findById(dep.id()).orElseThrow();
        List<PreDeployWarning> warnings = List.of(
                new PreDeployWarning("LOCALHOST_URL", PreDeployWarning.Severity.WARNING,
                        "Hardcoded localhost URL", "src/api.ts uses http://localhost:3000", "src/api.ts")
        );
        entity.setWarningsJson(MAPPER.writeValueAsString(warnings));
        deploymentRepository.save(entity);

        // LOCALHOST_URL (-15) + AUTO_DEPLOY_OFF (-5) = 80 (Grade B)
        mockMvc.perform(get("/api/deployments/{id}/readiness", dep.id()).header("Authorization", authA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.score").value(80))
                .andExpect(jsonPath("$.grade").value("B"))
                .andExpect(jsonPath("$.deductions.length()").value(2));
    }

    @Test
    void compareHandlesMissingAndPresentReadyBaseline() throws Exception {
        ProjectResponse project = projectService.createProject(userA.getId(),
                new CreateProjectRequest("Cmp App", "cmp-app", "alice/cmp-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));
        DeploymentResponse d1 = deploymentService.triggerDeployment(userA.getId(), project.id(), null);

        mockMvc.perform(get("/api/deployments/{id}/compare", d1.id()).header("Authorization", authA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasBaseline").value(false));

        DeploymentEntity e1 = deploymentRepository.findById(d1.id()).orElseThrow();
        e1.setStatus(DeploymentStatus.READY);
        e1.setCommitSha("sha-111");
        deploymentRepository.save(e1);

        DeploymentResponse d2 = deploymentService.triggerDeployment(userA.getId(), project.id(), null);
        DeploymentEntity e2 = deploymentRepository.findById(d2.id()).orElseThrow();
        e2.setStatus(DeploymentStatus.FAILED);
        e2.setCommitSha("sha-222");
        e2.setWarningsJson(MAPPER.writeValueAsString(List.of(
                new PreDeployWarning("LOCALHOST_URL", PreDeployWarning.Severity.WARNING,
                        "Localhost URL", "Found localhost", "src/app.ts")
        )));
        deploymentRepository.save(e2);

        mockMvc.perform(get("/api/deployments/{id}/compare", d2.id()).header("Authorization", authA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasBaseline").value(true))
                .andExpect(jsonPath("$.commitChanged").value(true))
                .andExpect(jsonPath("$.newWarnings.length()").value(1));
    }
}
