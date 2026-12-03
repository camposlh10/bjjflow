package com.bjjflow.backend.posts;

import java.time.Instant;
import java.util.List;

import com.bjjflow.backend.gyms.GymDtos.BeltSummary;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class PostDtos {

    public record AuthorDto(Long userId, String displayName, String role, BeltSummary belt) {
    }

    public record MediaDto(String url, String type) {
    }

    /** A page of the gym wall plus the cursor for the next (older) page (null = end). */
    public record PostPage(java.util.List<PostDto> items, Long nextCursor) {
    }

    public record PostDto(
            Long id,
            AuthorDto author,
            String content,
            List<MediaDto> media,
            boolean pinned,
            long likeCount,
            long commentCount,
            int shareCount,
            boolean likedByMe,
            boolean savedByMe,
            Instant createdAt,
            /** also on the global Comunidade feed */
            boolean publicFeed) {
    }

    /** The gym a public post comes from, as the Comunidade feed shows it. */
    public record GymBadgeDto(Long id, String name, String city, String logoUrl, boolean verified) {
    }

    /** A gym's post shown on the global Comunidade feed: the gym speaks, not a person. */
    public record PublicPostDto(
            Long id,
            GymBadgeDto gym,
            String authorName,
            String content,
            List<MediaDto> media,
            long likeCount,
            long commentCount,
            Instant createdAt) {
    }

    public record CommentDto(Long id, AuthorDto author, String content, Instant createdAt) {
    }

    /** A media attachment referenced when creating a post (key returned by the upload endpoint). */
    public record MediaInput(@NotBlank String key, @NotBlank String type) {
    }

    public record CreatePostRequest(
            @Size(max = 2000) String content,
            List<MediaInput> media,
            /** staff only: show it on the global Comunidade feed too */
            Boolean publicFeed) {
    }

    public record CreateCommentRequest(@NotBlank @Size(max = 1000) String content) {
    }

    public record PinRequest(boolean pinned) {
    }

    public record LikeResponse(boolean liked, long likeCount) {
    }

    public record ShareResponse(int shareCount) {
    }

    public record SaveResponse(boolean saved) {
    }

    public record UploadResponse(String key, String url, String type) {
    }
}
