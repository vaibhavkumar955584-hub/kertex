package com.kertex.api.controller;

import com.kertex.api.config.AppProperties;
import com.kertex.api.domain.UserEntity;
import com.kertex.api.exception.ApiException;
import com.kertex.api.repository.UserRepository;
import com.kertex.api.security.CsrfProtectionFilter;
import com.kertex.api.service.AccountGuardService;
import com.kertex.api.service.GitHubAppService;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final GitHubAppService gitHubAppService;
    private final UserRepository userRepository;
    private final AccountGuardService accountGuardService;
    private final AppProperties properties;

    public AuthController(
            GitHubAppService gitHubAppService,
            UserRepository userRepository,
            AccountGuardService accountGuardService,
            AppProperties properties
    ) {
        this.gitHubAppService = gitHubAppService;
        this.userRepository = userRepository;
        this.accountGuardService = accountGuardService;
        this.properties = properties;
    }

    @GetMapping("/github")
    public ResponseEntity<Void> startGithubOAuth(HttpServletResponse response) {
        gitHubAppService.requireConfigured();
        String state = gitHubAppService.generateState();
        ResponseCookie stateCookie = ResponseCookie.from(GitHubAppService.STATE_COOKIE_NAME, state)
                .httpOnly(true)
                .secure(isSecureDomain())
                .sameSite("Lax")
                .path("/api/auth/github/callback")
                .maxAge(Duration.ofMinutes(10))
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, stateCookie.toString());

        URI authorizeUri = URI.create(gitHubAppService.buildAuthorizeUrl(state));
        return ResponseEntity.status(HttpStatus.FOUND).location(authorizeUri).build();
    }

    @GetMapping("/github/callback")
    public ResponseEntity<Void> handleGithubCallback(
            @RequestParam(value = "code", required = false) String code,
            @RequestParam(value = "state", required = false) String state,
            HttpServletRequest request,
            HttpServletResponse response
    ) {
        gitHubAppService.requireConfigured();
        String cookieState = readCookie(request, GitHubAppService.STATE_COOKIE_NAME);
        if (!gitHubAppService.verifyStateConstantTime(cookieState, state)) {
            throw ApiException.forbidden("INVALID_OAUTH_STATE", "Invalid or expired OAuth state parameter");
        }

        GitHubAppService.GitHubUserProfile profile = gitHubAppService.exchangeCodeForUser(code);
        accountGuardService.requireRegistrationAllowed(profile.login());

        UserEntity user = userRepository.findByLogin(profile.login()).orElseGet(() -> new UserEntity(
                UUID.randomUUID(),
                profile.githubId(),
                profile.login(),
                profile.displayName(),
                profile.email(),
                profile.avatarUrl()
        ));
        if ("SUSPENDED".equalsIgnoreCase(user.getStatus())) {
            throw ApiException.forbidden("USER_SUSPENDED", "Account is suspended");
        }
        user.setGithubId(profile.githubId());
        user.setDisplayName(profile.displayName());
        user.setEmail(profile.email());
        user.setAvatarUrl(profile.avatarUrl());
        user.setUpdatedAt(Instant.now());
        user = userRepository.save(user);

        String sessionToken = gitHubAppService.createSessionToken(user.getId());
        clearCookie(response, GitHubAppService.STATE_COOKIE_NAME, "/api/auth/github/callback");

        ResponseCookie sessionCookie = ResponseCookie.from(GitHubAppService.SESSION_COOKIE_NAME, sessionToken)
                .httpOnly(true)
                .secure(isSecureDomain())
                .sameSite("Lax")
                .path("/")
                .maxAge(Duration.ofDays(7))
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, sessionCookie.toString());

        ResponseCookie csrfCookie = ResponseCookie.from(CsrfProtectionFilter.CSRF_COOKIE_NAME, gitHubAppService.generateState())
                .httpOnly(false)
                .secure(isSecureDomain())
                .sameSite("Lax")
                .path("/")
                .maxAge(Duration.ofDays(7))
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, csrfCookie.toString());

        String redirectTarget = properties.appDomain().replaceAll("/+$", "") + "/projects";
        return ResponseEntity.status(HttpStatus.FOUND).location(URI.create(redirectTarget)).build();
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletResponse response) {
        clearCookie(response, GitHubAppService.SESSION_COOKIE_NAME, "/", true);
        clearCookie(response, CsrfProtectionFilter.CSRF_COOKIE_NAME, "/", false);
        return ResponseEntity.noContent().build();
    }

    private void clearCookie(HttpServletResponse response, String name, String path) {
        clearCookie(response, name, path, true);
    }

    private void clearCookie(HttpServletResponse response, String name, String path, boolean httpOnly) {
        ResponseCookie cleared = ResponseCookie.from(name, "")
                .httpOnly(httpOnly)
                .secure(isSecureDomain())
                .sameSite("Lax")
                .path(path)
                .maxAge(0)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cleared.toString());
    }

    private boolean isSecureDomain() {
        String domain = properties.appDomain();
        return domain != null && domain.startsWith("https://");
    }

    private static String readCookie(HttpServletRequest request, String name) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName())) {
                return cookie.getValue();
            }
        }
        return null;
    }
}
