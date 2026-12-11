package com.bjjflow.backend.feed;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import com.bjjflow.backend.auth.AuthDtos.BeltDto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class CommunityFeedDtos {

    public record FeedAuthorDto(Long id, String username, String displayName, boolean pro, String avatarUrl,
            BeltDto belt) {
    }

    public record FeedSubmissionDto(String submission, String direction, int count) {
    }

    /** One public training session rendered as a Strava-style activity card. */
    public record FeedItemDto(
            Long checkInId,
            FeedAuthorDto author,
            String sessionType,
            Integer durationMinutes,
            LocalDate date,
            Instant createdAt,
            String title,
            String notes,
            String photoUrl,
            int landed,
            int conceded,
            List<FeedSubmissionDto> submissions,
            long likeCount,
            long commentCount,
            int shareCount,
            boolean likedByMe,
            /** Whether the viewer follows the author (false on their own trainings). */
            boolean followingAuthor,
            long repostCount,
            boolean repostedByMe,
            /** Up to two people who liked it, people the viewer follows first ("Curtido por ..."). */
            List<FeedAuthorDto> likedBy,
            /** Set when this card is on "Seguindo" because someone the viewer follows reposted it. */
            FeedAuthorDto repostedBy,
            Instant repostedAt) {
    }

    /**
     * A page of the feed plus the cursor to fetch the next (older) page (null = end).
     * On the global feed, gymPosts are the gyms' public posts from the same stretch of
     * time as the page's trainings; the app interleaves them by createdAt.
     */
    public record FeedPage(List<FeedItemDto> items, Long nextCursor,
            List<com.bjjflow.backend.posts.PostDtos.PublicPostDto> gymPosts,
            /** On "Seguindo": reposts by followed people from the same stretch of time (app sorts by repostedAt). */
            List<FeedItemDto> reposts) {

        public FeedPage(List<FeedItemDto> items, Long nextCursor) {
            this(items, nextCursor, List.of(), List.of());
        }

        public FeedPage(List<FeedItemDto> items, Long nextCursor,
                List<com.bjjflow.backend.posts.PostDtos.PublicPostDto> gymPosts) {
            this(items, nextCursor, gymPosts, List.of());
        }
    }

    public record FeedCommentDto(Long id, FeedAuthorDto author, String content, Instant createdAt) {
    }

    public record CreateCommentRequest(@NotBlank @Size(max = 1000) String content) {
    }

    public record LikeResponse(boolean liked, long likeCount) {
    }

    public record ShareResponse(int shareCount) {
    }

    public record RepostResponse(boolean reposted, long repostCount) {
    }

    /** One row of the "Curtidas" / "Reposts" list. */
    public record PersonDto(FeedAuthorDto person, boolean followedByMe, boolean me) {
    }

    /** "Send" on a training: to these people in BJJ Flow chat, with an optional note. */
    public record SendTrainingRequest(
            @jakarta.validation.constraints.NotEmpty @Size(max = 20) List<Long> userIds,
            @Size(max = 2000) String message) {
    }

    /** One session as the profile's progress chart and calendar need it. */
    public record TrainingDayDto(LocalDate date, Integer durationMinutes, String sessionType) {
    }
}
