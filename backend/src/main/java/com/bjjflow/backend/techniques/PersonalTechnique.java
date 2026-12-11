package com.bjjflow.backend.techniques;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A user's own private technique note, with an optional external video link. */
@Entity
@Table(name = "personal_techniques")
@Getter
@Setter
@NoArgsConstructor
public class PersonalTechnique {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id")
    private Long userId;

    private String name;

    private String category;

    private String notes;

    private String color;

    @Column(name = "video_url")
    private String videoUrl;

    @Column(name = "media_key")
    private String mediaKey;

    /** Our stored copy of the video's thumbnail (shared links) or a frame of the uploaded video. */
    @Column(name = "thumbnail_key")
    private String thumbnailKey;

    @Column(name = "created_at")
    private Instant createdAt;

    @Column(name = "updated_at")
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
        updatedAt = createdAt;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
