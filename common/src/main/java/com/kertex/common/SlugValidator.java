package com.kertex.common;

import java.util.Set;
import java.util.regex.Pattern;

public final class SlugValidator {
    private static final Pattern SLUG_PATTERN = Pattern.compile("^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$");

    private static final Set<String> RESERVED_SLUGS = Set.of(
            "www", "api", "app", "admin", "auth", "login", "dashboard",
            "docs", "status", "static", "assets", "cdn", "mail", "ftp",
            "webhooks", "webhook", "health", "metrics", "internal", "root",
            "_releases", "releases", "sites", "kertex", "kestrel"
    );

    private SlugValidator() {}

    public static boolean isValid(String slug) {
        if (slug == null || slug.isBlank()) {
            return false;
        }
        if (RESERVED_SLUGS.contains(slug)) {
            return false;
        }
        return SLUG_PATTERN.matcher(slug).matches();
    }

    public static String requireValid(String slug) {
        if (slug == null || slug.isBlank()) {
            throw new IllegalArgumentException("Project slug cannot be blank.");
        }
        if (RESERVED_SLUGS.contains(slug)) {
            throw new IllegalArgumentException("Slug '" + slug + "' is reserved.");
        }
        if (!SLUG_PATTERN.matcher(slug).matches()) {
            throw new IllegalArgumentException(
                    "Slug '" + slug + "' must use lowercase letters, numbers, and hyphens only (1-63 chars).");
        }
        return slug;
    }

    public static boolean isReserved(String slug) {
        return slug != null && RESERVED_SLUGS.contains(slug);
    }
}
