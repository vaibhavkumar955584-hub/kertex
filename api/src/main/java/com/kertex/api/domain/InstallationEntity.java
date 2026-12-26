package com.kertex.api.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "installations")
public class InstallationEntity {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "github_install_id", nullable = false, unique = true)
    private Long githubInstallId;

    @Column(name = "account_login", nullable = false, length = 100)
    private String accountLogin;

    @Column(name = "account_type", nullable = false, length = 32)
    private String accountType;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public InstallationEntity() {}

    public InstallationEntity(UUID id, UUID userId, Long githubInstallId, String accountLogin, String accountType) {
        this.id = id;
        this.userId = userId;
        this.githubInstallId = githubInstallId;
        this.accountLogin = accountLogin;
        this.accountType = accountType;
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public Long getGithubInstallId() { return githubInstallId; }
    public void setGithubInstallId(Long githubInstallId) { this.githubInstallId = githubInstallId; }
    public String getAccountLogin() { return accountLogin; }
    public void setAccountLogin(String accountLogin) { this.accountLogin = accountLogin; }
    public String getAccountType() { return accountType; }
    public void setAccountType(String accountType) { this.accountType = accountType; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
