package com.kertex.api;

import com.kertex.api.config.AppProperties;
import com.kertex.api.domain.UserEntity;
import com.kertex.api.dto.ApiDtos.CliUploadResponse;
import com.kertex.api.dto.ApiDtos.CreateProjectRequest;
import com.kertex.api.dto.ApiDtos.ProjectResponse;
import com.kertex.api.exception.ApiException;
import com.kertex.api.queue.InMemoryBuildQueuePublisher;
import com.kertex.api.repository.UserRepository;
import com.kertex.api.service.DeploymentService;
import com.kertex.api.service.ProjectService;
import com.kertex.api.service.UploadStorageService;
import com.kertex.common.FrameworkType;
import com.kertex.common.PackageManager;
import com.kertex.common.QueueContract;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class UploadStorageAndQueueTest {

    @Autowired private UserRepository userRepository;
    @Autowired private ProjectService projectService;
    @Autowired private DeploymentService deploymentService;
    @Autowired private InMemoryBuildQueuePublisher queuePublisher;
    @Autowired private UploadStorageService uploadStorageService;

    private UUID userId;

    @BeforeEach
    void setUp() {
        queuePublisher.clear();
        UserEntity user = userRepository.findByLogin("test-user")
                .orElseGet(() -> userRepository.save(new UserEntity(
                        UUID.randomUUID(), 90001L, "test-user", "Test User", "test@kertex.local", null
                )));
        userId = user.getId();
    }

    @Test
    void uploadStorageRejectsTraversal(@TempDir Path tempDir) {
        AppProperties props = new AppProperties(
                "http://localhost:3000", "localhost:8088",
                "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=", "s",
                true, "dev", "dev@kertex.local", false,
                "memory", tempDir.toString(), "", "", "", "", "", "sec"
        );
        UploadStorageService storage = new UploadStorageService(props);
        assertThrows(ApiException.class, () -> storage.resolveSafe("../escape.zip"));
        assertThrows(ApiException.class, () -> storage.resolveSafe("sub/file.zip"));
        assertTrue(storage.resolveSafe("safe.zip").startsWith(tempDir.toAbsolutePath().normalize()));
    }

    @Test
    void uploadPersistsZipAndPublishesUploadJob() throws IOException {
        ProjectResponse project = projectService.createProject(userId,
                new CreateProjectRequest("Queue App", "queue-app", "org/queue-app", null, "main",
                        FrameworkType.VITE, PackageManager.NPM, ".", "npm run build", "dist", "20", true, Map.of()));

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        try (ZipOutputStream out = new ZipOutputStream(baos)) {
            out.putNextEntry(new ZipEntry("index.html"));
            out.write("<h1>ok</h1>".getBytes(StandardCharsets.UTF_8));
            out.closeEntry();
        }
        MockMultipartFile file = new MockMultipartFile("file", "site.zip", "application/zip", baos.toByteArray());

        CliUploadResponse res = deploymentService.uploadCliDeployment(userId, project.id(), file, "main", "abc", "cli");
        Path stored = uploadStorageService.pathForDeployment(res.deploymentId());
        assertTrue(Files.exists(stored));
        uploadStorageService.deleteIfExists(res.deploymentId());

        assertEquals(1, queuePublisher.getPublished().size());
        QueueContract.BuildJobMessage job = queuePublisher.getPublished().get(0);
        assertEquals(QueueContract.SourceType.UPLOAD, job.sourceType());
        assertEquals(res.deploymentId().toString(), job.deploymentId());
        assertEquals(stored.toString(), job.uploadPath());
    }
}
