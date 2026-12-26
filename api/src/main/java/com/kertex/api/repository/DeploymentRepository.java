package com.kertex.api.repository;

import com.kertex.api.domain.DeploymentEntity;
import com.kertex.common.DeploymentStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DeploymentRepository extends JpaRepository<DeploymentEntity, UUID> {
    List<DeploymentEntity> findByProjectIdOrderBySeqDesc(UUID projectId);
    Optional<DeploymentEntity> findByIdAndProjectId(UUID id, UUID projectId);
    List<DeploymentEntity> findByStatusAndCreatedAtBefore(DeploymentStatus status, Instant cutoff);

    @Query("SELECT COALESCE(MAX(d.seq), 0) FROM DeploymentEntity d WHERE d.projectId = :projectId")
    long findMaxSeqByProjectId(@Param("projectId") UUID projectId);

    @Query("SELECT COUNT(d) FROM DeploymentEntity d JOIN ProjectEntity p ON d.projectId = p.id " +
            "WHERE p.userId = :userId AND d.status IN :statuses")
    long countByUserIdAndStatusIn(@Param("userId") UUID userId, @Param("statuses") Collection<DeploymentStatus> statuses);
}
