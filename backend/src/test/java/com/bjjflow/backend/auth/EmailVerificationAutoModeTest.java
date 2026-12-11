package com.bjjflow.backend.auth;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** Without a way to send email (no Resend key), "auto" never asks new accounts for a code. */
@SpringBootTest(properties = "app.email.verification=auto")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class EmailVerificationAutoModeTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void signUpIsConfirmedRightAwayWhileEmailCantBeSent() throws Exception {
        mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "auto-mode@bjjflow.com", "password": "senha-forte-123", "displayName": "Auto Mode",
                         "age": 30, "beltSlug": "adult-white", "stripes": 0}
                        """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.emailVerified").value(true));
    }
}
