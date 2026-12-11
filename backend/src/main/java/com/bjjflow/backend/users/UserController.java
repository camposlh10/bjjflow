package com.bjjflow.backend.users;

import java.util.Map;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.bjjflow.backend.auth.AuthDtos.UserDto;
import com.bjjflow.backend.auth.AuthDtos.VerifyEmailRequest;
import com.bjjflow.backend.auth.AuthService;
import com.bjjflow.backend.auth.EmailVerificationService;

import jakarta.validation.Valid;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
public class UserController {

    private final AuthService authService;
    private final EmailVerificationService emailVerificationService;

    @GetMapping("/me")
    public UserDto me(Authentication authentication) {
        return authService.me(Long.parseLong(authentication.getName()));
    }

    /** Confirms the account's email with the 6-digit code we sent; returns the updated user. */
    @PostMapping("/me/verify-email")
    public UserDto verifyEmail(Authentication authentication, @Valid @RequestBody VerifyEmailRequest request) {
        Long userId = Long.parseLong(authentication.getName());
        emailVerificationService.verify(userId, request.code());
        return authService.me(userId);
    }

    /** Emails a new code (at most one a minute). */
    @PostMapping("/me/verify-email/resend")
    public Map<String, Boolean> resendVerification(Authentication authentication) {
        emailVerificationService.resend(Long.parseLong(authentication.getName()));
        return Map.of("sent", true);
    }
}
