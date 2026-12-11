package com.bjjflow.backend.checkins;

import java.time.LocalDate;
import java.util.List;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public class CheckInDtos {

    public record SubmissionInput(
            @jakarta.validation.constraints.NotBlank @Size(max = 40) String submission,
            @jakarta.validation.constraints.NotBlank @Size(max = 10) String direction,
            @Min(1) @Max(50) int count) {
    }

    /** Training days per week the member aims for (Progresso's weekly goal). */
    public record WeeklyGoalRequest(
            @jakarta.validation.constraints.NotNull @jakarta.validation.constraints.Min(1)
            @jakarta.validation.constraints.Max(7) Integer weeklyGoal) {
    }

    public record CreateCheckInRequest(
            @NotNull LocalDate date,
            @Size(max = 20) String sessionType,
            @Min(5) @Max(600) Integer durationMinutes,
            @Size(max = 2000) String notes,
            @Size(max = 10) String visibility,
            @Size(max = 255) String photoKey,
            @Size(max = 100) @jakarta.validation.Valid List<SubmissionInput> submissions,
            // Optional id chosen by the app; sending the same one twice creates one check-in.
            @Size(max = 64) String clientId,
            @Size(max = 80) String title) {
    }

    /** {@code pointsEarned}: rating this check-in just earned (0 on a repeat day or a late log). */
    public record CheckInDto(Long id, LocalDate date, String sessionType, Integer durationMinutes, String notes,
            int pointsEarned, String visibility, String title) {
    }

    /** Fixing a logged training: every field is replaced. */
    public record UpdateCheckInRequest(
            @NotNull LocalDate date,
            @Size(max = 20) String sessionType,
            @Min(5) @Max(600) Integer durationMinutes,
            @Size(max = 2000) String notes,
            @Size(max = 10) String visibility,
            @Size(max = 80) String title) {
    }

    public record StatsResponse(
            int currentStreak,
            int longestStreak,
            long totalCheckIns,
            long totalHours,
            int weeklyGoal,
            int weeklyProgress,
            boolean checkedInToday,
            List<Boolean> weekDays,
            long activeWeeks,
            /** Training load: minutes trained this ISO week and last week. */
            int weeklyMinutes,
            int lastWeekMinutes,
            /** Estimated calories this week (null when no body weight on file). */
            Long weeklyCalories) {
    }
}
