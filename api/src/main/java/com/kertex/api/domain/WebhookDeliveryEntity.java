package com.kertex.api.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "webhook_deliveries")
public class WebhookDeliveryEntity {

    @Id
    @Column(name = "delivery_id", length = 128)
    private String deliveryId;

    @Column(name = "event_type", nullable = false, length = 64)
    private String eventType;

    @Column(name = "repo_full_name", length = 255)
    private String repoFullName;

    @Column(name = "payload_sha256", nullable = false, length = 64)
    private String payloadSha256;

    @Column(nullable = false, length = 64)
    private String outcome;

    @Column(name = "received_at", nullable = false)
    private Instant receivedAt;

    public WebhookDeliveryEntity() {}

    public WebhookDeliveryEntity(String deliveryId, String eventType, String repoFullName, String payloadSha256, String outcome) {
        this.deliveryId = deliveryId;
        this.eventType = eventType;
        this.repoFullName = repoFullName;
        this.payloadSha256 = payloadSha256;
        this.outcome = outcome;
        this.receivedAt = Instant.now();
    }

    public String getDeliveryId() { return deliveryId; }
    public void setDeliveryId(String deliveryId) { this.deliveryId = deliveryId; }
    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }
    public String getRepoFullName() { return repoFullName; }
    public void setRepoFullName(String repoFullName) { this.repoFullName = repoFullName; }
    public String getPayloadSha256() { return payloadSha256; }
    public void setPayloadSha256(String payloadSha256) { this.payloadSha256 = payloadSha256; }
    public String getOutcome() { return outcome; }
    public void setOutcome(String outcome) { this.outcome = outcome; }
    public Instant getReceivedAt() { return receivedAt; }
    public void setReceivedAt(Instant receivedAt) { this.receivedAt = receivedAt; }
}
