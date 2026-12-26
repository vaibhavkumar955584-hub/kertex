package com.kertex.api.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kertex.api.domain.BuildLogEntity;
import com.kertex.api.domain.DeploymentEntity;
import com.kertex.api.domain.ProjectCurrentEntity;
import com.kertex.api.domain.ProjectEntity;
import com.kertex.api.dto.ApiDtos.ApplyFixAndRetryRequest;
import com.kertex.api.dto.ApiDtos.CliUploadResponse;
import com.kertex.api.dto.ApiDtos.DeploymentResponse;
import com.kertex.api.dto.ApiDtos.TriggerDeploymentRequest;
import com.kertex.api.exception.ApiException;
import com.kertex.api.queue.BuildQueuePublisher;
import com.kertex.api.repository.BuildLogRepository;
import com.kertex.api.repository.DeploymentRepository;
import com.kertex.api.repository.ProjectCurrentRepository;
import com.kertex.api.repository.ProjectRepository;
import com.kertex.api.security.SafeZipValidator;
import com.kertex.common.DeploymentComparator;
import com.kertex.common.DeploymentComparison;
import com.kertex.common.DeploymentStatus;
import com.kertex.common.ErrorDiagnosis;
import com.kertex.common.ErrorExplainer;
import com.kertex.common.ErrorPromptExporter;
import com.kertex.common.PreDeployWarning;
import com.kertex.common.QueueContract;
import com.kertex.common.ReadinessScore;
import com.kertex.common.ReadinessScorer;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class DeploymentService {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final DeploymentRepository deploymentRepository;
    private final ProjectRepository projectRepository;
    private final ProjectCurrentRepository projectCurrentRepository;
    private final BuildLogRepository buildLogRepository;
    private final ProjectService projectService;
    private final AccountGuardService accountGuardService;
    private final BuildQueuePublisher queuePublisher;
    private final UploadStorageService uploadStorageService;
    private final SafeZipValidator zipValidator = new SafeZipValidator();

    public DeploymentService(
            DeploymentRepository deploymentRepository,
            ProjectRepository projectRepository,
            ProjectCurrentRepository projectCurrentRepository,
            BuildLogRepository buildLogRepository,
            ProjectService projectService,
            AccountGuardService accountGuardService,
            BuildQueuePublisher queuePublisher,
            UploadStorageService uploadStorageService
    ) {
        this.deploymentRepository = deploymentRepository;
        this.projectRepository = projectRepository;
        this.projectCurrentRepository = projectCurrentRepository;
        this.buildLogRepository = buildLogRepository;
        this.projectService = projectService;
        this.accountGuardService = accountGuardService;
        this.queuePublisher = queuePublisher;
        this.uploadStorageService = uploadStorageService;
    }

    @Transactional(readOnly = true)
    public List<DeploymentResponse> listDeployments(UUID userId, UUID projectId) {
        ProjectEntity project = projectService.requireOwnedProject(userId, projectId);
        Optional<ProjectCurrentEntity> current = projectCurrentRepository.findById(project.getId());
        return deploymentRepository.findByProjectIdOrderBySeqDesc(project.getId()).stream()
                .map(d -> toResponse(project, d, current.orElse(null), false))
                .toList();
    }

    @Transactional(readOnly = true)
    public DeploymentResponse getDeployment(UUID userId, UUID deploymentId) {
        OwnedDeployment owned = requireOwnedDeployment(userId, deploymentId);
        ProjectCurrentEntity current = projectCurrentRepository.findById(owned.project().getId()).orElse(null);
        return toResponse(owned.project(), owned.deployment(), current, true);
    }

    @Transactional
    public DeploymentResponse triggerDeployment(UUID userId, UUID projectId, TriggerDeploymentRequest req) {
        accountGuardService.requireActiveUser(userId);
        ProjectEntity project = projectService.requireOwnedProject(userId, projectId);
        accountGuardService.requireConcurrencySlot(userId);
        String branch = req != null && req.branch() != null && !req.branch().isBlank()
                ? req.branch().trim()
                : project.getDefaultBranch();
        String sha = req != null ? req.commitSha() : null;
        String msg = req != null ? req.commitMessage() : null;
        DeploymentEntity created = createQueuedDeployment(project, "MANUAL", branch, sha, msg);
        queuePublisher.publish(new QueueContract.BuildJobMessage(
                created.getId().toString(),
                project.getId().toString(),
                project.getSlug(),
                created.getSeq(),
                QueueContract.SourceType.GIT,
                project.getRepoUrl(),
                created.getBranch(),
                created.getCommitSha(),
                null,
                project.getRootDir(),
                project.getBuildCmd(),
                project.getOutputDir(),
                project.getNodeVersion(),
                1
        ));
        ProjectCurrentEntity current = projectCurrentRepository.findById(project.getId()).orElse(null);
        return toResponse(project, created, current, false);
    }

    @Transactional
    public CliUploadResponse uploadCliDeployment(
            UUID userId,
            UUID projectId,
            MultipartFile file,
            String branch,
            String commitSha,
            String commitMessage
    ) {
        accountGuardService.requireActiveUser(userId);
        ProjectEntity project = projectService.requireOwnedProject(userId, projectId);
        accountGuardService.requireConcurrencySlot(userId);

        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("EMPTY_UPLOAD", "Uploaded zip archive is empty");
        }

        Path tempZip = null;
        DeploymentEntity created;
        Path persistedZip;
        try {
            tempZip = Files.createTempFile("kertex-cli-upload-", ".zip");
            file.transferTo(tempZip);
            zipValidator.validate(tempZip);
            created = createQueuedDeployment(
                    project,
                    "cli",
                    branch != null && !branch.isBlank() ? branch.trim() : project.getDefaultBranch(),
                    commitSha,
                    commitMessage
            );
            persistedZip = uploadStorageService.saveValidatedUpload(created.getId(), tempZip);
        } catch (ApiException e) {
            throw e;
        } catch (IOException e) {
            throw ApiException.badRequest("UPLOAD_FAILED", "Failed to store uploaded archive for validation");
        } finally {
            if (tempZip != null) {
                try {
                    Files.deleteIfExists(tempZip);
                } catch (IOException ignored) {
                    // best-effort temp cleanup
                }
            }
        }

        queuePublisher.publish(new QueueContract.BuildJobMessage(
                created.getId().toString(),
                project.getId().toString(),
                project.getSlug(),
                created.getSeq(),
                QueueContract.SourceType.UPLOAD,
                null,
                created.getBranch(),
                created.getCommitSha(),
                persistedZip.toString(),
                project.getRootDir(),
                project.getBuildCmd(),
                project.getOutputDir(),
                project.getNodeVersion(),
                1
        ));
        return new CliUploadResponse(
                created.getId(),
                project.getId(),
                project.getSlug(),
                created.getStatus(),
                created.getPreviewUrl()
        );
    }

    @Transactional
    public DeploymentEntity createQueuedDeployment(
            ProjectEntity project,
            String triggerSource,
            String branch,
            String commitSha,
            String commitMessage
    ) {
        long nextSeq = deploymentRepository.findMaxSeqByProjectId(project.getId()) + 1;
        DeploymentEntity deployment = new DeploymentEntity();
        deployment.setId(UUID.randomUUID());
        deployment.setProjectId(project.getId());
        deployment.setSeq(nextSeq);
        deployment.setStatus(DeploymentStatus.QUEUED);
        deployment.setTriggerSource(triggerSource);
        deployment.setBranch(branch != null && !branch.isBlank() ? branch : project.getDefaultBranch());
        deployment.setCommitSha(commitSha);
        deployment.setCommitMessage(commitMessage);
        deployment.setPreviewUrl(projectService.buildLiveUrl(project.getSlug()));
        deployment.setCreatedAt(Instant.now());
        return deploymentRepository.save(deployment);
    }

    @Transactional
    public DeploymentResponse cancelDeployment(UUID userId, UUID deploymentId) {
        accountGuardService.requireActiveUser(userId);
        OwnedDeployment owned = requireOwnedDeployment(userId, deploymentId);
        DeploymentEntity d = owned.deployment();
        if (d.getStatus() != DeploymentStatus.QUEUED && d.getStatus() != DeploymentStatus.BUILDING) {
            throw ApiException.conflict("CANNOT_CANCEL",
                    "Cannot cancel deployment in status " + d.getStatus());
        }
        d.setStatus(DeploymentStatus.CANCELLED);
        d.setFinishedAt(Instant.now());
        if (d.getStartedAt() != null) {
            d.setDurationMs(Math.max(0, d.getFinishedAt().toEpochMilli() - d.getStartedAt().toEpochMilli()));
        }
        d = deploymentRepository.save(d);
        ProjectCurrentEntity current = projectCurrentRepository.findById(owned.project().getId()).orElse(null);
        return toResponse(owned.project(), d, current, false);
    }

    /**
     * Rolls back a project to a previous READY deployment and pins project_current.pinned = true
     * so subsequent async builds do not silently overwrite the rollback until explicitly unpinned/deployed.
     */
    @Transactional
    public DeploymentResponse rollbackToDeployment(UUID userId, UUID deploymentId) {
        accountGuardService.requireActiveUser(userId);
        OwnedDeployment owned = requireOwnedDeployment(userId, deploymentId);
        DeploymentEntity target = owned.deployment();
        ProjectEntity project = owned.project();
        if (target.getStatus() != DeploymentStatus.READY) {
            throw ApiException.conflict("CANNOT_ROLLBACK",
                    "Can only roll back to a READY deployment (current status: " + target.getStatus() + ")");
        }

        ProjectCurrentEntity current = projectCurrentRepository.findById(project.getId())
                .orElseGet(() -> new ProjectCurrentEntity(project.getId(), target.getId(), target.getSeq(), true));
        current.setDeploymentId(target.getId());
        current.setSeq(target.getSeq());
        current.setPinned(true);
        current.setUpdatedAt(Instant.now());
        current = projectCurrentRepository.save(current);

        return toResponse(project, target, current, false);
    }

    @Transactional
    public DeploymentResponse applyFixAndRetry(UUID userId, UUID deploymentId, ApplyFixAndRetryRequest req) {
        accountGuardService.requireActiveUser(userId);
        OwnedDeployment owned = requireOwnedDeployment(userId, deploymentId);
        accountGuardService.requireConcurrencySlot(userId);

        if (req == null || req.settingKey() == null || req.settingKey().isBlank()) {
            throw ApiException.badRequest("INVALID_FIX_SETTING", "settingKey is required");
        }
        String key = req.settingKey().trim().toLowerCase();
        String value = req.suggestedValue() == null ? "" : req.suggestedValue().trim();
        ProjectEntity project = owned.project();

        switch (key) {
            case "output_dir" -> {
                validateSafeRelativePath(key, value);
                project.setOutputDir(value);
            }
            case "root_dir" -> {
                validateSafeRelativePath(key, value);
                project.setRootDir(value);
            }
            case "build_cmd" -> project.setBuildCmd(value.isEmpty() ? null : value);
            case "node_version" -> {
                if (value.isEmpty() || !value.matches("^[0-9]+(\\.[0-9]+)*$")) {
                    throw ApiException.badRequest("INVALID_FIX_SETTING",
                            "node_version must be a numeric version (e.g. 20 or 20.11.0)");
                }
                project.setNodeVersion(value);
            }
            default -> throw ApiException.badRequest("INVALID_FIX_SETTING",
                    "Unsupported settingKey: " + req.settingKey());
        }

        project.setUpdatedAt(Instant.now());
        project = projectRepository.save(project);

        DeploymentEntity source = owned.deployment();
        DeploymentEntity created = createQueuedDeployment(
                project,
                "FIX_RETRY",
                source.getBranch(),
                source.getCommitSha(),
                "Fix " + key + " -> " + (value.isEmpty() ? "(default)" : value)
        );
        queuePublisher.publish(new QueueContract.BuildJobMessage(
                created.getId().toString(),
                project.getId().toString(),
                project.getSlug(),
                created.getSeq(),
                QueueContract.SourceType.GIT,
                project.getRepoUrl(),
                created.getBranch(),
                created.getCommitSha(),
                null,
                project.getRootDir(),
                project.getBuildCmd(),
                project.getOutputDir(),
                project.getNodeVersion(),
                1
        ));
        ProjectCurrentEntity current = projectCurrentRepository.findById(project.getId()).orElse(null);
        return toResponse(project, created, current, false);
    }

    @Transactional(readOnly = true)
    public ReadinessScore getReadiness(UUID userId, UUID deploymentId) {
        OwnedDeployment owned = requireOwnedDeployment(userId, deploymentId);
        ProjectEntity project = owned.project();
        DeploymentEntity d = owned.deployment();
        List<PreDeployWarning> warnings = parseWarnings(d.getWarningsJson());
        ErrorDiagnosis diagnosis = null;
        if (d.getStatus() == DeploymentStatus.FAILED || d.getStatus() == DeploymentStatus.TIMED_OUT) {
            diagnosis = ErrorExplainer.explain(d.getErrorCode(), loadCombinedLog(d.getId()), project.getOutputDir());
        }
        boolean hasLockfile = warnings.stream()
                .noneMatch(w -> w != null && "MISSING_LOCKFILE".equalsIgnoreCase(w.code()));
        return ReadinessScorer.score(warnings, diagnosis, project.isAutoDeploy(), hasLockfile);
    }

    @Transactional(readOnly = true)
    public DeploymentComparison compareDeployment(UUID userId, UUID deploymentId) {
        OwnedDeployment owned = requireOwnedDeployment(userId, deploymentId);
        ProjectEntity project = owned.project();
        DeploymentEntity current = owned.deployment();

        DeploymentEntity lastReady = deploymentRepository.findByProjectIdOrderBySeqDesc(project.getId()).stream()
                .filter(d -> d.getSeq() < current.getSeq() && d.getStatus() == DeploymentStatus.READY)
                .findFirst()
                .orElse(null);

        DeploymentComparison.Snapshot currentSnap = toSnapshot(project, current);
        DeploymentComparison.Snapshot lastReadySnap = lastReady == null ? null : toSnapshot(project, lastReady);
        return DeploymentComparator.compare(currentSnap, lastReadySnap);
    }

    private DeploymentComparison.Snapshot toSnapshot(ProjectEntity project, DeploymentEntity d) {
        return new DeploymentComparison.Snapshot(
                d.getId().toString(),
                d.getSeq(),
                d.getCommitSha(),
                d.getBranch(),
                project.getFramework(),
                project.getRootDir(),
                project.getBuildCmd(),
                project.getOutputDir(),
                project.getNodeVersion(),
                d.getErrorCode(),
                d.getDurationMs(),
                parseWarnings(d.getWarningsJson())
        );
    }

    private static void validateSafeRelativePath(String key, String value) {
        if (value == null || value.isBlank()) {
            throw ApiException.badRequest("INVALID_FIX_SETTING", key + " cannot be blank");
        }
        if (value.indexOf('\0') >= 0 || value.startsWith("/") || value.startsWith("\\")) {
            throw ApiException.badRequest("INVALID_FIX_SETTING", key + " must be a relative path");
        }
        String normalized = value.replace('\\', '/');
        for (String part : normalized.split("/")) {
            if ("..".equals(part)) {
                throw ApiException.badRequest("INVALID_FIX_SETTING", key + " must not contain '..'");
            }
        }
    }

    @Transactional(readOnly = true)
    public List<BuildLogEntity> getLogs(UUID userId, UUID deploymentId) {
        requireOwnedDeployment(userId, deploymentId);
        return buildLogRepository.findByDeploymentIdOrderByLineNumberAsc(deploymentId);
    }

    @Transactional(readOnly = true)
    public String exportErrorReport(UUID userId, UUID deploymentId, String format) {
        OwnedDeployment owned = requireOwnedDeployment(userId, deploymentId);
        ProjectEntity project = owned.project();
        DeploymentEntity deployment = owned.deployment();

        String rawLog = loadCombinedLog(deployment.getId());
        ErrorDiagnosis diagnosis = ErrorExplainer.explain(deployment.getErrorCode(), rawLog, project.getOutputDir());
        List<PreDeployWarning> warnings = parseWarnings(deployment.getWarningsJson());
        Map<String, String> secretsToMask = projectService.decryptEnvVarsForInternalUse(project.getId());

        ErrorPromptExporter.Context ctx = new ErrorPromptExporter.Context(
                project.getSlug(),
                deployment.getBranch(),
                deployment.getCommitSha(),
                project.getFramework(),
                project.getPackageManager(),
                project.getRootDir(),
                project.getBuildCmd(),
                project.getOutputDir(),
                project.getNodeVersion(),
                diagnosis,
                rawLog,
                warnings,
                secretsToMask
        );

        String normalized = format == null ? "md" : format.trim().toLowerCase();
        return switch (normalized) {
            case "json" -> ErrorPromptExporter.toJson(ctx);
            case "md", "markdown" -> ErrorPromptExporter.toMarkdownPrompt(ctx);
            default -> throw ApiException.badRequest("INVALID_FORMAT", "format must be 'md' or 'json'");
        };
    }

    public OwnedDeployment requireOwnedDeployment(UUID userId, UUID deploymentId) {
        DeploymentEntity deployment = deploymentRepository.findById(deploymentId)
                .orElseThrow(() -> ApiException.notFound("DEPLOYMENT_NOT_FOUND", "Deployment not found"));
        ProjectEntity project = projectRepository.findByIdAndUserId(deployment.getProjectId(), userId)
                .orElseThrow(() -> ApiException.notFound("DEPLOYMENT_NOT_FOUND", "Deployment not found"));
        return new OwnedDeployment(project, deployment);
    }

    private String loadCombinedLog(UUID deploymentId) {
        return buildLogRepository.findByDeploymentIdOrderByLineNumberAsc(deploymentId).stream()
                .map(BuildLogEntity::getMessage)
                .collect(Collectors.joining("\n"));
    }

    private List<PreDeployWarning> parseWarnings(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            return MAPPER.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private DeploymentResponse toResponse(
            ProjectEntity project,
            DeploymentEntity d,
            ProjectCurrentEntity current,
            boolean includeDiagnosis
    ) {
        ErrorDiagnosis diagnosis = null;
        if (includeDiagnosis && (d.getStatus() == DeploymentStatus.FAILED || d.getStatus() == DeploymentStatus.TIMED_OUT)) {
            diagnosis = ErrorExplainer.explain(d.getErrorCode(), loadCombinedLog(d.getId()), project.getOutputDir());
        }
        boolean isCurrent = current != null && d.getId().equals(current.getDeploymentId());
        boolean isPinned = isCurrent && current.isPinned();
        return new DeploymentResponse(
                d.getId(),
                d.getProjectId(),
                project.getSlug(),
                d.getSeq(),
                d.getStatus(),
                d.getTriggerSource(),
                d.getBranch(),
                d.getCommitSha(),
                d.getCommitMessage(),
                d.getErrorCode(),
                diagnosis,
                parseWarnings(d.getWarningsJson()),
                d.getPreviewUrl(),
                d.getDurationMs(),
                isCurrent,
                isPinned,
                d.getCreatedAt(),
                d.getStartedAt(),
                d.getFinishedAt()
        );
    }

    public record OwnedDeployment(ProjectEntity project, DeploymentEntity deployment) {}
}
