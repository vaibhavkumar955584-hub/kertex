package com.kertex.api.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "project_current")
public class ProjectCurrentEntity {

    @Id
    @Column(name = "project_id")
    private UUID projectId;

    @Column(name = "deployment_id", nullable = false)
    private UUID deploymentId;

    @Column(nullable = false)
    private long seq;

    @Column(nullable = false)
    private boolean pinned;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public ProjectCurrentEntity() {}

    public ProjectCurrentEntity(UUID projectId, UUID deploymentId, long seq, boolean pinned) {
        this.projectId = projectId;
        this.deploymentId = deploymentId;
        this.seq = seq;
        this.pinned = pinned;
        this.updatedAt = Instant.now();
    }

    public UUID getProjectId() { return projectId; }
    public void setProjectId(UUID projectId) { this.projectId = projectId; }
    public UUID getDeploymentId() { return deploymentId; }
    public void setDeploymentId(UUID deploymentId) { this.deploymentId = deploymentId; }
    public long getSeq() { return seq; }
    public void setSeq(long seq) { this.seq = seq; }
    public boolean isPinned() { return pinned; }
    public void setPinned(boolean pinned) { this.pinned = pinned; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
