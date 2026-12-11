package com.bjjflow.backend.techniques;

import java.time.Instant;
import java.util.List;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class TechniqueDtos {

    public record TechniqueDto(Long id, String slug, String category, String name, String position,
            String description, String difficulty, String beltSlug, String videoUrl, boolean favorite) {
    }

    public record CategoryDto(String category, long count) {
    }

    public record PersonalTechniqueDto(Long id, String name, String category, String notes, String videoUrl,
            String color, String mediaKey, String mediaUrl, Instant createdAt, String thumbnailUrl) {
    }

    public record PersonalTechniqueRequest(
            @NotBlank @Size(max = 120) String name,
            @Size(max = 20) String category,
            @Size(max = 1000) String notes,
            @Size(max = 1000) String videoUrl,
            @Size(max = 9) String color,
            @Size(max = 300) String mediaKey,
            /** A video site's thumbnail (from the link preview); the server keeps its own copy. */
            @Size(max = 2000) String thumbnailUrl,
            /** An already uploaded thumbnail (a frame of a video from the phone). */
            @Size(max = 300) String thumbnailKey) {

        public PersonalTechniqueRequest(String name, String category, String notes, String videoUrl, String color,
                String mediaKey) {
            this(name, category, notes, videoUrl, color, mediaKey, null, null);
        }
    }

    public record FavoriteDto(boolean favorite) {
    }

    public record TechniqueListDto(List<CategoryDto> categories, List<TechniqueDto> items) {
    }
}
