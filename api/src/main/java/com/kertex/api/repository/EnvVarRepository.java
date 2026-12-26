package com.kertex.api.repository;

import com.kertex.api.domain.EnvVarEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface EnvVarRepository extends JpaRepository<EnvVarEntity, UUID> {
    List<EnvVarEntity> findByProjectIdOrderByVarKeyAsc(UUID projectId);
    void deleteByProjectId(UUID projectId);
}
