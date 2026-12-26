package com.kertex.api.repository;

import com.kertex.api.domain.DeviceCodeEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface DeviceCodeRepository extends JpaRepository<DeviceCodeEntity, UUID> {
    Optional<DeviceCodeEntity> findByDeviceCode(String deviceCode);
    Optional<DeviceCodeEntity> findByUserCode(String userCode);
}
