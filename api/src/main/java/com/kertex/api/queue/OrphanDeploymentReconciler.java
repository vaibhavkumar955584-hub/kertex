package com.kertex.api.queue;

import com.kertex.api.domain.DeploymentEntity;
import com.kertex.api.domain.ProjectEntity;
import com.kertex.api.repository.DeploymentRepository;
import com.kertex.api.repository.ProjectRepository;
import com.kertex.api.service.UploadStorageService;
import com.kertex.common.DeploymentStatus;
import com.kertex.common.QueueContract;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Component
public class OrphanDeploymentReconciler {

    private static final Duration DEFAULT_STALE_AFTER = Duration.ofMinutes(2);

    private final DeploymentRepository deploymentRepository;
    private final ProjectRepository projectRepository;
    private final BuildQueuePublisher queuePublisher;
    private final UploadStorageService uploadStorageService;

    public OrphanDeploymentReconciler(
            DeploymentRepository deploymentRepository,
            ProjectRepository projectRepository,
            BuildQueuePublisher queuePublisher,
            UploadStorageService uploadStorageService
    ) {
        this.deploymentRepository = deploymentRepository;
        this.projectRepository = projectRepository;
        this.queuePublisher = queuePublisher;
        this.uploadStorageService = uploadStorageService;
    }

    @Scheduled(fixedDelayString = "${kertex.reconciler-interval-ms:60000}")
    public void scheduledRequeue() {
        requeueStaleQueued(DEFAULT_STALE_AFTER);
    }

    @Transactional(readOnly = true)
    public int requeueStaleQueued(Duration olderThan) {
        Instant cutoff = Instant.now().minus(olderThan);
        List<DeploymentEntity> stale = deploymentRepository.findByStatusAndCreatedAtBefore(DeploymentStatus.QUEUED, cutoff);
        int requeued = 0;
        for (DeploymentEntity deployment : stale) {
            Optional<ProjectEntity> projectOpt = projectRepository.findById(deployment.getProjectId());
            if (projectOpt.isEmpty()) {
                continue;
            }
            ProjectEntity project = projectOpt.get();
            boolean isUpload = "cli".equalsIgnoreCase(deployment.getTriggerSource());
            String uploadPath = null;
            if (isUpload) {
                Path expected = uploadStorageService.pathForDeployment(deployment.getId());
                if (!Files.exists(expected)) {
                    continue;
                }
                uploadPath = expected.toString();
            }
            queuePublisher.publish(new QueueContract.BuildJobMessage(
                    deployment.getId().toString(),
                    project.getId().toString(),
                    project.getSlug(),
                    deployment.getSeq(),
                    isUpload ? QueueContract.SourceType.UPLOAD : QueueContract.SourceType.GIT,
                    isUpload ? null : project.getRepoUrl(),
                    deployment.getBranch(),
                    deployment.getCommitSha(),
                    uploadPath,
                    project.getRootDir(),
                    project.getBuildCmd(),
                    project.getOutputDir(),
                    project.getNodeVersion(),
                    1
            ));
            requeued++;
        }
        return requeued;
    }
}
