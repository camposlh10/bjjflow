package com.bjjflow.backend.checkins;

import static org.hamcrest.Matchers.hasItem;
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

/** A training's title and description reach the feed, and can be fixed later. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CheckInTitleFlowTest {

    @Autowired
    private MockMvc mockMvc;

    private String register(String email) throws Exception {
        var result = mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "%s", "password": "senha-forte-123", "displayName": "Titulo Teste",
                         "age": 30, "beltSlug": "adult-blue", "stripes": 0}
                        """.formatted(email)))
                .andExpect(status().isOk()).andReturn();
        return "Bearer " + JsonPath.read(result.getResponse().getContentAsString(), "$.accessToken");
    }

    @Test
    void titleAndLongDescriptionShowOnTheFeed() throws Exception {
        String me = register("title-me@bjjflow.com");
        LocalDate sp = LocalDate.now(ZoneId.of("America/Sao_Paulo"));
        LocalDate today = sp.isAfter(LocalDate.now()) ? LocalDate.now() : sp;
        String longDescription = "Drill de passagem. ".repeat(60).trim(); // ~1100 chars, over the old 500 limit

        var created = mockMvc.perform(post("/api/v1/checkins").header("Authorization", me)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\": \"" + today + "\", \"sessionType\": \"GI\", \"durationMinutes\": 90, "
                        + "\"title\": \"  Rola pesado de sexta  \", \"notes\": \"" + longDescription + "\", "
                        + "\"visibility\": \"PUBLIC\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Rola pesado de sexta"))
                .andExpect(jsonPath("$.notes").value(longDescription))
                .andReturn();
        long id = ((Number) JsonPath.read(created.getResponse().getContentAsString(), "$.id")).longValue();

        mockMvc.perform(get("/api/v1/feed").header("Authorization", me))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.checkInId == " + id + ")].title").value(hasItem("Rola pesado de sexta")))
                .andExpect(jsonPath("$.items[?(@.checkInId == " + id + ")].notes").value(hasItem(longDescription)));

        // Editing replaces it; a blank title clears it.
        mockMvc.perform(put("/api/v1/checkins/" + id).header("Authorization", me)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\": \"" + today + "\", \"sessionType\": \"GI\", \"durationMinutes\": 90, "
                        + "\"title\": \"Open mat de sábado\", \"notes\": \"Curto\", \"visibility\": \"PUBLIC\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Open mat de sábado"));
        mockMvc.perform(put("/api/v1/checkins/" + id).header("Authorization", me)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\": \"" + today + "\", \"title\": \"   \", \"visibility\": \"PUBLIC\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").doesNotExist());

        // Titles are capped at 80 characters.
        mockMvc.perform(post("/api/v1/checkins").header("Authorization", me)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\": \"" + today + "\", \"title\": \"" + "x".repeat(81) + "\"}"))
                .andExpect(status().isBadRequest());

        // Leave the shared feed as other tests expect it.
        mockMvc.perform(delete("/api/v1/checkins/" + id).header("Authorization", me))
                .andExpect(status().is2xxSuccessful());
    }
}
