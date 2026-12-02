package com.bjjflow.backend.feed;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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

/** A profile's Treinos tab and its weekly chart / month calendar. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@org.springframework.transaction.annotation.Transactional
class UserSessionsFlowTest {

    @Autowired
    private MockMvc mockMvc;

    private record Account(String token, long id) {
        String bearer() {
            return "Bearer " + token;
        }
    }

    private Account register(String email) throws Exception {
        String json = mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "%s", "password": "senha-forte-123", "displayName": "%s",
                         "age": 26, "beltSlug": "adult-blue", "stripes": 0}
                        """.formatted(email, email.split("@")[0])))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return new Account(JsonPath.read(json, "$.accessToken"), ((Number) JsonPath.read(json, "$.user.id")).longValue());
    }

    private void checkIn(Account a, LocalDate date, String type, int minutes, String visibility) throws Exception {
        mockMvc.perform(post("/api/v1/checkins").header("Authorization", a.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"date": "%s", "sessionType": "%s", "durationMinutes": %d, "visibility": "%s"}
                        """.formatted(date, type, minutes, visibility)))
                .andExpect(status().isOk());
    }

    @Test
    void othersSeePublicSessionsOnlyYouSeeAllYourDays() throws Exception {
        Account athlete = register("sessions-athlete@bjjflow.com");
        Account viewer = register("sessions-viewer@bjjflow.com");
        LocalDate today = LocalDate.now();
        checkIn(athlete, today.minusDays(9), "GI", 60, "PUBLIC");
        checkIn(athlete, today.minusDays(2), "NOGI", 90, "PRIVATE");
        checkIn(athlete, today, "NOGI", 75, "PUBLIC");

        String from = today.minusDays(84).toString();

        // Treinos tab: public sessions, newest first.
        mockMvc.perform(get("/api/v1/feed/users/" + athlete.id()).header("Authorization", viewer.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].durationMinutes").value(75))
                .andExpect(jsonPath("$.items[0].author.id").value(athlete.id()));

        // Chart days as someone else sees them: the private session is left out.
        mockMvc.perform(get("/api/v1/feed/users/" + athlete.id() + "/days").param("from", from)
                .header("Authorization", viewer.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].sessionType").value("GI"))
                .andExpect(jsonPath("$[1].date").value(today.toString()));

        // Your own: every session in the window, private included, oldest first.
        mockMvc.perform(get("/api/v1/feed/users/" + athlete.id() + "/days").param("from", "2000-01-01")
                .header("Authorization", athlete.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[1].durationMinutes").value(90));
    }

    @Test
    void privateAccountsShowSessionsToFollowersOnly() throws Exception {
        Account hidden = register("sessions-hidden@bjjflow.com");
        Account stranger = register("sessions-stranger@bjjflow.com");
        Account fan = register("sessions-fan@bjjflow.com");
        checkIn(hidden, LocalDate.now(), "GI", 60, "PUBLIC");
        mockMvc.perform(put("/api/v1/users/me/settings").header("Authorization", hidden.bearer())
                .contentType(MediaType.APPLICATION_JSON).content("{\"privateAccount\": true}"))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/users/" + hidden.id() + "/follow").header("Authorization", fan.bearer()))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/feed/users/" + hidden.id()).header("Authorization", stranger.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(0));
        mockMvc.perform(get("/api/v1/feed/users/" + hidden.id() + "/days").header("Authorization", stranger.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        mockMvc.perform(get("/api/v1/feed/users/" + hidden.id()).header("Authorization", fan.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1));
        mockMvc.perform(get("/api/v1/feed/users/" + hidden.id() + "/days").header("Authorization", fan.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void unknownUserIsNotFound() throws Exception {
        Account viewer = register("sessions-lost@bjjflow.com");
        mockMvc.perform(get("/api/v1/feed/users/987654321").header("Authorization", viewer.bearer()))
                .andExpect(status().isNotFound());
    }
}
