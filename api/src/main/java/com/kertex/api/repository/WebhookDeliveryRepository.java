package com.kertex.api.repository;

import com.kertex.api.domain.WebhookDeliveryEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WebhookDeliveryRepository extends JpaRepository<WebhookDeliveryEntity, String> {}
