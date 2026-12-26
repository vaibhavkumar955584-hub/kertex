package com.kertex.api.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "device_codes")
public class DeviceCodeEntity {

    @Id
    private UUID id;

    @Column(name = "device_code", nullable = false, unique = true, length = 128)
    private String deviceCode;

    @Column(name = "user_code", nullable = false, unique = true, length = 16)
    private String userCode;

    @Column(name = "user_id")
    private UUID userId;

    @Column(nullable = false, length = 24)
    private String status = "PENDING";

    @Column(name = "issued_token", length = 128)
    private String issuedToken;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    public DeviceCodeEntity() {}

    public DeviceCodeEntity(UUID id, String deviceCode, String userCode, Instant expiresAt) {
        this.id = id;
        this.deviceCode = deviceCode;
        this.userCode = userCode;
        this.status = "PENDING";
        this.expiresAt = expiresAt;
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public String getDeviceCode() { return deviceCode; }
    public void setDeviceCode(String deviceCode) { this.deviceCode = deviceCode; }
    public String getUserCode() { return userCode; }
    public void setUserCode(String userCode) { this.userCode = userCode; }
    public UUID getUserId() { return userId; }
    public void setUserId(UUID userId) { this.userId = userId; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getIssuedToken() { return issuedToken; }
    public void setIssuedToken(String issuedToken) { this.issuedToken = issuedToken; }
    public Instant getExpiresAt() { return expiresAt; }
    public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
