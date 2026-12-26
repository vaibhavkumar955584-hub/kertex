package com.kertex.api.domain;

import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "projects")
public class ProjectEntity {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "installation_id")
    private UUID installationId;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(nullable = false, unique = true, length = 63)
    private String slug;

    @Column(name = "repo_full_name", nullable = false, length = 255)
    private String repoFullName;

    @Column(name = "repo_url", nullable = false, length = 500)
    private String repoUrl;

    @Column(name = "default_branch", nullable = false, length = 120)
    private String defaultBranch = "main";

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private FrameworkType framework = FrameworkType.VITE;

    @Enumerated(EnumType.STRING)
    @Column(name = "package_manager", nullable = false, length = 16)
    private PackageManager packageManager = PackageManager.NPM;

    @Column(name = "root_dir", nullable = false, length = 255)
    private String rootDir = ".";

    @Column(name = "build_cmd", length = 500)
    private String buildCmd;

    @Column(name = "output_dir", nullable = false, length = 255)
    private String outputDir = "dist";

    @Column(name = "node_version", nullable = false, length = 32)
    private String nodeVersion = "20";

    @Column(name = "auto_deploy", nullable = false)
    private boolean autoDeploy = true;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public ProjectEntity() {}

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public UUID getInstallationId() { return installationId; }
    public void setInstallationId(UUID installationId) { this.installationId = installationId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getSlug() { return slug; }
    public void setSlug(String slug) { this.slug = slug; }
    public String getRepoFullName() { return repoFullName; }
    public void setRepoFullName(String repoFullName) { this.repoFullName = repoFullName; }
    public String getRepoUrl() { return repoUrl; }
    public void setRepoUrl(String repoUrl) { this.repoUrl = repoUrl; }
    public String getDefaultBranch() { return defaultBranch; }
    public void setDefaultBranch(String defaultBranch) { this.defaultBranch = defaultBranch; }
    public FrameworkType getFramework() { return framework; }
    public void setFramework(FrameworkType framework) { this.framework = framework; }
    public PackageManager getPackageManager() { return packageManager; }
    public void setPackageManager(PackageManager packageManager) { this.packageManager = packageManager; }
    public String getRootDir() { return rootDir; }
    public void setRootDir(String rootDir) { this.rootDir = rootDir; }
    public String getBuildCmd() { return buildCmd; }
    public void setBuildCmd(String buildCmd) { this.buildCmd = buildCmd; }
    public String getOutputDir() { return outputDir; }
    public void setOutputDir(String outputDir) { this.outputDir = outputDir; }
    public String getNodeVersion() { return nodeVersion; }
    public void setNodeVersion(String nodeVersion) { this.nodeVersion = nodeVersion; }
    public boolean isAutoDeploy() { return autoDeploy; }
    public void setAutoDeploy(boolean autoDeploy) { this.autoDeploy = autoDeploy; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
