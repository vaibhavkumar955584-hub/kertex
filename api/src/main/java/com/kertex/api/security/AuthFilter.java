package com.kertex.api.security;

import com.kertex.api.config.AppProperties;
import com.kertex.api.domain.CliTokenEntity;
import com.kertex.api.domain.UserEntity;
import com.kertex.api.repository.CliTokenRepository;
import com.kertex.api.repository.UserRepository;
import com.kertex.api.service.GitHubAppService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Resolves Bearer CLI tokens (SHA-256 hashed in cli_tokens) and, when dev-auth-enabled=true,
 * falls back to the local dev user (or X-Dev-User header) so local runs and tests need no OAuth.
 */
@Component
public class AuthFilter extends OncePerRequestFilter {

    private final AppProperties properties;
    private final UserRepository userRepository;
    private final CliTokenRepository cliTokenRepository;
    private final GitHubAppService gitHubAppService;

    public AuthFilter(
            AppProperties properties,
            UserRepository userRepository,
            CliTokenRepository cliTokenRepository,
            GitHubAppService gitHubAppService
    ) {
        this.properties = properties;
        this.userRepository = userRepository;
        this.cliTokenRepository = cliTokenRepository;
        this.gitHubAppService = gitHubAppService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (SecurityContextHolder.getContext().getAuthentication() == null) {
            resolveTokenAuth(request)
                    .or(() -> resolveSessionCookie(request))
                    .or(() -> resolveDevAuth(request))
                    .ifPresent(ctx -> {
                        var auth = new UsernamePasswordAuthenticationToken(
                                ctx, null, List.of(new SimpleGrantedAuthority("ROLE_USER")));
                        SecurityContextHolder.getContext().setAuthentication(auth);
                    });
        }
        chain.doFilter(request, response);
    }

    private Optional<AuthContext> resolveSessionCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return Optional.empty();
        }
        for (Cookie cookie : cookies) {
            if (GitHubAppService.SESSION_COOKIE_NAME.equals(cookie.getName())) {
                Optional<AuthContext> ctx = gitHubAppService.verifySessionToken(cookie.getValue())
                        .flatMap(userRepository::findById)
                        .map(AuthFilter::toContext);
                if (ctx.isPresent()) {
                    request.setAttribute(CsrfProtectionFilter.AUTH_VIA_COOKIE_ATTR, Boolean.TRUE);
                }
                return ctx;
            }
        }
        return Optional.empty();
    }

    private Optional<AuthContext> resolveTokenAuth(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer ")) {
            return Optional.empty();
        }
        String rawToken = header.substring("Bearer ".length()).trim();
        if (rawToken.isEmpty()) {
            return Optional.empty();
        }
        String hash = WebhookSignatureVerifier.sha256Hex(rawToken.getBytes(StandardCharsets.UTF_8));
        Optional<CliTokenEntity> tokenOpt = cliTokenRepository.findByTokenHashAndRevokedAtIsNull(hash);
        if (tokenOpt.isEmpty()) {
            return Optional.empty();
        }
        CliTokenEntity token = tokenOpt.get();
        token.setLastUsedAt(Instant.now());
        cliTokenRepository.save(token);
        return userRepository.findById(token.getUserId()).map(AuthFilter::toContext);
    }

    private Optional<AuthContext> resolveDevAuth(HttpServletRequest request) {
        if (!properties.devAuthEnabled()) {
            return Optional.empty();
        }
        String login = request.getHeader("X-Dev-User");
        if (login == null || login.isBlank()) {
            login = properties.devUserLogin();
        }
        if (login == null || login.isBlank()) {
            login = "local-dev";
        }
        String finalLogin = login;
        UserEntity user = userRepository.findByLogin(finalLogin)
                .orElseGet(() -> userRepository.save(new UserEntity(
                        UUID.randomUUID(),
                        null,
                        finalLogin,
                        finalLogin,
                        finalLogin + "@kertex.local",
                        null
                )));
        return Optional.of(toContext(user));
    }

    public static AuthContext toContext(UserEntity user) {
        return new AuthContext(
                user.getId(),
                user.getLogin(),
                user.getDisplayName(),
                user.getEmail(),
                user.getAvatarUrl()
        );
    }
}
