package com.kertex.api.repository;

import com.kertex.api.domain.CliTokenEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface CliTokenRepository extends JpaRepository<CliTokenEntity, UUID> {
    List<CliTokenEntity> findByUserIdAndRevokedAtIsNullOrderByCreatedAtDesc(UUID userId);
    Optional<CliTokenEntity> findByTokenHashAndRevokedAtIsNull(String tokenHash);
    Optional<CliTokenEntity> findByIdAndUserId(UUID id, UUID userId);
}
