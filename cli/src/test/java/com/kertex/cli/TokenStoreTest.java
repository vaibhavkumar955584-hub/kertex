package com.kertex.cli;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class TokenStoreTest {

    @TempDir
    Path tempDir;

    @Test
    void envVarOverridesSavedTokenFile() throws IOException {
        Path tokenFile = tempDir.resolve(".kertex/token");
        TokenStore store = new TokenStore(tokenFile, key -> Map.of(TokenStore.ENV_TOKEN, "ktx_env_token").get(key));
        store.saveToken("ktx_file_token");

        assertTrue(store.isUsingEnvToken());
        assertEquals(Optional.of("ktx_env_token"), store.getToken());
        assertFalse(store.clearIfUnauthorized(401), "Should not delete saved token when env var is active");
        assertTrue(Files.exists(tokenFile));
    }

    @Test
    void savesReadsAndClearsFileToken() throws IOException {
        Path tokenFile = tempDir.resolve(".kertex/token");
        TokenStore store = new TokenStore(tokenFile, key -> null);

        assertEquals(Optional.empty(), store.getToken());
        store.saveToken("ktx_saved_123");
        assertEquals(Optional.of("ktx_saved_123"), store.getToken());

        assertFalse(store.clearIfUnauthorized(500));
        assertTrue(Files.exists(tokenFile));

        assertTrue(store.clearIfUnauthorized(401));
        assertFalse(Files.exists(tokenFile));
        assertEquals(Optional.empty(), store.getToken());
    }
}
