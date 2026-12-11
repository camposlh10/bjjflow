package com.bjjflow.backend.feed;

import java.time.LocalDate;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.bjjflow.backend.feed.CommunityFeedDtos.CreateCommentRequest;
import com.bjjflow.backend.feed.CommunityFeedDtos.FeedCommentDto;
import com.bjjflow.backend.feed.CommunityFeedDtos.FeedPage;
import com.bjjflow.backend.feed.CommunityFeedDtos.LikeResponse;
import com.bjjflow.backend.feed.CommunityFeedDtos.ShareResponse;
import com.bjjflow.backend.feed.CommunityFeedDtos.TrainingDayDto;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/v1/feed")
@RequiredArgsConstructor
public class CommunityFeedController {

    private final CommunityFeedService feedService;

    private static Long userId(Authentication auth) {
        return Long.parseLong(auth.getName());
    }

    /** Global Comunidade feed: newest public sessions, cursor-paginated (pass the
     *  previous page's nextCursor to load older items). {@code scope=following} narrows it
     *  to the people the caller follows, plus the caller ("Seguindo" on the app's home). */
    @GetMapping
    public FeedPage feed(Authentication auth,
            @RequestParam(required = false) Long cursor,
            @RequestParam(defaultValue = "20") int limit,
            @RequestParam(defaultValue = "all") String scope) {
        int capped = Math.min(Math.max(limit, 1), 50);
        return feedService.feed(userId(auth), cursor, capped, "following".equalsIgnoreCase(scope));
    }

    /** One person's public sessions, newest first (the Treinos tab of a profile). */
    @GetMapping("/users/{userId}")
    public FeedPage userFeed(Authentication auth, @PathVariable Long userId,
            @RequestParam(required = false) Long cursor,
            @RequestParam(defaultValue = "10") int limit) {
        return feedService.userFeed(userId(auth), userId, cursor, Math.min(Math.max(limit, 1), 50));
    }

    /** Someone's sessions since a date, for the weekly chart and month calendar on their profile. */
    @GetMapping("/users/{userId}/days")
    public List<TrainingDayDto> trainingDays(Authentication auth, @PathVariable Long userId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from) {
        return feedService.trainingDays(userId(auth), userId, from);
    }

    @PostMapping("/{id}/like")
    public LikeResponse like(Authentication auth, @PathVariable Long id) {
        return feedService.toggleLike(userId(auth), id);
    }

    /** People the caller follows (the send sheet). Declared before /{id} so "people" isn't read as an id. */
    @GetMapping("/people/following")
    public List<com.bjjflow.backend.feed.CommunityFeedDtos.FeedAuthorDto> followingPeople(Authentication auth) {
        return feedService.followingPeople(userId(auth));
    }

    /** One training as a feed card (a training sent in chat, a notification). */
    @GetMapping("/{id}")
    public com.bjjflow.backend.feed.CommunityFeedDtos.FeedItemDto item(Authentication auth, @PathVariable Long id) {
        return feedService.item(userId(auth), id);
    }

    @PostMapping("/{id}/repost")
    public com.bjjflow.backend.feed.CommunityFeedDtos.RepostResponse repost(Authentication auth, @PathVariable Long id) {
        return feedService.toggleRepost(userId(auth), id);
    }

    /** Who liked it, newest first ("Curtidas"). */
    @GetMapping("/{id}/likes")
    public List<com.bjjflow.backend.feed.CommunityFeedDtos.PersonDto> likes(Authentication auth, @PathVariable Long id) {
        return feedService.likers(userId(auth), id);
    }

    /** Who reposted it, newest first. */
    @GetMapping("/{id}/reposts")
    public List<com.bjjflow.backend.feed.CommunityFeedDtos.PersonDto> reposts(Authentication auth, @PathVariable Long id) {
        return feedService.reposters(userId(auth), id);
    }

    /** "Send": to people in BJJ Flow chat. */
    @PostMapping("/{id}/send")
    public ShareResponse send(Authentication auth, @PathVariable Long id,
            @jakarta.validation.Valid @org.springframework.web.bind.annotation.RequestBody
            com.bjjflow.backend.feed.CommunityFeedDtos.SendTrainingRequest request) {
        return feedService.sendToPeople(userId(auth), id, request.userIds(), request.message());
    }

    @PostMapping("/{id}/share")
    public ShareResponse share(Authentication auth, @PathVariable Long id) {
        return feedService.share(userId(auth), id);
    }

    @GetMapping("/{id}/comments")
    public List<FeedCommentDto> comments(@PathVariable Long id) {
        return feedService.listComments(id);
    }

    @PostMapping("/{id}/comments")
    public FeedCommentDto comment(Authentication auth, @PathVariable Long id,
            @Valid @RequestBody CreateCommentRequest request) {
        return feedService.addComment(userId(auth), id, request.content());
    }
}
