package com.bjjflow.backend.techniques;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.function.Predicate;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import com.jayway.jsonpath.JsonPath;

/** Videos shared into "Minhas técnicas": link previews, stored thumbnails, and which hosts get fetched. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@org.springframework.transaction.annotation.Transactional
class LibraryShareFlowTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private LinkFetcher fetcher;

    private String register(String email) throws Exception {
        String json = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"email": "%s", "password": "senha-forte-123", "displayName": "Share Test",
                         "age": 26, "beltSlug": "adult-blue", "stripes": 0}
                        """.formatted(email)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return "Bearer " + JsonPath.read(json, "$.accessToken");
    }

    private static Optional<LinkFetcher.Fetched> body(String url, String type, String body) {
        return Optional.of(new LinkFetcher.Fetched(URI.create(url), type, body.getBytes(StandardCharsets.UTF_8)));
    }

    @Test
    void youtubePreviewUsesOembedAndAStableThumbnail() throws Exception {
        String auth = register("share-yt@bjjflow.com");
        when(fetcher.get(argThat(u -> u.toString().startsWith("https://www.youtube.com/oembed")), any(), anyInt(),
                anyString()))
                .thenReturn(body("https://www.youtube.com/oembed", "application/json",
                        "{\"title\":\"Armlock da guarda fechada\",\"author_name\":\"Coach X\"}"));

        mockMvc.perform(get("/api/v1/link-preview").param("url", "https://youtu.be/dQw4w9WgXcQ?si=abc123")
                .header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("youtube"))
                .andExpect(jsonPath("$.url").value("https://youtu.be/dQw4w9WgXcQ"))
                .andExpect(jsonPath("$.title").value("Armlock da guarda fechada"))
                .andExpect(jsonPath("$.author").value("Coach X"))
                .andExpect(jsonPath("$.thumbnailUrl").value("https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"));
    }

    @Test
    void instagramPreviewReadsOpenGraphTags() throws Exception {
        String auth = register("share-ig@bjjflow.com");
        when(fetcher.get(argThat(u -> u.getHost().equals("www.instagram.com")), any(), anyInt(), anyString()))
                .thenReturn(body("https://www.instagram.com/reel/C1abcDEF/", "text/html", """
                        <html><head>
                        <meta property="og:title" content="Coach Y on Instagram: &quot;Raspagem de gancho&#10;#bjj&quot;" />
                        <meta content="https://scontent.cdninstagram.com/v/t51/123.jpg?x=1&amp;y=2" property="og:image">
                        </head></html>
                        """));

        mockMvc.perform(get("/api/v1/link-preview")
                .param("url", "https://www.instagram.com/reel/C1abcDEF/?igsh=MWZ1bG9yd3&utm_source=ig_web")
                .header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("instagram"))
                .andExpect(jsonPath("$.url").value("https://www.instagram.com/reel/C1abcDEF/"))
                .andExpect(jsonPath("$.title").value("Raspagem de gancho"))
                .andExpect(jsonPath("$.author").value("Coach Y"))
                .andExpect(jsonPath("$.thumbnailUrl").value("https://scontent.cdninstagram.com/v/t51/123.jpg?x=1&y=2"));
    }

    @Test
    void facebookTitlesDropViewCountsAndTheSiteName() {
        assertThat(LinkPreviewService.facebookTitle(
                "2,8\u00a0mi visualizações · 1,3\u00a0mil reações | Raspagem de gancho | Facebook"))
                .isEqualTo("Raspagem de gancho");
        assertThat(LinkPreviewService.facebookTitle("Passagem de guarda | Facebook")).isEqualTo("Passagem de guarda");
        assertThat(LinkPreviewService.facebookTitle("Facebook")).isNull();
    }

    @Test
    void otherLinksAreKeptWithoutFetchingAnything() throws Exception {
        String auth = register("share-other@bjjflow.com");
        mockMvc.perform(get("/api/v1/link-preview").param("url", "http://169.254.169.254/latest/meta-data")
                .header("Authorization", auth))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("link"))
                .andExpect(jsonPath("$.title").doesNotExist());
        mockMvc.perform(get("/api/v1/link-preview").param("url", "olha esse vídeo").header("Authorization", auth))
                .andExpect(status().isBadRequest());
        verify(fetcher, never()).get(any(), any(), anyInt(), anyString());
    }

    @Test
    @SuppressWarnings("unchecked")
    void savingKeepsACopyOfTheThumbnailOnlyFromVideoCdns() throws Exception {
        String auth = register("share-save@bjjflow.com");
        ArgumentCaptor<Predicate<String>> allowed = ArgumentCaptor.forClass(Predicate.class);
        when(fetcher.get(argThat(u -> u.getHost().endsWith("cdninstagram.com")), allowed.capture(), anyInt(),
                anyString()))
                .thenReturn(Optional.of(new LinkFetcher.Fetched(URI.create("https://x.cdninstagram.com/a.jpg"),
                        "image/jpeg", new byte[] { (byte) 0xFF, (byte) 0xD8, 1, 2, 3 })));

        String saved = mockMvc.perform(post("/api/v1/users/me/techniques").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"name": "Raspagem de gancho", "category": "Guarda",
                         "videoUrl": "https://www.instagram.com/reel/C1abcDEF/",
                         "thumbnailUrl": "https://scontent.cdninstagram.com/v/t51/123.jpg"}
                        """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.thumbnailUrl").value(org.hamcrest.Matchers.startsWith("/media/")))
                .andReturn().getResponse().getContentAsString();
        int id = JsonPath.read(saved, "$.id");
        String thumb = JsonPath.read(saved, "$.thumbnailUrl");

        // The fetcher is only allowed to reach video CDNs, never internal or arbitrary hosts.
        Predicate<String> hosts = allowed.getValue();
        assertThat(hosts.test("scontent.cdninstagram.com")).isTrue();
        assertThat(hosts.test("i.ytimg.com")).isTrue();
        assertThat(hosts.test("169.254.169.254")).isFalse();
        assertThat(hosts.test("evil-cdninstagram.com")).isFalse();

        // Edits from app versions that don't send thumbnails keep it...
        mockMvc.perform(put("/api/v1/users/me/techniques/" + id).header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"name": "Raspagem de gancho (ajustada)", "category": "Guarda",
                         "videoUrl": "https://www.instagram.com/reel/C1abcDEF/"}
                        """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.thumbnailUrl").value(thumb));
        // ...and changing the video drops the old one.
        mockMvc.perform(put("/api/v1/users/me/techniques/" + id).header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"name": "Outro vídeo", "videoUrl": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"}
                        """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.thumbnailUrl").doesNotExist());

        // A thumbnail from anywhere else is ignored (the save still works).
        mockMvc.perform(post("/api/v1/users/me/techniques").header("Authorization", auth)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"name": "Link qualquer", "videoUrl": "https://example.com/v",
                         "thumbnailUrl": "https://example.com/t.jpg"}
                        """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.thumbnailUrl").doesNotExist());
    }
}
