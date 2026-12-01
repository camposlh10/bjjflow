package com.bjjflow.backend.checkins;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneId;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import com.jayway.jsonpath.JsonPath;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CheckInEditFlowTest {

    @Autowired
    private MockMvc mockMvc;

    private String register(String email) throws Exception {
        var result = mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "%s", "password": "senha-forte-123", "displayName": "Edita Teste",
                         "age": 30, "beltSlug": "adult-blue", "stripes": 0}
                        """.formatted(email)))
                .andExpect(status().isOk()).andReturn();
        return "Bearer " + JsonPath.read(result.getResponse().getContentAsString(), "$.accessToken");
    }

    private long checkIn(String bearer, LocalDate date) throws Exception {
        var result = mockMvc.perform(post("/api/v1/checkins").header("Authorization", bearer)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\": \"" + date + "\", \"sessionType\": \"GI\", \"durationMinutes\": 60}"))
                .andExpect(status().isOk()).andReturn();
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.id")).longValue();
    }

    @Test
    void aTrainingCanBeFixedOrDeletedAndTheStreakAndRatingFollow() throws Exception {
        String me = register("edit-me@bjjflow.com");
        String other = register("edit-other@bjjflow.com");
        // A day both the server and the app's São Paulo clock accept.
        LocalDate sp = LocalDate.now(ZoneId.of("America/Sao_Paulo"));
        LocalDate today = sp.isAfter(LocalDate.now()) ? LocalDate.now() : sp;
        long yesterdayId = checkIn(me, today.minusDays(1));
        long todayId = checkIn(me, today);
        mockMvc.perform(get("/api/v1/users/me/stats").header("Authorization", me))
                .andExpect(jsonPath("$.currentStreak").value(2));
        mockMvc.perform(get("/api/v1/compete/me").header("Authorization", me))
                .andExpect(jsonPath("$.rating").value(1010));

        // Nobody else can touch it.
        mockMvc.perform(delete("/api/v1/checkins/" + todayId).header("Authorization", other))
                .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/v1/checkins/" + todayId).header("Authorization", other)
                .contentType(MediaType.APPLICATION_JSON).content("{\"date\": \"" + today + "\"}"))
                .andExpect(status().isNotFound());

        // Fixing the details keeps the day, the streak and the rating.
        mockMvc.perform(put("/api/v1/checkins/" + todayId).header("Authorization", me)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\": \"" + today + "\", \"sessionType\": \"NOGI\", \"durationMinutes\": 90, "
                        + "\"notes\": \"Passagem de guarda\", \"visibility\": \"PUBLIC\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sessionType").value("NOGI"))
                .andExpect(jsonPath("$.durationMinutes").value(90))
                .andExpect(jsonPath("$.notes").value("Passagem de guarda"))
                .andExpect(jsonPath("$.visibility").value("PUBLIC"));
        mockMvc.perform(get("/api/v1/compete/me").header("Authorization", me))
                .andExpect(jsonPath("$.rating").value(1010));

        // Deleting today's: the day's points go, the streak shortens.
        mockMvc.perform(delete("/api/v1/checkins/" + todayId).header("Authorization", me))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/v1/compete/me").header("Authorization", me))
                .andExpect(jsonPath("$.rating").value(1005));
        mockMvc.perform(get("/api/v1/users/me/stats").header("Authorization", me))
                .andExpect(jsonPath("$.checkedInToday").value(false))
                .andExpect(jsonPath("$.currentStreak").value(1));

        // Moving yesterday's to today: yesterday loses its points, today earns them.
        mockMvc.perform(put("/api/v1/checkins/" + yesterdayId).header("Authorization", me)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\": \"" + today + "\", \"sessionType\": \"GI\", \"durationMinutes\": 60}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.date").value(today.toString()));
        mockMvc.perform(get("/api/v1/compete/me").header("Authorization", me))
                .andExpect(jsonPath("$.rating").value(1005));
        mockMvc.perform(get("/api/v1/users/me/stats").header("Authorization", me))
                .andExpect(jsonPath("$.checkedInToday").value(true))
                .andExpect(jsonPath("$.currentStreak").value(1));

        // Not into the future.
        mockMvc.perform(put("/api/v1/checkins/" + yesterdayId).header("Authorization", me)
                .contentType(MediaType.APPLICATION_JSON).content("{\"date\": \"" + today.plusDays(2) + "\"}"))
                .andExpect(status().isBadRequest());
    }
}
