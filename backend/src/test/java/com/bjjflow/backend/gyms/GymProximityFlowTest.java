package com.bjjflow.backend.gyms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import com.jayway.jsonpath.JsonPath;

/** Nearest gyms first for someone looking for one, and gyms' posts on the global feed. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@org.springframework.transaction.annotation.Transactional
class GymProximityFlowTest {

    @Autowired
    private MockMvc mockMvc;

    private String register(String email) throws Exception {
        String json = mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "%s", "password": "senha-forte-123", "displayName": "%s",
                         "age": 26, "beltSlug": "adult-blue", "stripes": 0}
                        """.formatted(email, email.split("@")[0])))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + JsonPath.read(json, "$.accessToken");
    }

    /** Creates a gym and returns its invite code. */
    private String createGym(String auth, String body) throws Exception {
        String json = mockMvc.perform(post("/api/v1/gyms").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, "$.inviteCode");
    }

    @Test
    void nearestGymsComeFirstWithTheirDistance() throws Exception {
        String paulista = register("near-paulista@bjjflow.com");
        String vilaMariana = register("near-vila@bjjflow.com");
        String rio = register("near-rio@bjjflow.com");
        String seeker = register("near-seeker@bjjflow.com");

        // Located when created...
        createGym(paulista, """
                {"name": "Paulista BJJ", "city": "São Paulo", "latitude": -23.5614, "longitude": -46.6559}""");
        // ...or later, by its staff.
        String code = createGym(vilaMariana, """
                {"name": "Vila Mariana BJJ", "city": "São Paulo"}""");
        mockMvc.perform(put("/api/v1/gyms/me/location").header("Authorization", vilaMariana)
                .contentType(MediaType.APPLICATION_JSON).content("{\"latitude\": -23.5874, \"longitude\": -46.6376}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.latitude").value(-23.5874));
        // Too far to count as near (Rio, ~360 km).
        createGym(rio, """
                {"name": "Rio BJJ", "city": "Rio de Janeiro", "latitude": -22.9068, "longitude": -43.1729}""");

        // From Sé: Paulista (~2.5 km), then Vila Mariana (~4 km), each with its distance.
        String json = mockMvc.perform(get("/api/v1/gyms/suggestions").header("Authorization", seeker)
                .param("lat", "-23.5505").param("lng", "-46.6333"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("Paulista BJJ"))
                .andExpect(jsonPath("$[1].name").value("Vila Mariana BJJ"))
                .andReturn().getResponse().getContentAsString();
        double first = ((Number) JsonPath.read(json, "$[0].distanceKm")).doubleValue();
        double second = ((Number) JsonPath.read(json, "$[1].distanceKm")).doubleValue();
        assertThat(first).isBetween(1.5, 3.5);
        assertThat(second).isBetween(first, 6.0);
        // The far gym can still be listed after them (biggest gyms), with its real distance.
        List<Number> rioKm = JsonPath.read(json, "$[?(@.name == 'Rio BJJ')].distanceKm");
        rioKm.forEach(km -> assertThat(km.doubleValue()).isGreaterThan(300));

        // Without a location: the same list, no distances.
        mockMvc.perform(get("/api/v1/gyms/suggestions").header("Authorization", seeker))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].distanceKm").doesNotExist());

        // Only staff place their gym.
        String student = register("near-student@bjjflow.com");
        mockMvc.perform(post("/api/v1/gyms/join").header("Authorization", student)
                .contentType(MediaType.APPLICATION_JSON).content("{\"inviteCode\": \"%s\"}".formatted(code)))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/v1/gyms/me/location").header("Authorization", student)
                .contentType(MediaType.APPLICATION_JSON).content("{\"latitude\": 0, \"longitude\": 0}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void staffCanShowAPostOnTheGlobalFeed() throws Exception {
        String owner = register("public-owner@bjjflow.com");
        String student = register("public-student@bjjflow.com");
        String outsider = register("public-outsider@bjjflow.com");
        String code = createGym(owner, "{\"name\": \"Comunidade BJJ\", \"city\": \"Recife\"}");
        mockMvc.perform(post("/api/v1/gyms/join").header("Authorization", student)
                .contentType(MediaType.APPLICATION_JSON).content("{\"inviteCode\": \"%s\"}".formatted(code)))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/gyms/posts").header("Authorization", owner)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\": \"Seminário no sábado, aberto a todos\", \"publicFeed\": true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.publicFeed").value(true));
        // A student's post stays on the gym wall; they can't send one to the community.
        mockMvc.perform(post("/api/v1/gyms/posts").header("Authorization", student)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"content\": \"Bora!\", \"publicFeed\": true}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/v1/gyms/posts").header("Authorization", student)
                .contentType(MediaType.APPLICATION_JSON).content("{\"content\": \"Bora!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.publicFeed").value(false));

        // Someone from outside sees the gym's post on the global feed, under the gym's name.
        mockMvc.perform(get("/api/v1/feed").header("Authorization", outsider))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.gymPosts.length()").value(1))
                .andExpect(jsonPath("$.gymPosts[0].gym.name").value("Comunidade BJJ"))
                .andExpect(jsonPath("$.gymPosts[0].content").value("Seminário no sábado, aberto a todos"))
                .andExpect(jsonPath("$.gymPosts[0].authorName").value("public-owner"));
        // "Seguindo" stays people only.
        mockMvc.perform(get("/api/v1/feed").param("scope", "following").header("Authorization", outsider))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.gymPosts.length()").value(0));
    }
}
