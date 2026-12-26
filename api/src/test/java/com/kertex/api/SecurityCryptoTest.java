package com.kertex.api;

import com.kertex.api.config.AppProperties;
import com.kertex.api.security.AesGcmCryptoService;
import com.kertex.api.security.WebhookSignatureVerifier;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SecurityCryptoTest {

    private static final String TEST_KEY = Base64.getEncoder()
            .encodeToString("0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8));

    private AppProperties props(String key, String webhookSecret) {
        return new AppProperties(
                "http://localhost:3000",
                "localhost:8088",
                key,
                webhookSecret,
                true,
                "dev",
                "dev@kertex.local",
                false,
                "memory",
                "./target/test-uploads",
                "",
                "",
                "",
                "",
                "http://localhost:8080/api/auth/github/callback",
                "test-session-secret"
        );
    }

    @Test
    void aesGcmRoundTripsAndUsesUniqueIv() {
        AesGcmCryptoService crypto = new AesGcmCryptoService(props(TEST_KEY, "s"));
        AesGcmCryptoService.EncryptedPayload first = crypto.encrypt("super-secret-value");
        AesGcmCryptoService.EncryptedPayload second = crypto.encrypt("super-secret-value");

        assertNotEquals(first.ivBase64(), second.ivBase64());
        assertNotEquals(first.ciphertextBase64(), second.ciphertextBase64());
        assertEquals("super-secret-value", crypto.decrypt(first.ciphertextBase64(), first.ivBase64()));
        assertEquals("super-secret-value", crypto.decrypt(second.ciphertextBase64(), second.ivBase64()));
    }

    @Test
    void aesGcmRejectsTamperedCiphertextAndInvalidKey() {
        AesGcmCryptoService crypto = new AesGcmCryptoService(props(TEST_KEY, "s"));
        AesGcmCryptoService.EncryptedPayload payload = crypto.encrypt("api-token-123");
        byte[] raw = Base64.getDecoder().decode(payload.ciphertextBase64());
        raw[0] ^= 0x01;
        String tampered = Base64.getEncoder().encodeToString(raw);

        assertThrows(IllegalStateException.class, () -> crypto.decrypt(tampered, payload.ivBase64()));
        assertThrows(IllegalArgumentException.class, () -> new AesGcmCryptoService(props(
                Base64.getEncoder().encodeToString("short".getBytes(StandardCharsets.UTF_8)), "s"
        )));
    }

    @Test
    void webhookHmacVerifiesRawBodyAndRejectsInvalidSignatures() {
        String secret = "whsec_test_12345";
        WebhookSignatureVerifier verifier = new WebhookSignatureVerifier(props(TEST_KEY, secret));
        byte[] body = "{\"ref\":\"refs/heads/main\"}".getBytes(StandardCharsets.UTF_8);
        String validSig = WebhookSignatureVerifier.signForSecret(body, secret);

        assertTrue(verifier.verify(body, validSig));
        assertFalse(verifier.verify(body, WebhookSignatureVerifier.signForSecret(body, "wrong")));
        assertFalse(verifier.verify("{\"ref\":\"refs/heads/dev\"}".getBytes(StandardCharsets.UTF_8), validSig));
        assertFalse(verifier.verify(body, "sha1=deadbeef"));
        assertFalse(verifier.verify(body, null));
    }
}
