package com.bjjflow.backend.techniques;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import java.util.function.Predicate;

import org.springframework.stereotype.Component;

import lombok.extern.slf4j.Slf4j;

/**
 * Plain HTTPS fetcher with short timeouts and a size cap. Redirects are followed by hand so
 * every hop is checked against the caller's host allowlist (no requests to arbitrary hosts).
 */
@Slf4j
@Component
public class HttpLinkFetcher implements LinkFetcher {

    private static final int MAX_REDIRECTS = 4;
    // Instagram and Facebook only put the og: tags in pages served to link-preview crawlers.
    private static final String USER_AGENT = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(4))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    @Override
    public Optional<Fetched> get(URI url, Predicate<String> allowedHost, int maxBytes, String accept) {
        URI current = url;
        try {
            for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
                if (!"https".equalsIgnoreCase(current.getScheme()) || current.getHost() == null
                        || !allowedHost.test(current.getHost().toLowerCase(Locale.ROOT))) {
                    return Optional.empty();
                }
                HttpRequest request = HttpRequest.newBuilder(current)
                        .timeout(Duration.ofSeconds(6))
                        .header("User-Agent", USER_AGENT)
                        .header("Accept", accept)
                        .header("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
                        .GET().build();
                HttpResponse<InputStream> response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
                int status = response.statusCode();
                if (status >= 300 && status < 400) {
                    response.body().close();
                    Optional<String> location = response.headers().firstValue("location");
                    if (location.isEmpty()) {
                        return Optional.empty();
                    }
                    current = current.resolve(location.get());
                    continue;
                }
                try (InputStream in = response.body()) {
                    if (status < 200 || status >= 300) {
                        return Optional.empty();
                    }
                    byte[] body = in.readNBytes(maxBytes + 1);
                    if (body.length > maxBytes) {
                        return Optional.empty();
                    }
                    String type = response.headers().firstValue("content-type").orElse("");
                    return Optional.of(new Fetched(current, type, body));
                }
            }
        } catch (IOException | IllegalArgumentException e) {
            log.debug("Link fetch failed for {}: {}", current, e.toString());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        return Optional.empty();
    }
}
