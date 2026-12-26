package com.kertex.api.controller;

import com.kertex.api.dto.ApiDtos.CliTokenResponse;
import com.kertex.api.dto.ApiDtos.DeviceApproveRequest;
import com.kertex.api.dto.ApiDtos.DeviceCodeResponse;
import com.kertex.api.dto.ApiDtos.DeviceTokenRequest;
import com.kertex.api.dto.ApiDtos.DeviceTokenResponse;
import com.kertex.api.security.CurrentUser;
import com.kertex.api.service.CliAuthService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class CliController {

    private final CliAuthService cliAuthService;

    public CliController(CliAuthService cliAuthService) {
        this.cliAuthService = cliAuthService;
    }

    @PostMapping("/cli/device")
    public DeviceCodeResponse startDevice() {
        return cliAuthService.startDeviceFlow();
    }

    @PostMapping("/cli/token")
    public DeviceTokenResponse exchangeToken(@Valid @RequestBody DeviceTokenRequest req) {
        return cliAuthService.exchangeDeviceToken(req);
    }

    @PostMapping("/cli/approve")
    public ResponseEntity<Void> approveDevice(@Valid @RequestBody DeviceApproveRequest req) {
        cliAuthService.approveDeviceCode(CurrentUser.requireId(), req);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/tokens")
    public List<CliTokenResponse> listTokens() {
        return cliAuthService.listTokens(CurrentUser.requireId());
    }

    @DeleteMapping("/tokens/{id}")
    public ResponseEntity<Void> revokeToken(@PathVariable UUID id) {
        cliAuthService.revokeToken(CurrentUser.requireId(), id);
        return ResponseEntity.noContent().build();
    }
}
