package com.kertex.api.security;

import java.util.UUID;

public record AuthContext(
        UUID userId,
        String login,
        String displayName,
        String email,
        String avatarUrl
) {}
