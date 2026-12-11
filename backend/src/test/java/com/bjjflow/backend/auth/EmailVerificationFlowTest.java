package com.bjjflow.backend.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.bjjflow.backend.email.EmailSender;
import com.jayway.jsonpath.JsonPath;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@org.springframework.transaction.annotation.Transactional
class EmailVerificationFlowTest {

    private static final String PASSWORD = "senha-forte-123";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private EmailSender emailSender;

    /** Registers and returns the access token. */
    private String register(String email) throws Exception {
        String body = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "%s", "password": "%s", "displayName": "Verify User",
                         "age": 30, "beltSlug": "adult-blue", "stripes": 0}
                        """.formatted(email, PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.emailVerified").value(false))
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.accessToken");
    }

    /** The code in the latest confirmation email sent to this address. */
    private String lastCode(String email) {
        ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
        verify(emailSender, atLeastOnce()).send(eq(email), contains("confirmação"), html.capture());
        List<String> all = html.getAllValues();
        Matcher m = Pattern.compile("(\\d{6})").matcher(all.get(all.size() - 1));
        assertThat(m.find()).as("email should contain a 6-digit code").isTrue();
        return m.group(1);
    }

    private org.springframework.test.web.servlet.ResultActions verifyEmail(String token, String code) throws Exception {
        return mockMvc.perform(post("/api/v1/users/me/verify-email")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"" + code + "\"}"));
    }

    private static String wrong(String code) {
        return code.equals("000000") ? "111111" : "000000";
    }

    @Test
    void signUpEmailsACodeThatConfirmsTheEmail() throws Exception {
        String email = "verify@bjjflow.com";
        String token = register(email);
        String code = lastCode(email);

        verifyEmail(token, wrong(code))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_VERIFICATION_CODE"));

        verifyEmail(token, code)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailVerified").value(true));

        mockMvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + token))
                .andExpect(jsonPath("$.emailVerified").value(true));
        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"" + PASSWORD + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.emailVerified").value(true));
    }

    @Test
    void resendWaitsAMinuteBetweenCodes() throws Exception {
        String token = register("cooldown@bjjflow.com");

        mockMvc.perform(post("/api/v1/users/me/verify-email/resend").header("Authorization", "Bearer " + token))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("VERIFICATION_COOLDOWN"));
    }

    @Test
    void codeDiesAfterFiveWrongGuesses() throws Exception {
        String email = "guesses@bjjflow.com";
        String token = register(email);
        String code = lastCode(email);

        for (int i = 0; i < 5; i++) {
            verifyEmail(token, wrong(code)).andExpect(status().isBadRequest());
        }
        verifyEmail(token, code).andExpect(status().isBadRequest());
    }

    @Test
    void passwordResetAlsoConfirmsTheEmail() throws Exception {
        String email = "reset-verifies@bjjflow.com";
        register(email);

        mockMvc.perform(post("/api/v1/auth/forgot-password")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"" + email + "\"}"))
                .andExpect(status().isOk());
        ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
        verify(emailSender).send(eq(email), contains("redefinição"), html.capture());
        Matcher m = Pattern.compile("(\\d{6})").matcher(html.getValue());
        assertThat(m.find()).isTrue();

        mockMvc.perform(post("/api/v1/auth/reset-password")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"code\":\"" + m.group(1)
                        + "\",\"newPassword\":\"nova-senha-456\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"" + email + "\",\"password\":\"nova-senha-456\"}"))
                .andExpect(jsonPath("$.user.emailVerified").value(true));
    }

    @Test
    void changingTheEmailAsksToConfirmTheNewOne() throws Exception {
        String token = register("old-address@bjjflow.com");
        verifyEmail(token, lastCode("old-address@bjjflow.com")).andExpect(status().isOk());

        String newEmail = "new-address@bjjflow.com";
        mockMvc.perform(put("/api/v1/users/me/email")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"password\":\"" + PASSWORD + "\",\"email\":\"" + newEmail + "\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/users/me").header("Authorization", "Bearer " + token))
                .andExpect(jsonPath("$.emailVerified").value(false));
        verifyEmail(token, lastCode(newEmail))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailVerified").value(true));
    }
}
