package com.kertex.api.service;

import com.kertex.api.domain.InstallationEntity;
import com.kertex.api.dto.ApiDtos.RepoResponse;
import com.kertex.api.repository.InstallationRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
public class RepoService {

    private final InstallationRepository installationRepository;

    public RepoService(InstallationRepository installationRepository) {
        this.installationRepository = installationRepository;
    }

    @Transactional(readOnly = true)
    public List<RepoResponse> listAccessibleRepos(UUID userId, String userLogin) {
        List<InstallationEntity> installations = installationRepository.findByUserId(userId);
        List<RepoResponse> repos = new ArrayList<>();
        if (installations.isEmpty()) {
            String owner = userLogin == null || userLogin.isBlank() ? "local-dev" : userLogin;
            repos.add(new RepoResponse(owner + "/portfolio-vite", "portfolio-vite", "main",
                    "https://github.com/" + owner + "/portfolio-vite.git", false));
            repos.add(new RepoResponse(owner + "/campus-events-app", "campus-events-app", "main",
                    "https://github.com/" + owner + "/campus-events-app.git", false));
            return repos;
        }
        for (InstallationEntity inst : installations) {
            String owner = inst.getAccountLogin();
            repos.add(new RepoResponse(owner + "/frontend-app", "frontend-app", "main",
                    "https://github.com/" + owner + "/frontend-app.git", false));
        }
        return repos;
    }
}
