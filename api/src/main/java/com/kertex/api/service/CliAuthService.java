package com.kertex.api.service;

import com.kertex.api.config.AppProperties;
import com.kertex.api.domain.CliTokenEntity;
import com.kertex.api.domain.DeviceCodeEntity;
import com.kertex.api.dto.ApiDtos.CliTokenResponse;
import com.kertex.api.dto.ApiDtos.DeviceApproveRequest;
import com.kertex.api.dto.ApiDtos.DeviceCodeResponse;
import com.kertex.api.dto.ApiDtos.DeviceTokenRequest;
import com.kertex.api.dto.ApiDtos.DeviceTokenResponse;
import com.kertex.api.exception.ApiException;
import com.kertex.api.repository.CliTokenRepository;
import com.kertex.api.repository.DeviceCodeRepository;
import com.kertex.api.security.WebhookSignatureVerifier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class CliAuthService {

    private static final int DEVICE_CODE_TTL_SECONDS = 600;
    private static final String USER_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final DeviceCodeRepository deviceCodeRepository;
    private final CliTokenRepository cliTokenRepository;
    private final AppProperties properties;
    private final AccountGuardService accountGuardService;
    private final SecureRandom random = new SecureRandom();

    public CliAuthService(
            DeviceCodeRepository deviceCodeRepository,
            CliTokenRepository cliTokenRepository,
            AppProperties properties,
            AccountGuardService accountGuardService
    ) {
        this.deviceCodeRepository = deviceCodeRepository;
        this.cliTokenRepository = cliTokenRepository;
        this.properties = properties;
        this.accountGuardService = accountGuardService;
    }

    @Transactional
    public DeviceCodeResponse startDeviceFlow() {
        byte[] raw = new byte[24];
        random.nextBytes(raw);
        String deviceCode = HexFormat.of().formatHex(raw);
        String userCode = generateUserCode();
        DeviceCodeEntity entity = new DeviceCodeEntity(
                UUID.randomUUID(),
                deviceCode,
                userCode,
                Instant.now().plusSeconds(DEVICE_CODE_TTL_SECONDS)
        );
        deviceCodeRepository.save(entity);
        String verificationUri = properties.appDomain().replaceAll("/+$", "") + "/cli/approve?code=" + userCode;
        return new DeviceCodeResponse(deviceCode, userCode, verificationUri, DEVICE_CODE_TTL_SECONDS, 5);
    }

    @Transactional
    public void approveDeviceCode(UUID userId, DeviceApproveRequest req) {
        accountGuardService.requireActiveUser(userId);
        String normalized = req.userCode().trim().toUpperCase(Locale.ROOT);
        DeviceCodeEntity entity = deviceCodeRepository.findByUserCode(normalized)
                .orElseThrow(() -> ApiException.notFound("DEVICE_CODE_NOT_FOUND", "Device code not found"));
        if (entity.getExpiresAt().isBefore(Instant.now())) {
            entity.setStatus("EXPIRED");
            deviceCodeRepository.save(entity);
            throw ApiException.badRequest("DEVICE_CODE_EXPIRED", "Device code has expired");
        }
        entity.setUserId(userId);
        entity.setStatus(req.approve() ? "APPROVED" : "DENIED");
        deviceCodeRepository.save(entity);
    }

    @Transactional
    public DeviceTokenResponse exchangeDeviceToken(DeviceTokenRequest req) {
        DeviceCodeEntity entity = deviceCodeRepository.findByDeviceCode(req.deviceCode().trim())
                .orElseThrow(() -> ApiException.notFound("DEVICE_CODE_NOT_FOUND", "Device code not found"));
        if (entity.getExpiresAt().isBefore(Instant.now())) {
            return new DeviceTokenResponse("EXPIRED", null, null, null);
        }
        if ("DENIED".equals(entity.getStatus())) {
            return new DeviceTokenResponse("DENIED", null, null, null);
        }
        if ("PENDING".equals(entity.getStatus())) {
            return new DeviceTokenResponse("PENDING", null, null, null);
        }
        if ("CONSUMED".equals(entity.getStatus())) {
            throw ApiException.conflict("DEVICE_CODE_USED", "Device code has already been exchanged");
        }

        byte[] rawBytes = new byte[24];
        random.nextBytes(rawBytes);
        String rawToken = "ktx_" + HexFormat.of().formatHex(rawBytes);
        String prefix = rawToken.substring(0, 12);
        String hash = WebhookSignatureVerifier.sha256Hex(rawToken.getBytes(StandardCharsets.UTF_8));
        String tokenName = req.name() != null && !req.name().isBlank() ? req.name().trim() : "Kertex CLI";

        CliTokenEntity token = cliTokenRepository.save(
                new CliTokenEntity(UUID.randomUUID(), entity.getUserId(), tokenName, prefix, hash)
        );
        entity.setStatus("CONSUMED");
        entity.setIssuedToken(prefix);
        deviceCodeRepository.save(entity);

        return new DeviceTokenResponse("APPROVED", rawToken, token.getId(), prefix);
    }

    @Transactional(readOnly = true)
    public List<CliTokenResponse> listTokens(UUID userId) {
        return cliTokenRepository.findByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(userId).stream()
                .map(t -> new CliTokenResponse(t.getId(), t.getName(), t.getTokenPrefix(), t.getLastUsedAt(), t.getCreatedAt()))
                .toList();
    }

    @Transactional
    public void revokeToken(UUID userId, UUID tokenId) {
        accountGuardService.requireActiveUser(userId);
        CliTokenEntity token = cliTokenRepository.findByIdAndUserId(tokenId, userId)
                .orElseThrow(() -> ApiException.notFound("TOKEN_NOT_FOUND", "Token not found"));
        token.setRevokedAt(Instant.now());
        cliTokenRepository.save(token);
    }

    private String generateUserCode() {
        StringBuilder sb = new StringBuilder(9);
        for (int i = 0; i < 8; i++) {
            if (i == 4) sb.append('-');
            sb.append(USER_CODE_CHARS.charAt(random.nextInt(USER_CODE_CHARS.length())));
        }
        return sb.toString();
    }
}
