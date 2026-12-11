package com.bjjflow.backend.auth;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface EmailVerificationCodeRepository extends JpaRepository<EmailVerificationCode, Long> {

    Optional<EmailVerificationCode> findFirstByUserIdAndUsedFalseOrderByCreatedAtDesc(Long userId);

    Optional<EmailVerificationCode> findFirstByUserIdOrderByCreatedAtDesc(Long userId);
}
