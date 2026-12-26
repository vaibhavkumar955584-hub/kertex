package com.kertex.api.service;

import com.kertex.api.config.AppProperties;
import com.kertex.api.domain.UserEntity;
import com.kertex.api.exception.ApiException;
import com.kertex.api.repository.DeploymentRepository;
import com.kertex.api.repository.UserRepository;
import com.kertex.common.DeploymentStatus;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
public class AccountGuardService {

    public static final int MAX_RUNNING_BUILDS = 1;
    public static final int MAX_QUEUED_BUILDS = 5;

    private final UserRepository userRepository;
    private final DeploymentRepository deploymentRepository;
    private final AppProperties properties;

    public AccountGuardService(
            UserRepository userRepository,
            DeploymentRepository deploymentRepository,
            AppProperties properties
    ) {
        this.userRepository = userRepository;
        this.deploymentRepository = deploymentRepository;
        this.properties = properties;
    }

    public UserEntity requireActiveUser(UUID userId) {
        UserEntity user = userRepository.findById(userId)
                .orElseThrow(() -> ApiException.unauthorized("UNAUTHORIZED", "User account not found"));
        if ("SUSPENDED".equalsIgnoreCase(user.getStatus())) {
            throw ApiException.forbidden("USER_SUSPENDED", "Account is suspended");
        }
        return user;
    }

    public void requireRegistrationAllowed(String login) {
        if (properties.inviteOnly() && userRepository.findByLogin(login).isEmpty()) {
            throw ApiException.forbidden("INVITE_ONLY", "Registration is currently invite-only");
        }
    }

    public void requireConcurrencySlot(UUID userId) {
        long running = deploymentRepository.countByUserIdAndStatusIn(
                userId, List.of(DeploymentStatus.BUILDING, DeploymentStatus.PUBLISHING));
        if (running >= MAX_RUNNING_BUILDS) {
            throw ApiException.tooManyRequests("CONCURRENCY_LIMIT_EXCEEDED",
                    "Maximum running builds (" + MAX_RUNNING_BUILDS + ") reached for this account");
        }
        long queued = deploymentRepository.countByUserIdAndStatusIn(userId, List.of(DeploymentStatus.QUEUED));
        if (queued >= MAX_QUEUED_BUILDS) {
            throw ApiException.tooManyRequests("CONCURRENCY_LIMIT_EXCEEDED",
                    "Maximum queued builds (" + MAX_QUEUED_BUILDS + ") reached for this account");
        }
    }
}
