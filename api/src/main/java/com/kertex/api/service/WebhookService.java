package com.kertex.api.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kertex.api.domain.ProjectEntity;
import com.kertex.api.domain.WebhookDeliveryEntity;
import com.kertex.api.dto.ApiDtos.WebhookResultResponse;
import com.kertex.api.exception.ApiException;
import com.kertex.api.repository.ProjectRepository;
import com.kertex.api.repository.WebhookDeliveryRepository;
import com.kertex.api.security.WebhookSignatureVerifier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

@Service
public class WebhookService {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final WebhookSignatureVerifier signatureVerifier;
    private final WebhookDeliveryRepository deliveryRepository;
    private final ProjectRepository projectRepository;
    private final DeploymentService deploymentService;

    public WebhookService(
            WebhookSignatureVerifier signatureVerifier,
            WebhookDeliveryRepository deliveryRepository,
            ProjectRepository projectRepository,
            DeploymentService deploymentService
    ) {
        this.signatureVerifier = signatureVerifier;
        this.deliveryRepository = deliveryRepository;
        this.projectRepository = projectRepository;
        this.deploymentService = deploymentService;
    }

    @Transactional
    public WebhookResultResponse handleGithubWebhook(
            String deliveryId,
            String eventType,
            String signatureHeader,
            byte[] rawBody
    ) {
        if (!signatureVerifier.verify(rawBody, signatureHeader)) {
            throw ApiException.unauthorized("INVALID_SIGNATURE", "Invalid GitHub webhook signature");
        }
        if (deliveryId == null || deliveryId.isBlank()) {
            throw ApiException.badRequest("MISSING_DELIVERY_ID", "X-GitHub-Delivery header is required");
        }
        if (deliveryRepository.existsById(deliveryId)) {
            return new WebhookResultResponse(deliveryId, "DUPLICATE_IGNORED", 0);
        }

        String normalizedEvent = eventType == null ? "unknown" : eventType.trim().toLowerCase(Locale.ROOT);
        String payloadHash = WebhookSignatureVerifier.sha256Hex(rawBody);

        if (!"push".equals(normalizedEvent)) {
            deliveryRepository.save(new WebhookDeliveryEntity(deliveryId, normalizedEvent, null, payloadHash, "IGNORED_EVENT"));
            return new WebhookResultResponse(deliveryId, "IGNORED_EVENT", 0);
        }

        JsonNode root;
        try {
            root = MAPPER.readTree(rawBody);
        } catch (Exception e) {
            throw ApiException.badRequest("MALFORMED_JSON", "Webhook body is not valid JSON");
        }

        String repoFullName = root.path("repository").path("full_name").asText("");
        String ref = root.path("ref").asText("");
        boolean deleted = root.path("deleted").asBoolean(false);
        String commitMessage = root.path("head_commit").path("message").asText("");
        String commitSha = root.path("after").asText(root.path("head_commit").path("id").asText(""));

        if (deleted) {
            deliveryRepository.save(new WebhookDeliveryEntity(deliveryId, normalizedEvent, repoFullName, payloadHash, "IGNORED_DELETED_BRANCH"));
            return new WebhookResultResponse(deliveryId, "IGNORED_DELETED_BRANCH", 0);
        }
        if (ref.startsWith("refs/tags/")) {
            deliveryRepository.save(new WebhookDeliveryEntity(deliveryId, normalizedEvent, repoFullName, payloadHash, "IGNORED_TAG"));
            return new WebhookResultResponse(deliveryId, "IGNORED_TAG", 0);
        }
        if (containsSkipCi(commitMessage)) {
            deliveryRepository.save(new WebhookDeliveryEntity(deliveryId, normalizedEvent, repoFullName, payloadHash, "IGNORED_SKIP_CI"));
            return new WebhookResultResponse(deliveryId, "IGNORED_SKIP_CI", 0);
        }

        String branch = ref.startsWith("refs/heads/") ? ref.substring("refs/heads/".length()) : ref;
        List<ProjectEntity> matching = projectRepository.findByRepoFullNameIgnoreCase(repoFullName);
        int triggered = 0;
        for (ProjectEntity project : matching) {
            if (!project.isAutoDeploy()) {
                continue;
            }
            if (!branch.isBlank() && !branch.equals(project.getDefaultBranch())) {
                continue;
            }
            deploymentService.createQueuedDeployment(project, "WEBHOOK", branch, commitSha, commitMessage);
            triggered++;
        }

        String outcome = triggered > 0 ? "DEPLOY_QUEUED" : "NO_MATCHING_AUTO_DEPLOY_PROJECT";
        deliveryRepository.save(new WebhookDeliveryEntity(deliveryId, normalizedEvent, repoFullName, payloadHash, outcome));
        return new WebhookResultResponse(deliveryId, outcome, triggered);
    }

    private static boolean containsSkipCi(String message) {
        if (message == null || message.isBlank()) {
            return false;
        }
        String lower = message.toLowerCase(Locale.ROOT);
        return lower.contains("[skip ci]") || lower.contains("[ci skip]") || lower.contains("[skip kertex]");
    }
}
