package com.kertex.api.repository;

import com.kertex.api.domain.BuildLogEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface BuildLogRepository extends JpaRepository<BuildLogEntity, Long> {
    List<BuildLogEntity> findByDeploymentIdOrderByLineNumberAsc(UUID deploymentId);
}
