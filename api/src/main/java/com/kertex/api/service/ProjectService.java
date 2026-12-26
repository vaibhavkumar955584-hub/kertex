package com.kertex.api.service;

import com.kertex.api.config.AppProperties;
import com.kertex.api.domain.EnvVarEntity;
import com.kertex.api.domain.ProjectCurrentEntity;
import com.kertex.api.domain.ProjectEntity;
import com.kertex.api.dto.ApiDtos.CreateProjectRequest;
import com.kertex.api.dto.ApiDtos.EnvVarEntry;
import com.kertex.api.dto.ApiDtos.ProjectResponse;
import com.kertex.api.dto.ApiDtos.UpdateProjectRequest;
import com.kertex.api.exception.ApiException;
import com.kertex.api.repository.EnvVarRepository;
import com.kertex.api.repository.ProjectCurrentRepository;
import com.kertex.api.repository.ProjectRepository;
import com.kertex.api.security.AesGcmCryptoService;
import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import com.kertex.common.SlugValidator;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Service
public class ProjectService {

    public static final String MASKED_VALUE = "••••••••";

    private final ProjectRepository projectRepository;
    private final ProjectCurrentRepository projectCurrentRepository;
    private final EnvVarRepository envVarRepository;
    private final AesGcmCryptoService cryptoService;
    private final AppProperties properties;
    private final AccountGuardService accountGuardService;

    public ProjectService(
            ProjectRepository projectRepository,
            ProjectCurrentRepository projectCurrentRepository,
            EnvVarRepository envVarRepository,
            AesGcmCryptoService cryptoService,
            AppProperties properties,
            AccountGuardService accountGuardService
    ) {
        this.projectRepository = projectRepository;
        this.projectCurrentRepository = projectCurrentRepository;
        this.envVarRepository = envVarRepository;
        this.cryptoService = cryptoService;
        this.properties = properties;
        this.accountGuardService = accountGuardService;
    }

    @Transactional(readOnly = true)
    public List<ProjectResponse> listProjects(UUID userId) {
        return projectRepository.findByUserIdOrderByUpdatedAtDesc(userId).stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public ProjectResponse getProject(UUID userId, UUID projectId) {
        return toResponse(requireOwnedProject(userId, projectId));
    }

    @Transactional(readOnly = true)
    public ProjectEntity requireOwnedProject(UUID userId, UUID projectId) {
        return projectRepository.findByIdAndUserId(projectId, userId)
                .orElseThrow(() -> ApiException.notFound("PROJECT_NOT_FOUND", "Project not found"));
    }

    @Transactional
    public ProjectResponse createProject(UUID userId, CreateProjectRequest req) {
        accountGuardService.requireActiveUser(userId);
        String slug = SlugValidator.requireValid(req.slug().trim());
        if (projectRepository.existsBySlug(slug)) {
            throw ApiException.conflict("SLUG_TAKEN", "Slug '" + slug + "' is already in use");
        }

        FrameworkType framework = req.framework() != null ? req.framework() : FrameworkType.VITE;
        PackageManager pm = req.packageManager() != null ? req.packageManager() : PackageManager.NPM;
        Instant now = Instant.now();

        ProjectEntity project = new ProjectEntity();
        project.setId(UUID.randomUUID());
        project.setUserId(userId);
        project.setName(req.name().trim());
        project.setSlug(slug);
        project.setRepoFullName(req.repoFullName().trim());
        project.setRepoUrl(req.repoUrl() != null && !req.repoUrl().isBlank()
                ? req.repoUrl().trim()
                : "https://github.com/" + req.repoFullName().trim() + ".git");
        project.setDefaultBranch(blankToDefault(req.defaultBranch(), "main"));
        project.setFramework(framework);
        project.setPackageManager(pm);
        project.setRootDir(blankToDefault(req.rootDir(), "."));
        project.setBuildCmd(req.buildCmd() != null ? req.buildCmd().trim() : framework.getDefaultBuildCommand());
        project.setOutputDir(blankToDefault(req.outputDir(), framework.getDefaultOutputDir()));
        project.setNodeVersion(blankToDefault(req.nodeVersion(), "20"));
        project.setAutoDeploy(req.autoDeploy() == null || req.autoDeploy());
        project.setCreatedAt(now);
        project.setUpdatedAt(now);

        project = projectRepository.save(project);

        if (req.envVars() != null && !req.envVars().isEmpty()) {
            putEnvVarsInternal(project.getId(), req.envVars());
        }

        return toResponse(project);
    }

    @Transactional
    public ProjectResponse updateProject(UUID userId, UUID projectId, UpdateProjectRequest req) {
        accountGuardService.requireActiveUser(userId);
        ProjectEntity project = requireOwnedProject(userId, projectId);
        if (req.name() != null && !req.name().isBlank()) {
            project.setName(req.name().trim());
        }
        if (req.defaultBranch() != null && !req.defaultBranch().isBlank()) {
            project.setDefaultBranch(req.defaultBranch().trim());
        }
        if (req.framework() != null) {
            project.setFramework(req.framework());
        }
        if (req.packageManager() != null) {
            project.setPackageManager(req.packageManager());
        }
        if (req.rootDir() != null && !req.rootDir().isBlank()) {
            project.setRootDir(req.rootDir().trim());
        }
        if (req.buildCmd() != null) {
            project.setBuildCmd(req.buildCmd().isBlank() ? null : req.buildCmd().trim());
        }
        if (req.outputDir() != null && !req.outputDir().isBlank()) {
            project.setOutputDir(req.outputDir().trim());
        }
        if (req.nodeVersion() != null && !req.nodeVersion().isBlank()) {
            project.setNodeVersion(req.nodeVersion().trim());
        }
        if (req.autoDeploy() != null) {
            project.setAutoDeploy(req.autoDeploy());
        }
        project.setUpdatedAt(Instant.now());
        return toResponse(projectRepository.save(project));
    }

    @Transactional
    public void deleteProject(UUID userId, UUID projectId) {
        accountGuardService.requireActiveUser(userId);
        ProjectEntity project = requireOwnedProject(userId, projectId);
        projectRepository.delete(project);
    }

    @Transactional(readOnly = true)
    public List<EnvVarEntry> getMaskedEnvVars(UUID userId, UUID projectId) {
        requireOwnedProject(userId, projectId);
        return envVarRepository.findByProjectIdOrderByVarKeyAsc(projectId).stream()
                .map(e -> new EnvVarEntry(e.getVarKey(), true, MASKED_VALUE, e.getUpdatedAt()))
                .toList();
    }

    @Transactional
    public List<EnvVarEntry> putEnvVars(UUID userId, UUID projectId, Map<String, String> variables) {
        accountGuardService.requireActiveUser(userId);
        ProjectEntity project = requireOwnedProject(userId, projectId);
        putEnvVarsInternal(project.getId(), variables == null ? Map.of() : variables);
        project.setUpdatedAt(Instant.now());
        projectRepository.save(project);
        return getMaskedEnvVars(userId, projectId);
    }

    @Transactional(readOnly = true)
    public Map<String, String> decryptEnvVarsForInternalUse(UUID projectId) {
        Map<String, String> decrypted = new LinkedHashMap<>();
        for (EnvVarEntity entity : envVarRepository.findByProjectIdOrderByVarKeyAsc(projectId)) {
            decrypted.put(entity.getVarKey(), cryptoService.decrypt(entity.getEncryptedValue(), entity.getIvBase64()));
        }
        return decrypted;
    }

    private void putEnvVarsInternal(UUID projectId, Map<String, String> variables) {
        Map<String, EnvVarEntity> existingByKey = new LinkedHashMap<>();
        for (EnvVarEntity existing : envVarRepository.findByProjectIdOrderByVarKeyAsc(projectId)) {
            existingByKey.put(existing.getVarKey(), existing);
        }
        Instant now = Instant.now();
        for (Map.Entry<String, String> entry : variables.entrySet()) {
            String key = entry.getKey() == null ? "" : entry.getKey().trim();
            if (key.isEmpty()) {
                throw ApiException.badRequest("INVALID_ENV_KEY", "Environment variable key cannot be blank");
            }
            if (!key.matches("^[A-Za-z_][A-Za-z0-9_]*$")) {
                throw ApiException.badRequest("INVALID_ENV_KEY",
                        "Environment variable key '" + key + "' must match [A-Za-z_][A-Za-z0-9_]*");
            }
            String value = entry.getValue();
            if (value == null) {
                continue;
            }
            AesGcmCryptoService.EncryptedPayload encrypted = cryptoService.encrypt(value);
            EnvVarEntity entity = existingByKey.get(key);
            if (entity == null) {
                entity = new EnvVarEntity(UUID.randomUUID(), projectId, key,
                        encrypted.ciphertextBase64(), encrypted.ivBase64());
            } else {
                entity.setEncryptedValue(encrypted.ciphertextBase64());
                entity.setIvBase64(encrypted.ivBase64());
                entity.setUpdatedAt(now);
            }
            envVarRepository.save(entity);
        }
    }

    public String buildLiveUrl(String slug) {
        String domain = properties.sitesDomain() == null || properties.sitesDomain().isBlank()
                ? "localhost:8088"
                : properties.sitesDomain();
        String scheme = domain.startsWith("localhost") || domain.startsWith("127.0.0.1") ? "http" : "https";
        return scheme + "://" + slug + "." + domain;
    }

    public ProjectResponse toResponse(ProjectEntity p) {
        Optional<ProjectCurrentEntity> current = projectCurrentRepository.findById(p.getId());
        return new ProjectResponse(
                p.getId(),
                p.getName(),
                p.getSlug(),
                p.getRepoFullName(),
                p.getRepoUrl(),
                p.getDefaultBranch(),
                p.getFramework(),
                p.getPackageManager(),
                p.getRootDir(),
                p.getBuildCmd(),
                p.getOutputDir(),
                p.getNodeVersion(),
                p.isAutoDeploy(),
                buildLiveUrl(p.getSlug()),
                current.map(ProjectCurrentEntity::getDeploymentId).orElse(null),
                current.map(ProjectCurrentEntity::isPinned).orElse(false),
                p.getCreatedAt(),
                p.getUpdatedAt()
        );
    }

    private static String blankToDefault(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }
}
