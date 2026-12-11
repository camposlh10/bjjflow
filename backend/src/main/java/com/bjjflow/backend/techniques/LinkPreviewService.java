package com.bjjflow.backend.techniques;

import java.net.URI;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

import com.bjjflow.backend.common.ApiException;
import com.bjjflow.backend.storage.MediaStorage;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Title and thumbnail for a video link shared into the library (YouTube, Instagram, Facebook,
 * TikTok, Vimeo). Only those sites are ever fetched; any other link is accepted as is, with no
 * preview, so this can't be used to make the server call arbitrary addresses.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class LinkPreviewService {

    public record LinkPreviewDto(String url, String provider, String title, String author, String thumbnailUrl) {
    }

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final int MAX_TITLE = 120;
    private static final int MAX_HTML = 1_500_000;
    private static final int MAX_JSON = 200_000;
    private static final int MAX_IMAGE = 3_000_000;

    private static final Map<String, List<String>> PROVIDER_HOSTS = new LinkedHashMap<>();
    static {
        PROVIDER_HOSTS.put("youtube", List.of("youtube.com", "youtu.be", "youtube-nocookie.com"));
        PROVIDER_HOSTS.put("instagram", List.of("instagram.com", "instagr.am"));
        PROVIDER_HOSTS.put("facebook", List.of("facebook.com", "fb.watch", "fb.com"));
        PROVIDER_HOSTS.put("tiktok", List.of("tiktok.com"));
        PROVIDER_HOSTS.put("vimeo", List.of("vimeo.com"));
    }
    /** Image CDNs the thumbnails come from; nothing else is downloaded. */
    private static final List<String> THUMBNAIL_HOSTS = List.of("ytimg.com", "ggpht.com", "cdninstagram.com",
            "fbcdn.net", "tiktokcdn.com", "tiktokcdn-us.com", "vimeocdn.com");
    /** Share/tracking parameters stripped so the same video saves as the same link. */
    private static final Set<String> TRACKING = Set.of("si", "igsh", "igshid", "fbclid", "mibextid", "feature", "pp",
            "rdid", "share_url", "sfnsn", "_r", "_t", "is_from_webapp", "sender_device", "ab_channel");

    private static final Pattern META = Pattern.compile("<meta\\s[^>]*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern ATTR = Pattern.compile("([a-zA-Z_:][-a-zA-Z0-9_:.]*)\\s*=\\s*(\"([^\"]*)\"|'([^']*)')");
    private static final Pattern INSTAGRAM_TITLE = Pattern.compile("^(.+?) on Instagram: [\"“](.*)[\"”]\\s*$",
            Pattern.DOTALL);
    private static final Pattern YOUTUBE_ID = Pattern.compile("^[A-Za-z0-9_-]{11}$");

    private final LinkFetcher fetcher;
    private final MediaStorage mediaStorage;

    public LinkPreviewDto preview(String rawUrl) {
        URI uri = parse(rawUrl);
        String url = clean(uri);
        String provider = providerOf(uri.getHost());
        if (provider == null) {
            return new LinkPreviewDto(url, "link", null, null, null);
        }
        try {
            return switch (provider) {
                case "youtube" -> youtube(url, uri);
                case "tiktok" -> oembed(url, provider, "https://www.tiktok.com/oembed?url=");
                case "vimeo" -> oembed(url, provider, "https://vimeo.com/api/oembed.json?url=");
                default -> openGraph(url, provider);
            };
        } catch (RuntimeException e) {
            log.debug("Preview failed for {}: {}", url, e.toString());
            return new LinkPreviewDto(url, provider, null, null, null);
        }
    }

    /**
     * Saves our own copy of a preview thumbnail (the CDN links expire) and returns its media key.
     * Null when there's nothing to save or the image isn't from a known video site's CDN.
     */
    public String storeThumbnail(String thumbnailUrl) {
        if (thumbnailUrl == null || thumbnailUrl.isBlank()) {
            return null;
        }
        URI uri;
        try {
            uri = URI.create(thumbnailUrl.trim());
        } catch (IllegalArgumentException e) {
            return null;
        }
        Predicate<String> cdn = host -> THUMBNAIL_HOSTS.stream().anyMatch(d -> matches(host, d));
        return fetcher.get(uri, cdn, MAX_IMAGE, "image/*")
                .filter(f -> f.contentType().toLowerCase(Locale.ROOT).startsWith("image/"))
                .map(f -> {
                    String type = f.contentType().split(";")[0].trim().toLowerCase(Locale.ROOT);
                    return mediaStorage.store(f.body(), type, "thumbnail" + extension(type));
                })
                .orElse(null);
    }

    private LinkPreviewDto youtube(String url, URI uri) {
        String id = youtubeId(uri);
        String canonical = id != null ? "https://www.youtube.com/watch?v=" + id : url;
        String fallbackThumb = id != null ? "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg" : null;
        Optional<JsonNode> node = json("https://www.youtube.com/oembed?format=json&url=" + encode(canonical),
                hostIn("youtube.com"));
        return new LinkPreviewDto(url, "youtube",
                node.map(n -> text(n, "title")).map(LinkPreviewService::shorten).orElse(null),
                node.map(n -> text(n, "author_name")).orElse(null),
                fallbackThumb != null ? fallbackThumb : node.map(n -> text(n, "thumbnail_url")).orElse(null));
    }

    private LinkPreviewDto oembed(String url, String provider, String endpoint) {
        String host = URI.create(endpoint).getHost();
        Optional<JsonNode> node = json(endpoint + encode(url), h -> h.equals(host));
        return new LinkPreviewDto(url, provider,
                node.map(n -> text(n, "title")).map(LinkPreviewService::shorten).orElse(null),
                node.map(n -> text(n, "author_name")).orElse(null),
                node.map(n -> text(n, "thumbnail_url")).orElse(null));
    }

    private LinkPreviewDto openGraph(String url, String provider) {
        Optional<Map<String, String>> tags = fetcher
                .get(URI.create(url), hostIn(PROVIDER_HOSTS.get(provider).toArray(String[]::new)), MAX_HTML,
                        "text/html")
                .map(f -> metaTags(new String(f.body(), StandardCharsets.UTF_8)));
        String title = tags.map(t -> t.get("og:title")).orElse(null);
        String author = null;
        if (title != null) {
            Matcher m = INSTAGRAM_TITLE.matcher(title);
            if (m.matches()) {
                author = m.group(1).trim();
                title = m.group(2).trim();
            }
        }
        if (title == null || title.isBlank()) {
            title = tags.map(t -> t.get("og:description")).orElse(null);
        }
        if (title != null) {
            title = title.lines().map(String::trim).filter(s -> !s.isEmpty()).findFirst().orElse(null);
        }
        if (title != null && provider.equals("facebook")) {
            title = facebookTitle(title);
        }
        return new LinkPreviewDto(url, provider, shorten(title), author,
                tags.map(t -> t.get("og:image")).filter(s -> s.startsWith("https://")).orElse(null));
    }

    private static final Pattern FACEBOOK_STATS = Pattern.compile(
            "(?i).*\\d.*\\b(visualiza|views|rea[cç]|reactions|curtidas|likes|coment|comments|compartilhamentos|shares).*");

    /** "2,8 mi visualizações · 1,3 mil reações | Raspagem de gancho | Facebook" → "Raspagem de gancho" */
    static String facebookTitle(String title) {
        return java.util.Arrays.stream(title.split("\\s+\\|\\s+"))
                .map(String::trim)
                .filter(part -> !part.isEmpty() && !part.equalsIgnoreCase("Facebook")
                        && !FACEBOOK_STATS.matcher(part).matches())
                .findFirst().orElse(null);
    }

    private Optional<JsonNode> json(String endpoint, Predicate<String> allowed) {
        return fetcher.get(URI.create(endpoint), allowed, MAX_JSON, "application/json")
                .map(f -> JSON.readTree(new String(f.body(), StandardCharsets.UTF_8)));
    }

    static Map<String, String> metaTags(String html) {
        Map<String, String> tags = new HashMap<>();
        Matcher meta = META.matcher(html);
        while (meta.find()) {
            Map<String, String> attrs = new HashMap<>();
            Matcher a = ATTR.matcher(meta.group());
            while (a.find()) {
                attrs.put(a.group(1).toLowerCase(Locale.ROOT), a.group(3) != null ? a.group(3) : a.group(4));
            }
            String key = attrs.getOrDefault("property", attrs.get("name"));
            String content = attrs.get("content");
            if (key != null && content != null) {
                tags.putIfAbsent(key.toLowerCase(Locale.ROOT), HtmlUtils.htmlUnescape(content).trim());
            }
        }
        return tags;
    }

    static String youtubeId(URI uri) {
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        String path = uri.getPath() == null ? "" : uri.getPath();
        String candidate = null;
        if (matches(host, "youtu.be")) {
            candidate = path.replaceFirst("^/", "").split("/")[0];
        } else if (path.equals("/watch")) {
            candidate = query(uri).get("v");
        } else {
            Matcher m = Pattern.compile("^/(?:shorts|live|embed|v)/([^/?#]+)").matcher(path);
            if (m.find()) {
                candidate = m.group(1);
            }
        }
        return candidate != null && YOUTUBE_ID.matcher(candidate).matches() ? candidate : null;
    }

    private static URI parse(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw invalid();
        }
        try {
            URI uri = URI.create(rawUrl.trim());
            if (!("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
                    || uri.getHost() == null) {
                throw invalid();
            }
            // Video sites all serve https; upgrading keeps every fetch on TLS.
            return "http".equalsIgnoreCase(uri.getScheme()) ? URI.create("https" + uri.toString().substring(4)) : uri;
        } catch (IllegalArgumentException e) {
            throw invalid();
        }
    }

    /** Drops share/tracking parameters and the fragment. */
    static String clean(URI uri) {
        StringBuilder query = new StringBuilder();
        if (uri.getRawQuery() != null) {
            for (String pair : uri.getRawQuery().split("&")) {
                String key = URLDecoder.decode(pair.split("=", 2)[0], StandardCharsets.UTF_8).toLowerCase(Locale.ROOT);
                if (pair.isEmpty() || TRACKING.contains(key) || key.startsWith("utm_")) {
                    continue;
                }
                query.append(query.isEmpty() ? "?" : "&").append(pair);
            }
        }
        String path = uri.getRawPath() == null ? "" : uri.getRawPath();
        return "https://" + uri.getRawAuthority() + path + query;
    }

    private static String providerOf(String host) {
        String h = host.toLowerCase(Locale.ROOT);
        return PROVIDER_HOSTS.entrySet().stream()
                .filter(e -> e.getValue().stream().anyMatch(d -> matches(h, d)))
                .map(Map.Entry::getKey).findFirst().orElse(null);
    }

    private static Predicate<String> hostIn(String... domains) {
        return host -> java.util.Arrays.stream(domains).anyMatch(d -> matches(host, d));
    }

    private static boolean matches(String host, String domain) {
        return host.equals(domain) || host.endsWith("." + domain);
    }

    private static Map<String, String> query(URI uri) {
        Map<String, String> out = new HashMap<>();
        if (uri.getRawQuery() != null) {
            for (String pair : uri.getRawQuery().split("&")) {
                String[] kv = pair.split("=", 2);
                out.putIfAbsent(URLDecoder.decode(kv[0], StandardCharsets.UTF_8),
                        kv.length > 1 ? URLDecoder.decode(kv[1], StandardCharsets.UTF_8) : "");
            }
        }
        return out;
    }

    private static String text(JsonNode node, String field) {
        JsonNode v = node.get(field);
        return v == null || v.isNull() || v.asString().isBlank() ? null : v.asString().trim();
    }

    private static String shorten(String s) {
        if (s == null || s.isBlank()) {
            return null;
        }
        String t = s.replaceAll("[\\s\\u00A0\\u202F]+", " ").trim();
        return t.length() <= MAX_TITLE ? t : t.substring(0, MAX_TITLE - 1).trim() + "…";
    }

    private static String extension(String type) {
        return switch (type) {
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            default -> ".jpg";
        };
    }

    private static String encode(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }

    private static ApiException invalid() {
        return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_LINK", "That doesn't look like a link");
    }
}
