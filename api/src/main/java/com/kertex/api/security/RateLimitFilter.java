package com.kertex.api.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;

@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private static final Pattern DEPLOY_TRIGGER_PATH = Pattern.compile("^/api/projects/[^/]+/deployments(/upload)?$");

    private final int maxRequests;
    private final long windowSeconds;
    private final ConcurrentHashMap<String, WindowCounter> counters = new ConcurrentHashMap<>();

    public RateLimitFilter(
            @Value("${kertex.rate-limit.max-requests:30}") int maxRequests,
            @Value("${kertex.rate-limit.window-seconds:60}") long windowSeconds
    ) {
        this.maxRequests = maxRequests;
        this.windowSeconds = windowSeconds;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String bucket = resolveBucket(request.getMethod(), request.getRequestURI());
        if (bucket == null) {
            chain.doFilter(request, response);
            return;
        }

        String callerKey = resolveCallerKey(request);
        String key = bucket + ":" + callerKey;
        long nowEpoch = Instant.now().getEpochSecond();

        WindowCounter counter = counters.compute(key, (k, existing) -> {
            if (existing == null || nowEpoch - existing.windowStart >= windowSeconds) {
                return new WindowCounter(nowEpoch, new AtomicInteger(1));
            }
            existing.count.incrementAndGet();
            return existing;
        });

        if (counter.count.get() > maxRequests) {
            long retryAfter = Math.max(1, windowSeconds - (nowEpoch - counter.windowStart));
            response.setStatus(429);
            response.setHeader("Retry-After", String.valueOf(retryAfter));
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.getWriter().write(
                    "{\"code\":\"RATE_LIMIT_EXCEEDED\",\"message\":\"Too many requests. Please retry later.\"}");
            return;
        }
        chain.doFilter(request, response);
    }

    private static String resolveBucket(String method, String uri) {
        if (uri == null) {
            return null;
        }
        if (uri.startsWith("/api/auth/")) {
            return "auth";
        }
        if ("POST".equals(method) && uri.equals("/api/cli/device")) {
            return "cli-device";
        }
        if ("POST".equals(method) && uri.equals("/api/cli/token")) {
            return "cli-token";
        }
        if ("POST".equals(method) && DEPLOY_TRIGGER_PATH.matcher(uri).matches()) {
            return "deploy";
        }
        return null;
    }

    private static String resolveCallerKey(HttpServletRequest request) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthContext ctx) {
            return "u:" + ctx.userId();
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return "ip:" + forwarded.split(",")[0].trim();
        }
        String remote = request.getRemoteAddr();
        return "ip:" + (remote == null ? "unknown" : remote);
    }

    public void reset() {
        counters.clear();
    }

    private record WindowCounter(long windowStart, AtomicInteger count) {}
}
