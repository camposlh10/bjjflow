package com.bjjflow.backend.auth;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.bjjflow.backend.common.ApiException;
import com.bjjflow.backend.email.EmailJobHandler;
import com.bjjflow.backend.jobs.JobQueue;
import com.bjjflow.backend.users.User;
import com.bjjflow.backend.users.UserRepository;

/**
 * Confirms that a person owns their account's email: a 6-digit code is emailed at sign-up
 * (and after an email change), and the app asks for it before letting them in. Only the
 * latest unused code counts; it lives 30 minutes and dies after 5 wrong guesses.
 */
@Service
public class EmailVerificationService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int TTL_MINUTES = 30;
    private static final int MAX_ATTEMPTS = 5;
    /** Minimum wait between two codes for the same account. */
    static final Duration RESEND_COOLDOWN = Duration.ofSeconds(60);

    private final UserRepository userRepository;
    private final EmailVerificationCodeRepository codeRepository;
    private final PasswordEncoder passwordEncoder;
    private final JobQueue jobQueue;
    /** Whether codes are asked for at all (see app.email.verification). */
    private final boolean required;

    public EmailVerificationService(UserRepository userRepository, EmailVerificationCodeRepository codeRepository,
            PasswordEncoder passwordEncoder, JobQueue jobQueue,
            @Value("${app.email.verification:auto}") String mode,
            @Value("${resend.api-key:}") String resendApiKey) {
        this.userRepository = userRepository;
        this.codeRepository = codeRepository;
        this.passwordEncoder = passwordEncoder;
        this.jobQueue = jobQueue;
        this.required = switch (mode.trim().toLowerCase()) {
            case "required" -> true;
            case "off" -> false;
            // auto: only when email can actually be delivered.
            default -> !resendApiKey.isBlank();
        };
    }

    /**
     * Marks the email unconfirmed and emails a fresh code. While codes aren't required
     * (no email delivery yet), the address counts as confirmed right away instead.
     */
    @Transactional
    public void startVerification(User user) {
        if (!required) {
            user.setEmailVerifiedAt(Instant.now());
            userRepository.save(user);
            return;
        }
        user.setEmailVerifiedAt(null);
        userRepository.save(user);
        sendCode(user);
    }

    /** Emails another code, unless the email is already confirmed or one went out a moment ago. */
    @Transactional
    public void resend(Long userId) {
        User user = requireUser(userId);
        if (user.getEmailVerifiedAt() != null) {
            return;
        }
        codeRepository.findFirstByUserIdOrderByCreatedAtDesc(userId)
                .filter(last -> last.getCreatedAt().isAfter(Instant.now().minus(RESEND_COOLDOWN)))
                .ifPresent(last -> {
                    throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "VERIFICATION_COOLDOWN",
                            "Wait a minute before asking for another code");
                });
        sendCode(user);
    }

    /** Confirms the email when the code matches; a wrong guess still counts against the code. */
    @Transactional(noRollbackFor = ApiException.class)
    public void verify(Long userId, String rawCode) {
        User user = requireUser(userId);
        if (user.getEmailVerifiedAt() != null) {
            return;
        }
        EmailVerificationCode code = codeRepository.findFirstByUserIdAndUsedFalseOrderByCreatedAtDesc(userId)
                .orElseThrow(EmailVerificationService::invalid);
        int attempts = code.getAttempts() == null ? 0 : code.getAttempts();
        if (code.getExpiresAt().isBefore(Instant.now()) || attempts >= MAX_ATTEMPTS) {
            throw invalid();
        }
        if (!passwordEncoder.matches(rawCode.trim(), code.getCodeHash())) {
            code.setAttempts(attempts + 1);
            codeRepository.save(code);
            throw invalid();
        }
        code.setUsed(true);
        codeRepository.save(code);
        markVerified(user);
    }

    /** For proofs of ownership that come from elsewhere (Google/Apple, a password reset code). */
    public void markVerified(User user) {
        if (user.getEmailVerifiedAt() == null) {
            user.setEmailVerifiedAt(Instant.now());
            userRepository.save(user);
        }
    }

    private void sendCode(User user) {
        String code = String.format("%06d", RANDOM.nextInt(1_000_000));
        EmailVerificationCode row = new EmailVerificationCode();
        row.setUserId(user.getId());
        row.setCodeHash(passwordEncoder.encode(code));
        row.setExpiresAt(Instant.now().plus(TTL_MINUTES, ChronoUnit.MINUTES));
        row.setUsed(false);
        row.setAttempts(0);
        codeRepository.save(row);
        // Sent by a background job: the request answers at once and delivery is retried.
        jobQueue.enqueue(EmailJobHandler.TYPE, Map.of(
                "to", user.getEmail(),
                "subject", "Seu código de confirmação — BJJ Flow",
                "html", emailHtml(code)));
    }

    private User requireUser(Long userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "USER_NOT_FOUND", "User not found"));
    }

    private static ApiException invalid() {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_VERIFICATION_CODE",
                "Invalid or expired verification code");
    }

    private static String emailHtml(String code) {
        return """
                <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto">
                  <h2 style="color:#E63946">BJJ Flow</h2>
                  <p>Oss! Use o código abaixo para confirmar seu e-mail. Ele expira em 30 minutos.</p>
                  <p style="font-size:32px;font-weight:bold;letter-spacing:6px">%s</p>
                  <p style="color:#777;font-size:13px">Se você não criou uma conta no BJJ Flow, ignore este e-mail.</p>
                  <hr style="border:none;border-top:1px solid #eee;margin:20px 0">
                  <p style="color:#777;font-size:13px">Use this code to confirm your email for BJJ Flow. It expires in 30 minutes.</p>
                </div>
                """.formatted(code);
    }
}
