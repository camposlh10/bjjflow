package com.bjjflow.backend.gyms;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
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

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GymJoinRequestFlowTest {

    @Autowired
    private MockMvc mockMvc;

    private String register(String email) throws Exception {
        var result = mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "%s", "password": "senha-forte-123", "displayName": "Pedido Teste",
                         "age": 30, "beltSlug": "adult-white", "stripes": 0}
                        """.formatted(email)))
                .andExpect(status().isOk()).andReturn();
        return "Bearer " + JsonPath.read(result.getResponse().getContentAsString(), "$.accessToken");
    }

    @Test
    void someoneFindsAGymAsksToJoinAndStaffApprovesOrDeclines() throws Exception {
        String owner = register("join-owner@bjjflow.com");
        String ana = register("join-ana@bjjflow.com");
        String beto = register("join-beto@bjjflow.com");
        var created = mockMvc.perform(post("/api/v1/gyms").header("Authorization", owner)
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\": \"Equipe Pedido\"}"))
                .andExpect(status().isOk()).andReturn();
        long gymId = ((Number) JsonPath.read(created.getResponse().getContentAsString(), "$.id")).longValue();

        // The preview anyone can open.
        mockMvc.perform(get("/api/v1/gyms/" + gymId + "/preview").header("Authorization", ana))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Equipe Pedido"))
                .andExpect(jsonPath("$.memberCount").value(1))
                .andExpect(jsonPath("$.myRequest").doesNotExist())
                .andExpect(jsonPath("$.alreadyInAGym").value(false));

        // Ana asks (twice: still one request); students can't see the requests, staff can.
        mockMvc.perform(post("/api/v1/gyms/" + gymId + "/join-requests").header("Authorization", ana)
                .contentType(MediaType.APPLICATION_JSON).content("{\"message\": \"Treino às terças\"}"))
                .andExpect(jsonPath("$.myRequest").value("PENDING"));
        mockMvc.perform(post("/api/v1/gyms/" + gymId + "/join-requests").header("Authorization", ana))
                .andExpect(jsonPath("$.myRequest").value("PENDING"));
        mockMvc.perform(post("/api/v1/gyms/" + gymId + "/join-requests").header("Authorization", beto))
                .andExpect(jsonPath("$.myRequest").value("PENDING"));
        var pending = mockMvc.perform(get("/api/v1/gyms/me/join-requests").header("Authorization", owner))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].message").value("Treino às terças"))
                .andReturn();
        String json = pending.getResponse().getContentAsString();
        long anaRequest = ((Number) JsonPath.read(json, "$[0].id")).longValue();
        long betoRequest = ((Number) JsonPath.read(json, "$[1].id")).longValue();

        // Approve Ana: she's a student now.
        mockMvc.perform(post("/api/v1/gyms/me/join-requests/" + anaRequest + "/approve").header("Authorization", owner))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/v1/gyms/me").header("Authorization", ana))
                .andExpect(jsonPath("$.id").value(gymId))
                .andExpect(jsonPath("$.role").value("MEMBER"));
        // A student can't approve anything.
        mockMvc.perform(get("/api/v1/gyms/me/join-requests").header("Authorization", ana))
                .andExpect(status().isForbidden());

        // Decline Beto: he sees it, and can ask again later.
        mockMvc.perform(post("/api/v1/gyms/me/join-requests/" + betoRequest + "/decline").header("Authorization", owner))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/v1/gyms/" + gymId + "/preview").header("Authorization", beto))
                .andExpect(jsonPath("$.myRequest").value("DECLINED"));
        mockMvc.perform(post("/api/v1/gyms/" + gymId + "/join-requests").header("Authorization", beto))
                .andExpect(jsonPath("$.myRequest").value("PENDING"));
        mockMvc.perform(delete("/api/v1/gyms/" + gymId + "/join-requests/mine").header("Authorization", beto))
                .andExpect(jsonPath("$.myRequest").doesNotExist());
        mockMvc.perform(get("/api/v1/gyms/me/join-requests").header("Authorization", owner))
                .andExpect(jsonPath("$.length()").value(0));
    }
}
