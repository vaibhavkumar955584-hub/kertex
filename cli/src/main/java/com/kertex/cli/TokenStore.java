package com.kertex.cli;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;

public class TokenStore {

    public static final String ENV_TOKEN = "KERTEX_TOKEN";
    private static final Set<PosixFilePermission> OWNER_ONLY_FILE = PosixFilePermissions.fromString("rw-------");
    private static final Set<PosixFilePermission> OWNER_ONLY_DIR = PosixFilePermissions.fromString("rwx------");

    private final Path tokenFile;
    private final Function<String, String> envLookup;

    public TokenStore() {
        this(defaultTokenPath(), System::getenv);
    }

    public TokenStore(Path tokenFile, Function<String, String> envLookup) {
        this.tokenFile = tokenFile;
        this.envLookup = envLookup;
    }

    public static Path defaultTokenPath() {
        String home = System.getProperty("user.home", ".");
        return Path.of(home, ".kertex", "token");
    }

    public Path tokenFile() {
        return tokenFile;
    }

    public Optional<String> getToken() {
        String env = envLookup.apply(ENV_TOKEN);
        if (env != null && !env.isBlank()) {
            return Optional.of(env.trim());
        }
        if (!Files.isRegularFile(tokenFile)) {
            return Optional.empty();
        }
        try {
            String value = Files.readString(tokenFile, StandardCharsets.UTF_8).trim();
            return value.isEmpty() ? Optional.empty() : Optional.of(value);
        } catch (IOException e) {
            return Optional.empty();
        }
    }

    public boolean isUsingEnvToken() {
        String env = envLookup.apply(ENV_TOKEN);
        return env != null && !env.isBlank();
    }

    public void saveToken(String token) throws IOException {
        if (token == null || token.isBlank()) {
            throw new IllegalArgumentException("Token must not be blank");
        }
        Path parent = tokenFile.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
            trySetPosixPermissions(parent, OWNER_ONLY_DIR);
        }
        Files.writeString(tokenFile, token.trim() + System.lineSeparator(), StandardCharsets.UTF_8);
        trySetPosixPermissions(tokenFile, OWNER_ONLY_FILE);
    }

    public boolean clearToken() {
        try {
            return Files.deleteIfExists(tokenFile);
        } catch (IOException e) {
            return false;
        }
    }

    public boolean clearIfUnauthorized(int statusCode) {
        if (statusCode == 401 && !isUsingEnvToken()) {
            return clearToken();
        }
        return false;
    }

    private static void trySetPosixPermissions(Path path, Set<PosixFilePermission> permissions) {
        try {
            if (path.getFileSystem().supportedFileAttributeViews().contains("posix")) {
                Files.setPosixFilePermissions(path, permissions);
            }
        } catch (UnsupportedOperationException | IOException ignored) {
            // Windows / non-POSIX filesystems
        }
    }
}
