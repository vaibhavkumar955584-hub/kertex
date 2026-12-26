package com.kertex.api.repository;

import com.kertex.api.domain.ProjectEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectRepository extends JpaRepository<ProjectEntity, UUID> {
    List<ProjectEntity> findByUserIdOrderByUpdatedAtDesc(UUID userId);
    Optional<ProjectEntity> findByIdAndUserId(UUID id, UUID userId);
    Optional<ProjectEntity> findBySlug(String slug);
    boolean existsBySlug(String slug);
    List<ProjectEntity> findByRepoFullNameIgnoreCase(String repoFullName);
}
