package com.bjjflow.backend.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.cache.CacheManager;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import com.bjjflow.backend.checkins.CheckInDtos.StatsResponse;
import com.bjjflow.backend.compete.CompeteDtos.PlayerDto;
import com.bjjflow.backend.compete.CompeteDtos.RankingDto;
import com.bjjflow.backend.compete.CompeteDtos.RankingEntryDto;
import com.bjjflow.backend.techniques.TechniqueDtos.CategoryDto;
import com.jayway.jsonpath.JsonPath;

import tools.jackson.databind.json.JsonMapper;

/**
 * With the cache on, a user's stats are served from it and every change that
 * moves them (training logged, fixed or deleted, weekly goal, body weight)
 * clears the entry, so the next read is current. Runs with the in-memory cache;
 * production uses Redis through the same annotations.
 */
@SpringBootTest(properties = "spring.cache.type=simple")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class CacheFlowTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CacheManager cacheManager;

    @Autowired
    private JsonMapper json;

    private String register(String email) throws Exception {
        var result = mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "%s", "password": "senha-forte-123", "displayName": "Cache Teste",
                         "age": 30, "beltSlug": "adult-blue", "stripes": 0}
                        """.formatted(email)))
                .andExpect(status().isOk()).andReturn();
        return "Bearer " + JsonPath.read(result.getResponse().getContentAsString(), "$.accessToken");
    }

    private long userId(String bearer) throws Exception {
        var result = mockMvc.perform(get("/api/v1/users/me").header("Authorization", bearer)).andReturn();
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.id")).longValue();
    }

    @Test
    void statsAreCachedAndEveryChangeRefreshesThem() throws Exception {
        String me = register("cache-me@bjjflow.com");
        long id = userId(me);
        String key = id + ":" + LocalDate.now();
        LocalDate today = LocalDate.now();

        mockMvc.perform(get("/api/v1/users/me/stats").header("Authorization", me))
                .andExpect(jsonPath("$.totalCheckIns").value(0));
        assertThat(cacheManager.getCache(CacheConfig.STATS).get(key)).isNotNull();

        // Logging a training clears the entry; the next read shows it.
        var created = mockMvc.perform(post("/api/v1/checkins").header("Authorization", me)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\": \"" + today + "\", \"sessionType\": \"GI\", \"durationMinutes\": 60}"))
                .andExpect(status().isOk()).andReturn();
        long checkInId = ((Number) JsonPath.read(created.getResponse().getContentAsString(), "$.id")).longValue();
        assertThat(cacheManager.getCache(CacheConfig.STATS).get(key)).isNull();
        mockMvc.perform(get("/api/v1/users/me/stats").header("Authorization", me))
                .andExpect(jsonPath("$.totalCheckIns").value(1))
                .andExpect(jsonPath("$.weeklyMinutes").value(60))
                .andExpect(jsonPath("$.checkedInToday").value(true));

        // Fixing it.
        mockMvc.perform(put("/api/v1/checkins/" + checkInId).header("Authorization", me)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\": \"" + today + "\", \"durationMinutes\": 90}"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/users/me/stats").header("Authorization", me))
                .andExpect(jsonPath("$.weeklyMinutes").value(90));

        // The weekly goal.
        mockMvc.perform(put("/api/v1/users/me/weekly-goal").header("Authorization", me)
                .contentType(MediaType.APPLICATION_JSON).content("{\"weeklyGoal\": 5}"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/users/me/stats").header("Authorization", me))
                .andExpect(jsonPath("$.weeklyGoal").value(5));

        // Body weight (calories follow it).
        mockMvc.perform(put("/api/v1/users/me/onboarding").header("Authorization", me)
                .contentType(MediaType.APPLICATION_JSON).content("{\"weightKg\": 80}"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/users/me/stats").header("Authorization", me))
                .andExpect(jsonPath("$.weeklyCalories").value(1200));

        // Deleting it.
        mockMvc.perform(delete("/api/v1/checkins/" + checkInId).header("Authorization", me))
                .andExpect(status().is2xxSuccessful());
        mockMvc.perform(get("/api/v1/users/me/stats").header("Authorization", me))
                .andExpect(jsonPath("$.totalCheckIns").value(0))
                .andExpect(jsonPath("$.checkedInToday").value(false));

        // The home screen goes through the same cache.
        mockMvc.perform(get("/api/v1/home").header("Authorization", me))
                .andExpect(jsonPath("$.stats.weeklyGoal").value(5));
    }

    @Test
    void cachedValuesComeBackFromJsonAsTheirOwnTypes() throws Exception {
        var stats = new StatsResponse(3, 7, 40, 52, 4, 2, true,
                List.of(true, false, true, false, false, false, false), 12, 120, 90, 1200L);
        var statsType = json.constructType(StatsResponse.class);
        assertThat(new CacheConfig.TypedJson<StatsResponse>(json, statsType)
                .deserialize(new CacheConfig.TypedJson<StatsResponse>(json, statsType).serialize(stats)))
                .isEqualTo(stats);

        var categories = List.of(new CategoryDto("Guard", 12), new CategoryDto("Passing", 9));
        var listType = json.getTypeFactory().constructCollectionType(List.class, CategoryDto.class);
        var listJson = new CacheConfig.TypedJson<List<CategoryDto>>(json, listType);
        assertThat(listJson.deserialize(listJson.serialize(categories))).isEqualTo(categories);

        var rankingType = json.constructType(RankingDto.class);
        var rankingJson = new CacheConfig.TypedJson<RankingDto>(json, rankingType);
        var empty = new RankingDto("gym", false, List.<RankingEntryDto>of());
        assertThat(rankingJson.deserialize(rankingJson.serialize(empty))).isEqualTo(empty);

        // A real ranking, with a player in it, as the server builds it.
        String me = register("cache-ranking@bjjflow.com");
        mockMvc.perform(get("/api/v1/compete/ranking").param("scope", "following").header("Authorization", me))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entries[0].me").value(true));
        var cached = cacheManager.getCache(CacheConfig.COMPETE_RANKING).get(userId(me) + ":following");
        assertThat(cached).isNotNull();
        RankingDto ranking = (RankingDto) cached.get();
        assertThat(ranking.entries().get(0).player()).isInstanceOf(PlayerDto.class);
        assertThat(rankingJson.deserialize(rankingJson.serialize(ranking))).isEqualTo(ranking);
    }
}
