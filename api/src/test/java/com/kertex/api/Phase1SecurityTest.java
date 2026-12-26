package com.kertex.api;

import com.kertex.api.domain.BuildLogEntity;
import com.kertex.api.domain.CliTokenEntity;
import com.kertex.api.domain.DeploymentEntity;
import com.kertex.api.domain.UserEntity;
import com.kertex.api.dto.ApiDtos.CreateProjectRequest;
import com.kertex.api.dto.ApiDtos.DeploymentResponse;
import com.kertex.api.dto.ApiDtos.ProjectResponse;
import com.kertex.api.repository.BuildLogRepository;
import com.kertex.api.repository.CliTokenRepository;
import com.kertex.api.repository.DeploymentRepository;
import com.kertex.api.repository.UserRepository;
import com.kertex.api.security.CsrfProtectionFilter;
import com.kertex.api.security.RateLimitFilter;
import com.kertex.api.security.WebhookSignatureVerifier;
import com.kertex.api.service.CliAuthService;
import com.kertex.api.service.DeploymentService;
import com.kertex.api.service.GitHubAppService;
import com.kertex.api.service.ProjectService;
import com.kertex.common.DeploymentStatus;
import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import jakarta.servlet.http.Cookie;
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

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "kertex.dev-auth-enabled=false",
        "kertex.rate-limit.max-requests=3",
        "kertex.rate-limit.window-seconds=60"
})
@Transactional
class Phase1SecurityTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private CliTokenRepository cliTokenRepository;
    @Autowired private ProjectService projectService;
    @Autowired private DeploymentService deploymentService;
    @Autowired private DeploymentRepository deploymentRepository;
    @Autowired private BuildLogRepository buildLogRepository;
    @Autowired private CliAuthService cliAuthService;
    @Autowired private GitHubAppService gitHubAppService;
    @Autowired private RateLimitFilter rateLimitFilter;

    private UserEntity userA;
    private UserEntity userB;
    private String tokenA;
    private String tokenB;

    @BeforeEach
    void setUp() {
        rateLimitFilter.reset();
        userA = userRepository.save(new UserEntity(
                UUID.randomUUID(), 1001L, "alice-sec", "Alice", "alice@kertex.local", null));
        userB = userRepository.save(new UserEntity(
                UUID.randomUUID(), 1002L, "bob-sec", "Bob", "bob@kertex.local", null));

        tokenA = "ktx_alice_token_0001";
        tokenB = "ktx_bob_token_0002";
        cliTokenRepository.save(new CliTokenEntity(
                UUID.randomUUID(), userA.getId(), "Alice CLI", "ktx_alice_to",
                WebhookSignatureVerifier.sha256Hex(tokenA.getBytes(StandardCharsets.UTF_8))));
        cliTokenRepository.save(new CliTokenEntity(
                UUID.randomUUID(), userB.getId(), "Bob CLI", "ktx_bob_toke",
                WebhookSignatureVerifier.sha256Hex(tokenB.getBytes(StandardCharsets.UTF_8))));
    }

    @Test
    void crossUserAccessReturns404OnAllScopedEndpoints() throws Exception {
        ProjectResponse project = projectService.createProject(userA.getId(),
                new CreateProjectRequest("Alice App", "alice-app", "alice/app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true,
                        Map.of("SECRET_KEY", "top-secret")));
        DeploymentResponse deployment = deploymentService.triggerDeployment(userA.getId(), project.id(), null);
        DeploymentEntity depEntity = deploymentRepository.findById(deployment.id()).orElseThrow();
        depEntity.setStatus(DeploymentStatus.READY);
        deploymentRepository.save(depEntity);
        buildLogRepository.save(new BuildLogEntity(deployment.id(), 1, "stdout", "built ok"));

        CliTokenEntity aliceTokenEntity = cliTokenRepository.findByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(userA.getId())
                .get(0);

        String authB = "Bearer " + tokenB;

        mockMvc.perform(get("/api/projects/{id}", project.id()).header("Authorization", authB))
                .andExpect(status().isNotFound());
        mockMvc.perform(patch("/api/projects/{id}", project.id()).header("Authorization", authB)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Hijack\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/projects/{id}", project.id()).header("Authorization", authB))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/projects/{id}/env", project.id()).header("Authorization", authB))
                .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/projects/{id}/env", project.id()).header("Authorization", authB)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"variables\":{\"EVIL\":\"1\"}}"))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/projects/{id}/deployments", project.id()).header("Authorization", authB))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/deployments/{id}", deployment.id()).header("Authorization", authB))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/deployments/{id}/logs/stream", deployment.id()).header("Authorization", authB))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/deployments/{id}/error-report", deployment.id()).header("Authorization", authB))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/deployments/{id}/cancel", deployment.id()).header("Authorization", authB))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/deployments/{id}/rollback", deployment.id()).header("Authorization", authB))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/tokens/{id}", aliceTokenEntity.getId()).header("Authorization", authB))
                .andExpect(status().isNotFound());
    }

    @Test
    void revokedTokenReturns401Immediately() throws Exception {
        String authA = "Bearer " + tokenA;
        mockMvc.perform(get("/api/me").header("Authorization", authA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.login").value("alice-sec"));

        CliTokenEntity entity = cliTokenRepository.findByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(userA.getId())
                .get(0);
        cliAuthService.revokeToken(userA.getId(), entity.getId());

        mockMvc.perform(get("/api/me").header("Authorization", authA))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        mockMvc.perform(get("/api/projects").header("Authorization", authA))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void cookieAuthRequiresMatchingCsrfTokenOnMutations() throws Exception {
        String sessionToken = gitHubAppService.createSessionToken(userA.getId());
        String csrfToken = "csrf-token-value-123456";
        String body = """
                {"name":"CSRF App","slug":"csrf-app","repoFullName":"alice/csrf-app"}
                """;

        mockMvc.perform(post("/api/projects")
                        .cookie(new Cookie(GitHubAppService.SESSION_COOKIE_NAME, sessionToken),
                                new Cookie(CsrfProtectionFilter.CSRF_COOKIE_NAME, csrfToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CSRF_INVALID"));

        mockMvc.perform(post("/api/projects")
                        .cookie(new Cookie(GitHubAppService.SESSION_COOKIE_NAME, sessionToken),
                                new Cookie(CsrfProtectionFilter.CSRF_COOKIE_NAME, csrfToken))
                        .header(CsrfProtectionFilter.CSRF_HEADER_NAME, "wrong-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CSRF_INVALID"));

        mockMvc.perform(post("/api/projects")
                        .cookie(new Cookie(GitHubAppService.SESSION_COOKIE_NAME, sessionToken),
                                new Cookie(CsrfProtectionFilter.CSRF_COOKIE_NAME, csrfToken))
                        .header(CsrfProtectionFilter.CSRF_HEADER_NAME, csrfToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("Referrer-Policy", "strict-origin-when-cross-origin"));
    }

    @Test
    void rateLimitReturns429WithRetryAfterWhenExceeded() throws Exception {
        for (int i = 0; i < 3; i++) {
            mockMvc.perform(post("/api/cli/device"))
                    .andExpect(status().isOk());
        }
        mockMvc.perform(post("/api/cli/device"))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(jsonPath("$.code").value("RATE_LIMIT_EXCEEDED"));
    }
}
