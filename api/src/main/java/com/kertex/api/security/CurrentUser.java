package com.kertex.api.security;

import com.kertex.api.exception.ApiException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.UUID;

public final class CurrentUser {

    private CurrentUser() {}

    public static AuthContext require() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof AuthContext ctx)) {
            throw ApiException.unauthorized("UNAUTHORIZED", "Authentication required");
        }
        return ctx;
    }

    public static UUID requireId() {
        return require().userId();
    }
}
