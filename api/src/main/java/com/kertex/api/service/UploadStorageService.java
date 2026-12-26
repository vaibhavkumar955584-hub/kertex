package com.kertex.api.service;

import com.kertex.api.config.AppProperties;
import com.kertex.api.exception.ApiException;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.UUID;

@Service
public class UploadStorageService {

    private final Path baseDir;

    public UploadStorageService(AppProperties properties) {
        String configured = properties.uploadsDir();
        if (configured == null || configured.isBlank()) {
            configured = "./_uploads";
        }
        this.baseDir = Path.of(configured).toAbsolutePath().normalize();
    }

    public Path pathForDeployment(UUID deploymentId) {
        if (deploymentId == null) {
            throw ApiException.badRequest("INVALID_DEPLOYMENT_ID", "Deployment id is required");
        }
        return resolveSafe(deploymentId + ".zip");
    }

    public Path saveValidatedUpload(UUID deploymentId, Path validatedTempZip) {
        if (validatedTempZip == null || !Files.exists(validatedTempZip)) {
            throw ApiException.badRequest("INVALID_UPLOAD", "Validated upload archive does not exist");
        }
        Path target = pathForDeployment(deploymentId);
        try {
            Files.createDirectories(baseDir);
            Files.copy(validatedTempZip, target, StandardCopyOption.REPLACE_EXISTING);
            return target;
        } catch (IOException e) {
            throw new IllegalStateException("Failed to persist validated upload archive for " + deploymentId, e);
        }
    }

    public void deleteIfExists(UUID deploymentId) {
        try {
            Files.deleteIfExists(pathForDeployment(deploymentId));
        } catch (IOException ignored) {
            // best-effort cleanup
        }
    }

    public Path resolveSafe(String fileName) {
        if (fileName == null || fileName.isBlank()) {
            throw ApiException.badRequest("INVALID_UPLOAD_PATH", "Upload file name cannot be blank");
        }
        if (fileName.contains("..") || fileName.contains("/") || fileName.contains("\\") || fileName.indexOf('\0') >= 0) {
            throw ApiException.badRequest("INVALID_UPLOAD_PATH", "Upload file name contains invalid path characters");
        }
        Path resolved = baseDir.resolve(fileName).normalize();
        if (!resolved.startsWith(baseDir)) {
            throw ApiException.badRequest("INVALID_UPLOAD_PATH", "Upload path escapes uploads directory");
        }
        return resolved;
    }

    public Path getBaseDir() {
        return baseDir;
    }
}
