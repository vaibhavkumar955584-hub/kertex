package com.kertex.api.controller;

import com.kertex.api.dto.ApiDtos.CliUploadResponse;
import com.kertex.api.dto.ApiDtos.CreateProjectRequest;
import com.kertex.api.dto.ApiDtos.DeploymentResponse;
import com.kertex.api.dto.ApiDtos.EnvVarEntry;
import com.kertex.api.dto.ApiDtos.ProjectResponse;
import com.kertex.api.dto.ApiDtos.PutEnvVarsRequest;
import com.kertex.api.dto.ApiDtos.TriggerDeploymentRequest;
import com.kertex.api.dto.ApiDtos.UpdateProjectRequest;
import com.kertex.api.security.CurrentUser;
import com.kertex.api.service.DeploymentService;
import com.kertex.api.service.ProjectService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {

    private final ProjectService projectService;
    private final DeploymentService deploymentService;

    public ProjectController(ProjectService projectService, DeploymentService deploymentService) {
        this.projectService = projectService;
        this.deploymentService = deploymentService;
    }

    @GetMapping
    public List<ProjectResponse> list() {
        return projectService.listProjects(CurrentUser.requireId());
    }

    @PostMapping
    public ResponseEntity<ProjectResponse> create(@Valid @RequestBody CreateProjectRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(projectService.createProject(CurrentUser.requireId(), req));
    }

    @GetMapping("/{id}")
    public ProjectResponse get(@PathVariable UUID id) {
        return projectService.getProject(CurrentUser.requireId(), id);
    }

    @PatchMapping("/{id}")
    public ProjectResponse update(@PathVariable UUID id, @Valid @RequestBody UpdateProjectRequest req) {
        return projectService.updateProject(CurrentUser.requireId(), id, req);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable UUID id) {
        projectService.deleteProject(CurrentUser.requireId(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/env")
    public List<EnvVarEntry> getEnv(@PathVariable UUID id) {
        return projectService.getMaskedEnvVars(CurrentUser.requireId(), id);
    }

    @PutMapping("/{id}/env")
    public List<EnvVarEntry> putEnv(@PathVariable UUID id, @RequestBody PutEnvVarsRequest req) {
        return projectService.putEnvVars(CurrentUser.requireId(), id, req == null ? null : req.variables());
    }

    @GetMapping("/{id}/deployments")
    public List<DeploymentResponse> listDeployments(@PathVariable UUID id) {
        return deploymentService.listDeployments(CurrentUser.requireId(), id);
    }

    @PostMapping("/{id}/deployments")
    public ResponseEntity<DeploymentResponse> triggerDeployment(
            @PathVariable UUID id,
            @RequestBody(required = false) TriggerDeploymentRequest req
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(deploymentService.triggerDeployment(CurrentUser.requireId(), id, req));
    }

    @PostMapping(value = "/{id}/deployments/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<CliUploadResponse> uploadDeployment(
            @PathVariable UUID id,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "branch", required = false) String branch,
            @RequestParam(value = "commitSha", required = false) String commitSha,
            @RequestParam(value = "commitMessage", required = false) String commitMessage
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(deploymentService.uploadCliDeployment(
                        CurrentUser.requireId(), id, file, branch, commitSha, commitMessage));
    }
}
