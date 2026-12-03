package com.bjjflow.backend.users;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import com.jayway.jsonpath.JsonPath;

/** Deleting your account in the app: what goes, what stays, and that there's no way back in. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@org.springframework.transaction.annotation.Transactional
class AccountDeletionFlowTest {

    @Autowired
    private MockMvc mockMvc;

    private record Account(String auth, String refresh, long id) {
    }

    private Account register(String email) throws Exception {
        String json = mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "%s", "password": "senha-forte-123", "displayName": "%s",
                         "age": 26, "beltSlug": "adult-blue", "stripes": 0}
                        """.formatted(email, email.split("@")[0])))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String auth = "Bearer " + JsonPath.read(json, "$.accessToken");
        String me = mockMvc.perform(get("/api/v1/users/me").header("Authorization", auth))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return new Account(auth, JsonPath.read(json, "$.refreshToken"), ((Number) JsonPath.read(me, "$.id")).longValue());
    }

    @Test
    void deletingTheAccountRemovesItsDataAndSignsItOut() throws Exception {
        Account leaving = register("leaving@bjjflow.com");
        Account friend = register("friend@bjjflow.com");

        // Some life on the account: a training, follows both ways, a conversation.
        mockMvc.perform(post("/api/v1/checkins").header("Authorization", leaving.auth())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\": \"" + LocalDate.now() + "\", \"sessionType\": \"GI\", \"durationMinutes\": 60, \"visibility\": \"PUBLIC\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/users/" + friend.id() + "/follow").header("Authorization", leaving.auth()))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/users/" + leaving.id() + "/follow").header("Authorization", friend.auth()))
                .andExpect(status().isOk());
        String conv = mockMvc.perform(post("/api/v1/conversations").header("Authorization", leaving.auth())
                .contentType(MediaType.APPLICATION_JSON).content("{\"userId\": %d}".formatted(friend.id())))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        mockMvc.perform(post("/api/v1/conversations/" + JsonPath.read(conv, "$.id") + "/messages")
                .header("Authorization", leaving.auth())
                .contentType(MediaType.APPLICATION_JSON).content("{\"content\": \"Oi!\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(delete("/api/v1/users/me").header("Authorization", leaving.auth()))
                .andExpect(status().isNoContent());

        // No way back in: not with the password, not with the old refresh token.
        mockMvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"leaving@bjjflow.com\", \"password\": \"senha-forte-123\"}"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/auth/refresh").contentType(MediaType.APPLICATION_JSON)
                .content("{\"refreshToken\": \"%s\"}".formatted(leaving.refresh())))
                .andExpect(status().isUnauthorized());

        // Gone from the friend's world: not followed, not following, not findable, no chat.
        mockMvc.perform(get("/api/v1/users/" + friend.id() + "/profile").header("Authorization", friend.auth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.followers").value(0))
                .andExpect(jsonPath("$.following").value(0));
        mockMvc.perform(get("/api/v1/users/search").param("q", "leaving").header("Authorization", friend.auth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(get("/api/v1/conversations").header("Authorization", friend.auth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        // What's left is an empty shell.
        mockMvc.perform(get("/api/v1/users/" + leaving.id() + "/profile").header("Authorization", friend.auth()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value(AccountDeletionService.DELETED_NAME));

        // Deleting twice isn't a thing.
        mockMvc.perform(delete("/api/v1/users/me").header("Authorization", leaving.auth()))
                .andExpect(status().isNotFound());
    }

    @Test
    void theOnlyOwnerOfAGymWithMembersMustHandItOverFirst() throws Exception {
        Account owner = register("owner-leaving@bjjflow.com");
        Account member = register("member-staying@bjjflow.com");
        String gym = mockMvc.perform(post("/api/v1/gyms").header("Authorization", owner.auth())
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\": \"Leaving BJJ\", \"city\": \"Santos\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        mockMvc.perform(post("/api/v1/gyms/join").header("Authorization", member.auth())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"inviteCode\": \"%s\"}".formatted((String) JsonPath.read(gym, "$.inviteCode"))))
                .andExpect(status().isOk());

        mockMvc.perform(delete("/api/v1/users/me").header("Authorization", owner.auth()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LAST_GYM_OWNER"));

        // A member can always leave; then the owner, alone, can too.
        mockMvc.perform(delete("/api/v1/users/me").header("Authorization", member.auth()))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/v1/users/me").header("Authorization", owner.auth()))
                .andExpect(status().isNoContent());
    }
}
