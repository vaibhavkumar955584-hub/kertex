package com.kertex.api.service;

import com.kertex.api.config.AppProperties;
import com.kertex.api.domain.UserEntity;
import com.kertex.api.repository.UserRepository;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.util.UUID;

@Component
@Profile("dev")
public class DevDataInitializer implements ApplicationRunner {

    private final UserRepository userRepository;
    private final AppProperties properties;
    private final AccountGuardService accountGuardService;

    public DevDataInitializer(
            UserRepository userRepository,
            AppProperties properties,
            AccountGuardService accountGuardService
    ) {
        this.userRepository = userRepository;
        this.properties = properties;
        this.accountGuardService = accountGuardService;
    }

    @Override
    public void run(ApplicationArguments args) {
        String login = properties.devUserLogin() == null || properties.devUserLogin().isBlank()
                ? "local-dev"
                : properties.devUserLogin();
        userRepository.findByLogin(login).orElseGet(() -> {
            accountGuardService.requireRegistrationAllowed(login);
            return userRepository.save(new UserEntity(
                    UUID.randomUUID(),
                    null,
                    login,
                    "Local Developer",
                    properties.devUserEmail() == null ? "dev@kertex.local" : properties.devUserEmail(),
                    null
            ));
        });
    }
}
