package com.kertex.api.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "kertex")
public record AppProperties(
        String appDomain,
        String sitesDomain,
        String encryptionKey,
        String githubWebhookSecret,
        boolean devAuthEnabled,
        String devUserLogin,
        String devUserEmail,
        boolean inviteOnly,
        String queueMode,
        String uploadsDir,
        String githubAppId,
        String githubClientId,
        String githubClientSecret,
        String githubPrivateKeyPath,
        String githubCallbackUrl,
        String sessionSecret
) {}
