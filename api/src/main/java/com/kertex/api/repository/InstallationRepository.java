package com.kertex.api.repository;

import com.kertex.api.domain.InstallationEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface InstallationRepository extends JpaRepository<InstallationEntity, UUID> {
    List<InstallationEntity> findByUserId(UUID userId);
}
