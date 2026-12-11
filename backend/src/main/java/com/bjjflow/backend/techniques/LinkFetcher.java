package com.bjjflow.backend.techniques;

import java.net.URI;
import java.util.Optional;

/** Fetches public pages and images for link previews. An interface so tests never hit the network. */
public interface LinkFetcher {

    /** A fetched response: the final URL after redirects, its content type and (capped) body. */
    record Fetched(URI finalUrl, String contentType, byte[] body) {
    }

    /**
     * GETs {@code url}, following up to a few redirects as long as every hop passes {@code allowedHost}.
     * Empty when the request fails, times out, isn't 2xx or the body is bigger than {@code maxBytes}.
     */
    Optional<Fetched> get(URI url, java.util.function.Predicate<String> allowedHost, int maxBytes, String accept);
}
