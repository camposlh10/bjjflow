package com.bjjflow.backend.messages;

import java.time.Instant;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class MessageDtos {

    /** The other participant, as shown in the inbox / conversation header. */
    public record ParticipantDto(Long id, String username, String displayName, boolean pro, String avatarUrl) {
    }

    public record ConversationDto(
            Long id,
            ParticipantDto other,
            String lastMessage,
            boolean lastFromMe,
            Instant lastMessageAt,
            long unread) {
    }

    public record MessageDto(Long id, Long senderId, boolean fromMe, String content, Instant createdAt,
            /** Set when the message is a training sent from the feed. */
            SharedTrainingDto training) {
    }

    /** A training inside a message. {@code available} is false once it's deleted or made private. */
    public record SharedTrainingDto(Long checkInId, boolean available, Long authorId, String authorName,
            String authorAvatarUrl, String title, String sessionType, Integer durationMinutes, String photoUrl) {
    }

    public record StartConversationRequest(Long userId) {
    }

    public record SendMessageRequest(@NotBlank @Size(max = 2000) String content,
            // Optional id chosen by the app; sending the same one twice creates one message.
            @Size(max = 64) String clientId) {
    }
}
