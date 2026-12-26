package com.kertex.api.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Set;

@Component
public class CsrfProtectionFilter extends OncePerRequestFilter {

    public static final String CSRF_COOKIE_NAME = "kertex_csrf";
    public static final String CSRF_HEADER_NAME = "X-CSRF-Token";
    public static final String AUTH_VIA_COOKIE_ATTR = "kertex.auth.viaCookie";

    private static final Set<String> MUTATING_METHODS = Set.of("POST", "PUT", "PATCH", "DELETE");

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!MUTATING_METHODS.contains(request.getMethod())) {
            chain.doFilter(request, response);
            return;
        }
        if (isExemptPath(request.getRequestURI()) || hasBearerHeader(request)) {
            chain.doFilter(request, response);
            return;
        }
        boolean authViaCookie = Boolean.TRUE.equals(request.getAttribute(AUTH_VIA_COOKIE_ATTR));
        if (!authViaCookie) {
            chain.doFilter(request, response);
            return;
        }

        String cookieToken = readCookie(request, CSRF_COOKIE_NAME);
        String headerToken = request.getHeader(CSRF_HEADER_NAME);
        if (!tokensMatchConstantTime(cookieToken, headerToken)) {
            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.getWriter().write("{\"code\":\"CSRF_INVALID\",\"message\":\"Missing or invalid CSRF token\"}");
            return;
        }
        chain.doFilter(request, response);
    }

    private static boolean isExemptPath(String uri) {
        if (uri == null) {
            return false;
        }
        return uri.equals("/api/webhooks/github")
                || uri.startsWith("/api/auth/github")
                || uri.equals("/api/cli/device")
                || uri.equals("/api/cli/token");
    }

    private static boolean hasBearerHeader(HttpServletRequest request) {
        String auth = request.getHeader("Authorization");
        return auth != null && auth.startsWith("Bearer ");
    }

    public static boolean tokensMatchConstantTime(String cookieToken, String headerToken) {
        if (cookieToken == null || cookieToken.isBlank() || headerToken == null || headerToken.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(
                cookieToken.getBytes(StandardCharsets.UTF_8),
                headerToken.getBytes(StandardCharsets.UTF_8)
        );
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
