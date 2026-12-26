package com.kertex.api.controller;

import com.kertex.api.dto.ApiDtos.RepoResponse;
import com.kertex.api.security.AuthContext;
import com.kertex.api.security.CurrentUser;
import com.kertex.api.service.RepoService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/repos")
public class RepoController {

    private final RepoService repoService;

    public RepoController(RepoService repoService) {
        this.repoService = repoService;
    }

    @GetMapping
    public List<RepoResponse> listRepos() {
        AuthContext ctx = CurrentUser.require();
        return repoService.listAccessibleRepos(ctx.userId(), ctx.login());
    }
}
