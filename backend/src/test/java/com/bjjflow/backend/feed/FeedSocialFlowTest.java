package com.bjjflow.backend.feed;

import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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

/** The Instagram-style card: follow flag, "liked by", reposts on Seguindo, likers list and send in chat. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FeedSocialFlowTest {

    @Autowired
    private MockMvc mockMvc;

    private record Person(String bearer, long id) {
    }

    private Person register(String email, String name) throws Exception {
        var result = mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "%s", "password": "senha-forte-123", "displayName": "%s",
                         "age": 30, "beltSlug": "adult-blue", "stripes": 0}
                        """.formatted(email, name)))
                .andExpect(status().isOk()).andReturn();
        String json = result.getResponse().getContentAsString();
        return new Person("Bearer " + JsonPath.read(json, "$.accessToken"),
                ((Number) JsonPath.read(json, "$.user.id")).longValue());
    }

    private void follow(Person who, Person whom) throws Exception {
        mockMvc.perform(post("/api/v1/users/" + whom.id() + "/follow").header("Authorization", who.bearer()))
                .andExpect(status().isOk());
    }

    @Test
    void likeRepostFollowAndSendWorkLikeInstagram() throws Exception {
        Person author = register("social-author@bjjflow.com", "Autora Social");
        Person fan = register("social-fan@bjjflow.com", "Fã Social");
        Person viewer = register("social-viewer@bjjflow.com", "Viewer Social");
        LocalDate sp = LocalDate.now(ZoneId.of("America/Sao_Paulo"));
        LocalDate today = sp.isAfter(LocalDate.now()) ? LocalDate.now() : sp;

        var created = mockMvc.perform(post("/api/v1/checkins").header("Authorization", author.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\": \"" + today + "\", \"sessionType\": \"GI\", \"durationMinutes\": 60, "
                        + "\"title\": \"Treino de sexta\", \"visibility\": \"PUBLIC\"}"))
                .andExpect(status().isOk()).andReturn();
        long id = ((Number) JsonPath.read(created.getResponse().getContentAsString(), "$.id")).longValue();
        String card = "$.items[?(@.checkInId == " + id + ")]";

        // The viewer follows the fan only. The fan likes and reposts the training.
        follow(viewer, fan);
        mockMvc.perform(post("/api/v1/feed/" + id + "/like").header("Authorization", fan.bearer()))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/feed/" + id + "/repost").header("Authorization", fan.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reposted").value(true))
                .andExpect(jsonPath("$.repostCount").value(1));
        // Nobody reposts their own.
        mockMvc.perform(post("/api/v1/feed/" + id + "/repost").header("Authorization", author.bearer()))
                .andExpect(status().isBadRequest());

        // Global feed: not following the author yet, "liked by" the fan, one repost.
        mockMvc.perform(get("/api/v1/feed").header("Authorization", viewer.bearer()))
                .andExpect(jsonPath(card + ".followingAuthor").value(hasItem(false)))
                .andExpect(jsonPath(card + ".likedBy[0].displayName").value(hasItem("Fã Social")))
                .andExpect(jsonPath(card + ".repostCount").value(hasItem(1)));

        // Seguindo: the fan's repost brings the author's training in.
        mockMvc.perform(get("/api/v1/feed").param("scope", "following").header("Authorization", viewer.bearer()))
                .andExpect(jsonPath("$.reposts[0].checkInId").value(id))
                .andExpect(jsonPath("$.reposts[0].repostedBy.displayName").value("Fã Social"))
                .andExpect(jsonPath("$.reposts[0].repostedAt").exists());

        // Following from the card flips the flag; the likers list shows who the viewer follows.
        follow(viewer, author);
        mockMvc.perform(get("/api/v1/feed/" + id).header("Authorization", viewer.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.followingAuthor").value(true))
                .andExpect(jsonPath("$.title").value("Treino de sexta"));
        mockMvc.perform(get("/api/v1/feed/" + id + "/likes").header("Authorization", viewer.bearer()))
                .andExpect(jsonPath("$[0].person.displayName").value("Fã Social"))
                .andExpect(jsonPath("$[0].followedByMe").value(true));
        mockMvc.perform(get("/api/v1/feed/" + id + "/reposts").header("Authorization", viewer.bearer()))
                .andExpect(jsonPath("$[0].person.id").value((int) fan.id()));

        // The send sheet lists who the viewer follows.
        mockMvc.perform(get("/api/v1/feed/people/following").header("Authorization", viewer.bearer()))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[*].displayName").value(hasItem("Fã Social")));

        // Send in chat: the fan gets the training as a card, then the note.
        mockMvc.perform(post("/api/v1/feed/" + id + "/send").header("Authorization", viewer.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"userIds\": [" + fan.id() + "], \"message\": \"Olha esse treino!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.shareCount").value(1));
        var inbox = mockMvc.perform(get("/api/v1/conversations").header("Authorization", fan.bearer()))
                .andExpect(status().isOk()).andReturn();
        long conversationId = ((Number) JsonPath.read(inbox.getResponse().getContentAsString(), "$[0].id")).longValue();
        String thread = "/api/v1/conversations/" + conversationId + "/messages";
        mockMvc.perform(get(thread).header("Authorization", fan.bearer()))
                .andExpect(jsonPath("$[0].training.checkInId").value(id))
                .andExpect(jsonPath("$[0].training.available").value(true))
                .andExpect(jsonPath("$[0].training.title").value("Treino de sexta"))
                .andExpect(jsonPath("$[1].content").value("Olha esse treino!"));

        // Deleting the training: the chat keeps a card that says it's gone; the reposts go too.
        mockMvc.perform(delete("/api/v1/checkins/" + id).header("Authorization", author.bearer()))
                .andExpect(status().is2xxSuccessful());
        mockMvc.perform(get(thread).header("Authorization", fan.bearer()))
                .andExpect(jsonPath("$[0].training").doesNotExist());
        mockMvc.perform(get("/api/v1/feed").param("scope", "following").header("Authorization", viewer.bearer()))
                .andExpect(jsonPath("$.reposts.length()").value(0));
    }
}
