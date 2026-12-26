package com.kertex.api.queue;

import com.kertex.api.domain.BuildLogEntity;
import com.kertex.api.domain.DeploymentEntity;
import com.kertex.api.domain.ProjectCurrentEntity;
import com.kertex.api.repository.BuildLogRepository;
import com.kertex.api.repository.DeploymentRepository;
import com.kertex.api.repository.ProjectCurrentRepository;
import com.kertex.common.DeploymentStatus;
import com.kertex.common.QueueContract;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Service
public class BuildResultListener {

    private final DeploymentRepository deploymentRepository;
    private final ProjectCurrentRepository projectCurrentRepository;
    private final BuildLogRepository buildLogRepository;

    public BuildResultListener(
            DeploymentRepository deploymentRepository,
            ProjectCurrentRepository projectCurrentRepository,
            BuildLogRepository buildLogRepository
    ) {
        this.deploymentRepository = deploymentRepository;
        this.projectCurrentRepository = projectCurrentRepository;
        this.buildLogRepository = buildLogRepository;
    }

    @Transactional
    public void applyResult(QueueContract.BuildResultEvent event) {
        if (event == null || event.deploymentId() == null || event.deploymentId().isBlank()) {
            throw new IllegalArgumentException("BuildResultEvent and deploymentId are required");
        }
        UUID deploymentId = UUID.fromString(event.deploymentId());
        Optional<DeploymentEntity> deploymentOpt = deploymentRepository.findById(deploymentId);
        if (deploymentOpt.isEmpty()) {
            return;
        }
        DeploymentEntity deployment = deploymentOpt.get();
        Instant now = Instant.now();
        deployment.setStatus(event.status());
        deployment.setErrorCode(event.errorCode());
        if (event.diagnosisJson() != null && !event.diagnosisJson().isBlank()) {
            deployment.setDiagnosisJson(event.diagnosisJson());
        }
        if (event.commitSha() != null && !event.commitSha().isBlank()) {
            deployment.setCommitSha(event.commitSha());
        }
        deployment.setFinishedAt(now);
        if (deployment.getStartedAt() != null) {
            deployment.setDurationMs(Math.max(0, now.toEpochMilli() - deployment.getStartedAt().toEpochMilli()));
        }
        deploymentRepository.save(deployment);

        if (event.logTail() != null && !event.logTail().isBlank()) {
            String[] lines = event.logTail().split("\\r?\\n");
            int lineNum = buildLogRepository.findByDeploymentIdOrderByLineNumberAsc(deploymentId).size() + 1;
            for (String line : lines) {
                buildLogRepository.save(new BuildLogEntity(deploymentId, lineNum++, "stdout", line));
            }
        }

        if (event.status() == DeploymentStatus.READY) {
            updateProjectCurrentIfAllowed(deployment);
        }
    }

    private void updateProjectCurrentIfAllowed(DeploymentEntity deployment) {
        UUID projectId = deployment.getProjectId();
        Optional<ProjectCurrentEntity> currentOpt = projectCurrentRepository.findById(projectId);
        if (currentOpt.isPresent()) {
            ProjectCurrentEntity current = currentOpt.get();
            if (current.isPinned()) {
                return;
            }
            if (deployment.getSeq() <= current.getSeq()) {
                return;
            }
            current.setDeploymentId(deployment.getId());
            current.setSeq(deployment.getSeq());
            current.setUpdatedAt(Instant.now());
            projectCurrentRepository.save(current);
        } else {
            projectCurrentRepository.save(
                    new ProjectCurrentEntity(projectId, deployment.getId(), deployment.getSeq(), false)
            );
        }
    }
}
