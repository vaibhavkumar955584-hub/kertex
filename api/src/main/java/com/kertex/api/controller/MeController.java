package com.kertex.api.controller;

import com.kertex.api.dto.ApiDtos.UserResponse;
import com.kertex.api.security.AuthContext;
import com.kertex.api.security.CurrentUser;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/me")
public class MeController {

    @GetMapping
    public UserResponse me() {
        AuthContext ctx = CurrentUser.require();
        return new UserResponse(ctx.userId(), ctx.login(), ctx.displayName(), ctx.email(), ctx.avatarUrl());
    }
}
