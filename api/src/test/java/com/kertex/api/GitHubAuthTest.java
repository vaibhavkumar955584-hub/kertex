package com.kertex.api;

import com.kertex.api.config.AppProperties;
import com.kertex.api.exception.ApiException;
import com.kertex.api.service.GitHubAppService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GitHubAuthTest {

    @Autowired
    private MockMvc mockMvc;

    private AppProperties props(String clientId, String clientSecret, String sessionSecret) {
        return new AppProperties(
                "http://localhost:3000",
                "localhost:8088",
                "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
                "whsec",
                true,
                "dev",
                "dev@kertex.local",
                false,
                "memory",
                "./target/test-uploads",
                "123",
                clientId,
                clientSecret,
                "",
                "http://localhost:8080/api/auth/github/callback",
                sessionSecret
        );
    }

    @Test
    void unconfiguredOAuthReturns503() throws Exception {
        mockMvc.perform(get("/api/auth/github"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("GITHUB_OAUTH_NOT_CONFIGURED"));

        GitHubAppService svc = new GitHubAppService(props("", "", "sec"));
        ApiException ex = assertThrows(ApiException.class, svc::requireConfigured);
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, ex.getStatus());
        assertEquals("GITHUB_OAUTH_NOT_CONFIGURED", ex.getCode());
    }

    @Test
    void csrfStateUsesConstantTimeComparison() {
        GitHubAppService svc = new GitHubAppService(props("cid", "csec", "session-secret"));
        String state = svc.generateState();
        assertTrue(svc.verifyStateConstantTime(state, state));
        assertFalse(svc.verifyStateConstantTime(state, state + "x"));
        assertFalse(svc.verifyStateConstantTime(null, state));
        assertFalse(svc.verifyStateConstantTime(state, ""));
    }

    @Test
    void sessionTokenSignsVerifiesAndRejectsTampering() {
        GitHubAppService svc = new GitHubAppService(props("cid", "csec", "super-session-secret"));
        UUID userId = UUID.randomUUID();
        String token = svc.createSessionToken(userId);

        assertEquals(Optional.of(userId), svc.verifySessionToken(token));
        assertTrue(svc.verifySessionToken(token + "0").isEmpty());
        assertTrue(svc.verifySessionToken("bad.token").isEmpty());

        GitHubAppService otherSecret = new GitHubAppService(props("cid", "csec", "different-secret"));
        assertTrue(otherSecret.verifySessionToken(token).isEmpty());
    }
}
