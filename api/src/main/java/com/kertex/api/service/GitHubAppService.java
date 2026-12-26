package com.kertex.api.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kertex.api.config.AppProperties;
import com.kertex.api.exception.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

@Service
public class GitHubAppService {

    public static final String STATE_COOKIE_NAME = "kertex_oauth_state";
    public static final String SESSION_COOKIE_NAME = "kertex_session";
    private static final String HMAC_SHA256 = "HmacSHA256";
    private static final long SESSION_TTL_SECONDS = 7L * 24 * 3600;
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final AppProperties properties;
    private final SecureRandom random = new SecureRandom();
    private final HttpClient httpClient = HttpClient.newHttpClient();

    public record GitHubUserProfile(long githubId, String login, String displayName, String email, String avatarUrl) {}

    public GitHubAppService(AppProperties properties) {
        this.properties = properties;
    }

    public boolean isConfigured() {
        return properties.githubClientId() != null && !properties.githubClientId().isBlank()
                && properties.githubClientSecret() != null && !properties.githubClientSecret().isBlank();
    }

    public void requireConfigured() {
        if (!isConfigured()) {
            throw new ApiException(
                    "GITHUB_OAUTH_NOT_CONFIGURED",
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "GitHub OAuth is not configured on this server"
            );
        }
    }

    public String generateState() {
        byte[] raw = new byte[24];
        random.nextBytes(raw);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    }

    public boolean verifyStateConstantTime(String expectedState, String providedState) {
        if (expectedState == null || expectedState.isBlank() || providedState == null || providedState.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(
                expectedState.getBytes(StandardCharsets.UTF_8),
                providedState.getBytes(StandardCharsets.UTF_8)
        );
    }

    public String buildAuthorizeUrl(String state) {
        requireConfigured();
        String callback = resolveCallbackUrl();
        return "https://github.com/login/oauth/authorize"
                + "?client_id=" + urlEncode(properties.githubClientId())
                + "&redirect_uri=" + urlEncode(callback)
                + "&state=" + urlEncode(state)
                + "&scope=" + urlEncode("read:user user:email");
    }

    public String createSessionToken(UUID userId) {
        String secret = requireSessionSecret();
        long expiresAt = Instant.now().getEpochSecond() + SESSION_TTL_SECONDS;
        String payload = userId + "." + expiresAt;
        String signature = hmacHex(payload, secret);
        return payload + "." + signature;
    }

    public Optional<UUID> verifySessionToken(String token) {
        String secret = properties.sessionSecret();
        if (secret == null || secret.isBlank() || token == null || token.isBlank()) {
            return Optional.empty();
        }
        String[] parts = token.split("\\.");
        if (parts.length != 3) {
            return Optional.empty();
        }
        String payload = parts[0] + "." + parts[1];
        String expectedSig = hmacHex(payload, secret);
        if (!MessageDigest.isEqual(
                expectedSig.getBytes(StandardCharsets.UTF_8),
                parts[2].getBytes(StandardCharsets.UTF_8))) {
            return Optional.empty();
        }
        try {
            long expiresAt = Long.parseLong(parts[1]);
            if (Instant.now().getEpochSecond() > expiresAt) {
                return Optional.empty();
            }
            return Optional.of(UUID.fromString(parts[0]));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }

    public GitHubUserProfile exchangeCodeForUser(String code) {
        requireConfigured();
        if (code == null || code.isBlank()) {
            throw ApiException.badRequest("MISSING_OAUTH_CODE", "Authorization code is required");
        }
        try {
            String form = "client_id=" + urlEncode(properties.githubClientId())
                    + "&client_secret=" + urlEncode(properties.githubClientSecret())
                    + "&code=" + urlEncode(code)
                    + "&redirect_uri=" + urlEncode(resolveCallbackUrl());

            HttpRequest tokenReq = HttpRequest.newBuilder()
                    .uri(URI.create("https://github.com/login/oauth/access_token"))
                    .header("Accept", "application/json")
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString(form))
                    .build();
            HttpResponse<String> tokenRes = httpClient.send(tokenReq, HttpResponse.BodyHandlers.ofString());
            if (tokenRes.statusCode() >= 400) {
                throw ApiException.unauthorized("GITHUB_TOKEN_EXCHANGE_FAILED", "GitHub OAuth token exchange failed");
            }
            JsonNode tokenNode = MAPPER.readTree(tokenRes.body());
            String accessToken = tokenNode.path("access_token").asText("");
            if (accessToken.isBlank()) {
                throw ApiException.unauthorized("GITHUB_TOKEN_EXCHANGE_FAILED", "GitHub did not return an access token");
            }

            HttpRequest userReq = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.github.com/user"))
                    .header("Accept", "application/vnd.github+json")
                    .header("Authorization", "Bearer " + accessToken)
                    .GET()
                    .build();
            HttpResponse<String> userRes = httpClient.send(userReq, HttpResponse.BodyHandlers.ofString());
            if (userRes.statusCode() >= 400) {
                throw ApiException.unauthorized("GITHUB_USER_FETCH_FAILED", "Failed to fetch GitHub user profile");
            }
            JsonNode user = MAPPER.readTree(userRes.body());
            long githubId = user.path("id").asLong(0);
            String login = user.path("login").asText("");
            if (githubId == 0 || login.isBlank()) {
                throw ApiException.unauthorized("GITHUB_USER_FETCH_FAILED", "Invalid GitHub user profile");
            }
            return new GitHubUserProfile(
                    githubId,
                    login,
                    user.path("name").asText(login),
                    user.path("email").isNull() ? null : user.path("email").asText(null),
                    user.path("avatar_url").isNull() ? null : user.path("avatar_url").asText(null)
            );
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            throw ApiException.unauthorized("GITHUB_OAUTH_ERROR", "GitHub OAuth exchange failed");
        }
    }

    private String resolveCallbackUrl() {
        if (properties.githubCallbackUrl() != null && !properties.githubCallbackUrl().isBlank()) {
            return properties.githubCallbackUrl().trim();
        }
        return properties.appDomain().replaceAll("/+$", "") + "/api/auth/github/callback";
    }

    private String requireSessionSecret() {
        if (properties.sessionSecret() == null || properties.sessionSecret().isBlank()) {
            throw new IllegalStateException("SESSION_SECRET is not configured");
        }
        return properties.sessionSecret();
    }

    private static String hmacHex(String data, String secret) {
        try {
            Mac mac = Mac.getInstance(HMAC_SHA256);
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), HMAC_SHA256));
            return HexFormat.of().formatHex(mac.doFinal(data.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HMAC-SHA256 unavailable", e);
        }
    }

    private static String urlEncode(String value) {
        return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
    }
}
