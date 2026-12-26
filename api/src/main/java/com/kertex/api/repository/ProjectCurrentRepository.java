package com.kertex.api.repository;

import com.kertex.api.domain.ProjectCurrentEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface ProjectCurrentRepository extends JpaRepository<ProjectCurrentEntity, UUID> {}
