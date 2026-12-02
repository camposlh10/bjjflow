package com.bjjflow.backend.config;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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

import com.jayway.jsonpath.JsonPath;

/** Redis configured but unreachable: the API keeps answering from the database. */
@SpringBootTest(properties = {
        "spring.cache.type=redis",
        // Nothing listens here.
        "spring.data.redis.url=redis://127.0.0.1:6390" })
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CacheRedisDownTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void requestsStillWorkWhenRedisIsDown() throws Exception {
        var result = mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "cache-down@bjjflow.com", "password": "senha-forte-123", "displayName": "Sem Redis",
                         "age": 30, "beltSlug": "adult-blue", "stripes": 0}
                        """))
                .andExpect(status().isOk()).andReturn();
        String me = "Bearer " + JsonPath.read(result.getResponse().getContentAsString(), "$.accessToken");

        mockMvc.perform(get("/api/v1/users/me/stats").header("Authorization", me))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCheckIns").value(0));
        mockMvc.perform(get("/api/v1/home").header("Authorization", me))
                .andExpect(status().isOk());
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }
}
