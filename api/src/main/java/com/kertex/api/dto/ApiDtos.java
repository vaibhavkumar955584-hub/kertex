package com.kertex.api.dto;

import com.kertex.common.DeploymentStatus;
import com.kertex.common.ErrorDiagnosis;
import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import com.kertex.common.PreDeployWarning;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class ApiDtos {

    private ApiDtos() {}

    public record UserResponse(
            UUID id,
            String login,
            String displayName,
            String email,
            String avatarUrl
    ) {}

    public record RepoResponse(
            String fullName,
            String name,
            String defaultBranch,
            String cloneUrl,
            boolean isPrivate
    ) {}

    public record CreateProjectRequest(
            @NotBlank(message = "Project name is required")
            @Size(max = 120)
            String name,
            @NotBlank(message = "Project slug is required")
            @Size(max = 63)
            String slug,
            @NotBlank(message = "Repository full name is required")
            String repoFullName,
            String repoUrl,
            String defaultBranch,
            FrameworkType framework,
            PackageManager packageManager,
            String rootDir,
            String buildCmd,
            String outputDir,
            String nodeVersion,
            Boolean autoDeploy,
            Map<String, String> envVars
    ) {}

    public record UpdateProjectRequest(
            @Size(max = 120)
            String name,
            String defaultBranch,
            FrameworkType framework,
            PackageManager packageManager,
            String rootDir,
            String buildCmd,
            String outputDir,
            String nodeVersion,
            Boolean autoDeploy
    ) {}

    public record ProjectResponse(
            UUID id,
            String name,
            String slug,
            String repoFullName,
            String repoUrl,
            String defaultBranch,
            FrameworkType framework,
            PackageManager packageManager,
            String rootDir,
            String buildCmd,
            String outputDir,
            String nodeVersion,
            boolean autoDeploy,
            String liveUrl,
            UUID currentDeploymentId,
            boolean pinned,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record EnvVarEntry(
            String key,
            boolean isSet,
            String maskedValue,
            Instant updatedAt
    ) {}

    public record PutEnvVarsRequest(
            Map<String, String> variables
    ) {}

    public record TriggerDeploymentRequest(
            String branch,
            String commitSha,
            String commitMessage
    ) {}

    public record DeploymentResponse(
            UUID id,
            UUID projectId,
            String projectSlug,
            long seq,
            DeploymentStatus status,
            String triggerSource,
            String branch,
            String commitSha,
            String commitMessage,
            String errorCode,
            ErrorDiagnosis diagnosis,
            List<PreDeployWarning> warnings,
            String previewUrl,
            Long durationMs,
            boolean isCurrent,
            boolean isPinned,
            Instant createdAt,
            Instant startedAt,
            Instant finishedAt
    ) {}

    public record BuildLogLineResponse(
            int lineNumber,
            String stream,
            String message,
            Instant createdAt
    ) {}

    public record WebhookResultResponse(
            String deliveryId,
            String outcome,
            int deploymentsTriggered
    ) {}

    public record DeviceCodeResponse(
            String deviceCode,
            String userCode,
            String verificationUri,
            int expiresInSeconds,
            int intervalSeconds
    ) {}

    public record DeviceTokenRequest(
            @NotBlank(message = "deviceCode is required")
            String deviceCode,
            String name
    ) {}

    public record DeviceTokenResponse(
            String status,
            String token,
            UUID tokenId,
            String tokenPrefix
    ) {}

    public record DeviceApproveRequest(
            @NotBlank(message = "userCode is required")
            String userCode,
            boolean approve
    ) {}

    public record CliTokenResponse(
            UUID id,
            String name,
            String tokenPrefix,
            Instant lastUsedAt,
            Instant createdAt
    ) {}

    public record CliUploadResponse(
            UUID deploymentId,
            UUID projectId,
            String slug,
            DeploymentStatus status,
            String previewUrl
    ) {}

    public record ApplyFixAndRetryRequest(
            @NotBlank(message = "settingKey is required")
            String settingKey,
            String suggestedValue
    ) {}

    public record VerifyDeploymentRequest(
            com.kertex.common.BrowserCheckResult.Status status,
            List<String> blockingErrors,
            List<String> warnings,
            Long durationMs,
            String checkedAt,
            String summary
    ) {}

    public record PromoteDeploymentResponse(
            com.kertex.common.PromotionGate.PromotionDecision decision,
            DeploymentResponse deployment
    ) {}
}
