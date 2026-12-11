package com.bjjflow.backend.checkins;

import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import com.bjjflow.backend.config.CacheConfig;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.bjjflow.backend.checkins.CheckInDtos.CheckInDto;
import com.bjjflow.backend.checkins.CheckInDtos.CreateCheckInRequest;
import com.bjjflow.backend.checkins.CheckInDtos.StatsResponse;
import com.bjjflow.backend.common.ApiException;
import com.bjjflow.backend.compete.RatingService;
import com.bjjflow.backend.events.UserEventService;
import com.bjjflow.backend.gyms.GymMember;
import com.bjjflow.backend.gyms.GymMemberRepository;
import com.bjjflow.backend.submissions.SubmissionLog;
import com.bjjflow.backend.submissions.SubmissionLogRepository;
import com.bjjflow.backend.users.User;
import com.bjjflow.backend.users.UserRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class CheckInService {

    private final CheckInRepository checkInRepository;
    private final UserRepository userRepository;
    private final GymMemberRepository gymMemberRepository;
    private final UserEventService userEventService;
    private final SubmissionLogRepository submissionLogRepository;
    private final RatingService ratingService;
    private final org.springframework.jdbc.core.JdbcTemplate jdbc;

    @CacheEvict(cacheNames = CacheConfig.STATS, key = CacheConfig.STATS_KEY)
    @Transactional
    public CheckInDto create(Long userId, CreateCheckInRequest request) {
        String clientId = blankToNull(request.clientId());
        if (clientId != null) {
            // A retry of a check-in that already went through: answer the same way.
            var existing = checkInRepository.findByUserIdAndClientId(userId, clientId);
            if (existing.isPresent()) {
                return toDto(existing.get());
            }
        }
        LocalDate today = LocalDate.now();
        if (request.date().isAfter(today)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "FUTURE_DATE", "Cannot check in for a future date");
        }
        if (request.date().isBefore(today.minusDays(30))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "DATE_TOO_OLD", "Check-in date is too far in the past");
        }

        CheckIn checkIn = new CheckIn();
        checkIn.setUserId(userId);
        checkIn.setCheckDate(request.date());
        checkIn.setSessionType(request.sessionType());
        checkIn.setDurationMinutes(request.durationMinutes());
        checkIn.setNotes(blankToNull(request.notes()));
        checkIn.setTitle(blankToNull(request.title()));
        checkIn.setVisibility(normalizeVisibility(request.visibility()));
        checkIn.setPhotoKey(blankToNull(request.photoKey()));
        checkIn.setClientId(clientId);
        checkIn = checkInRepository.save(checkIn);

        saveSubmissions(userId, checkIn.getId(), request.date(), request.submissions());

        int streak = updateStreak(userId, request.date());
        emitProgress(userId, request.date(), streak);
        int points = ratingService.awardTraining(userId, request.date());

        return toDto(checkIn, points);
    }

    /** The check-in a concurrent duplicate request already created (see CheckInController). */
    @Transactional(readOnly = true)
    public java.util.Optional<CheckInDto> findByClientId(Long userId, String clientId) {
        String id = blankToNull(clientId);
        return id == null ? java.util.Optional.empty()
                : checkInRepository.findByUserIdAndClientId(userId, id).map(CheckInService::toDto);
    }

    private static CheckInDto toDto(CheckIn checkIn) {
        return toDto(checkIn, 0);
    }

    private static CheckInDto toDto(CheckIn checkIn, int pointsEarned) {
        return new CheckInDto(checkIn.getId(), checkIn.getCheckDate(), checkIn.getSessionType(),
                checkIn.getDurationMinutes(), checkIn.getNotes(), pointsEarned, checkIn.getVisibility(),
                checkIn.getTitle());
    }

    /**
     * Fixes a logged training. Moving it to another day re-reads the streak and
     * the rating: the old day loses its points if nothing else was trained then,
     * and the new day earns them under the usual rules.
     */
    @CacheEvict(cacheNames = CacheConfig.STATS, key = CacheConfig.STATS_KEY)
    @Transactional
    public CheckInDto update(Long userId, Long checkInId, CheckInDtos.UpdateCheckInRequest request) {
        CheckIn checkIn = requireOwn(userId, checkInId);
        LocalDate today = LocalDate.now();
        if (request.date().isAfter(today)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "FUTURE_DATE", "Cannot check in for a future date");
        }
        if (request.date().isBefore(today.minusDays(30)) && !request.date().equals(checkIn.getCheckDate())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "DATE_TOO_OLD", "Check-in date is too far in the past");
        }
        LocalDate oldDate = checkIn.getCheckDate();
        checkIn.setCheckDate(request.date());
        checkIn.setSessionType(request.sessionType());
        checkIn.setDurationMinutes(request.durationMinutes());
        checkIn.setNotes(blankToNull(request.notes()));
        checkIn.setTitle(blankToNull(request.title()));
        checkIn.setVisibility(normalizeVisibility(request.visibility()));
        checkInRepository.saveAndFlush(checkIn);
        int points = 0;
        if (!oldDate.equals(request.date())) {
            jdbc.update("UPDATE submission_logs SET occurred_at = ? WHERE check_in_id = ?",
                    java.sql.Date.valueOf(request.date()), checkInId);
            ratingService.revokeTrainingIfUntrained(userId, oldDate);
            points = ratingService.awardTraining(userId, request.date());
            recomputeStreak(userId);
        }
        return toDto(checkIn, points);
    }

    /**
     * Deletes a logged training with its likes, comments and submissions (pain
     * entries stay in the history, unlinked). The streak is re-read and the day
     * loses its rating if nothing else was trained then.
     */
    @CacheEvict(cacheNames = CacheConfig.STATS, key = CacheConfig.STATS_KEY)
    @Transactional
    public void delete(Long userId, Long checkInId) {
        CheckIn checkIn = requireOwn(userId, checkInId);
        LocalDate date = checkIn.getCheckDate();
        jdbc.update("DELETE FROM check_in_likes WHERE check_in_id = ?", checkInId);
        jdbc.update("DELETE FROM check_in_comments WHERE check_in_id = ?", checkInId);
        jdbc.update("DELETE FROM check_in_reposts WHERE check_in_id = ?", checkInId);
        // A chat that carried it keeps the message, shown as "no longer available".
        jdbc.update("UPDATE messages SET check_in_id = NULL WHERE check_in_id = ?", checkInId);
        jdbc.update("DELETE FROM submission_logs WHERE check_in_id = ?", checkInId);
        jdbc.update("UPDATE pain_logs SET check_in_id = NULL WHERE check_in_id = ?", checkInId);
        checkInRepository.delete(checkIn);
        checkInRepository.flush();
        ratingService.revokeTrainingIfUntrained(userId, date);
        recomputeStreak(userId);
    }

    private CheckIn requireOwn(Long userId, Long checkInId) {
        return checkInRepository.findById(checkInId)
                .filter(c -> c.getUserId().equals(userId))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CHECKIN_NOT_FOUND", "Training not found"));
    }

    /** Current and longest runs of consecutive training days, from scratch. */
    private void recomputeStreak(Long userId) {
        User user = userRepository.findById(userId).orElse(null);
        if (user == null) {
            return;
        }
        List<LocalDate> dates = new ArrayList<>(checkInRepository.distinctCheckDates(userId));
        dates.sort(null);
        int longest = 0;
        int run = 0;
        LocalDate previous = null;
        for (LocalDate d : dates) {
            run = previous != null && previous.plusDays(1).equals(d) ? run + 1 : 1;
            longest = Math.max(longest, run);
            previous = d;
        }
        user.setCurrentStreak(run);
        user.setLongestStreak(longest);
        user.setLastCheckInDate(previous);
        userRepository.save(user);
    }

    /** Defaults to PRIVATE; only an explicit "PUBLIC" shares the session to the feed. */
    private String normalizeVisibility(String visibility) {
        return "PUBLIC".equalsIgnoreCase(visibility == null ? "" : visibility.trim()) ? "PUBLIC" : "PRIVATE";
    }

    private String blankToNull(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }

    private void saveSubmissions(Long userId, Long checkInId, LocalDate date,
            List<CheckInDtos.SubmissionInput> submissions) {
        if (submissions == null || submissions.isEmpty()) {
            return;
        }
        for (CheckInDtos.SubmissionInput s : submissions) {
            String direction = s.direction() == null ? "" : s.direction().trim().toUpperCase();
            if (!direction.equals("HIT") && !direction.equals("CONCEDED")) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_DIRECTION",
                        "Submission direction must be HIT or CONCEDED");
            }
            SubmissionLog log = new SubmissionLog();
            log.setUserId(userId);
            log.setCheckInId(checkInId);
            log.setSubmission(s.submission().trim());
            log.setDirection(direction);
            log.setQty(s.count());
            log.setOccurredAt(date);
            submissionLogRepository.save(log);
        }
    }

    /** Idempotently records any milestone/first-training/streak events this check-in crossed. */
    private void emitProgress(Long userId, LocalDate date, int streak) {
        Long gymId = gymMemberRepository.findFirstByUserId(userId).map(GymMember::getGymId).orElse(null);
        long total = checkInRepository.countByUserId(userId);
        userEventService.recordTrainingProgress(userId, gymId, date, total, streak);
    }

    /**
     * Ensures the user has a check-in for the given date (so attending a class
     * keeps the daily streak), without creating a duplicate when they already
     * logged that day. Used by the Agenda class check-in / attendance flow.
     */
    @CacheEvict(cacheNames = CacheConfig.STATS, key = CacheConfig.STATS_KEY)
    @Transactional
    public void ensureDailyCheckIn(Long userId, LocalDate date) {
        if (checkInRepository.existsByUserIdAndCheckDate(userId, date)) {
            return;
        }
        CheckIn checkIn = new CheckIn();
        checkIn.setUserId(userId);
        checkIn.setCheckDate(date);
        checkIn.setSessionType("CLASS");
        checkInRepository.save(checkIn);
        int streak = updateStreak(userId, date);
        emitProgress(userId, date, streak);
        ratingService.awardTraining(userId, date);
    }

    private int updateStreak(Long userId, LocalDate date) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "USER_NOT_FOUND", "User not found"));
        LocalDate last = user.getLastCheckInDate();

        // Back-dated check-ins don't move the streak; same-day repeats count once
        if (last != null && !date.isAfter(last)) {
            return user.getCurrentStreak();
        }
        long gap = last == null ? Long.MAX_VALUE : ChronoUnit.DAYS.between(last, date);
        int current = gap == 1 ? user.getCurrentStreak() + 1 : 1;
        user.setCurrentStreak(current);
        user.setLongestStreak(Math.max(user.getLongestStreak(), current));
        user.setLastCheckInDate(date);
        userRepository.save(user);
        return current;
    }

    private static int sumMinutes(List<CheckInDtos.CheckInDto> checkIns) {
        return checkIns.stream().mapToInt(c -> c.durationMinutes() == null ? 0 : c.durationMinutes()).sum();
    }

    @CacheEvict(cacheNames = CacheConfig.STATS, key = CacheConfig.STATS_KEY)
    @Transactional
    public void setWeeklyGoal(Long userId, int weeklyGoal) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "USER_NOT_FOUND", "User not found"));
        user.setWeeklyGoal(weeklyGoal);
        userRepository.save(user);
    }

    @Transactional(readOnly = true)
    public List<CheckInDto> list(Long userId, LocalDate from, LocalDate to) {
        return checkInRepository.findAllByUserIdAndCheckDateBetweenOrderByCheckDateAsc(userId, from, to).stream()
                .map(CheckInService::toDto)
                .toList();
    }

    @Cacheable(cacheNames = CacheConfig.STATS, key = CacheConfig.STATS_KEY)
    @Transactional(readOnly = true)
    public StatsResponse stats(Long userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "USER_NOT_FOUND", "User not found"));

        LocalDate today = LocalDate.now();
        LocalDate monday = today.with(java.time.DayOfWeek.MONDAY);
        LocalDate sunday = monday.plusDays(6);

        // streak "viva" só se o último treino foi hoje ou ontem
        LocalDate last = user.getLastCheckInDate();
        boolean alive = last != null && !last.isBefore(today.minusDays(1));
        int currentStreak = alive ? user.getCurrentStreak() : 0;

        List<CheckInDtos.CheckInDto> week = list(userId, monday, sunday);
        List<Boolean> weekDays = new ArrayList<>(7);
        for (int i = 0; i < 7; i++) {
            LocalDate day = monday.plusDays(i);
            weekDays.add(week.stream().anyMatch(c -> c.date().equals(day)));
        }

        // Training load: minutes trained this week vs last week.
        int weeklyMinutes = sumMinutes(week);
        int lastWeekMinutes = sumMinutes(list(userId, monday.minusWeeks(1), sunday.minusWeeks(1)));
        // BJJ MET ~10 → kcal ≈ MET × weightKg × hours.
        Long weeklyCalories = user.getWeightKg() == null ? null
                : Math.round(10.0 * user.getWeightKg().doubleValue() * (weeklyMinutes / 60.0));

        return new StatsResponse(
                currentStreak,
                user.getLongestStreak(),
                checkInRepository.countByUserId(userId),
                Math.round(checkInRepository.sumDurationMinutes(userId) / 60.0),
                user.getWeeklyGoal(),
                (int) checkInRepository.countDistinctDays(userId, monday, sunday),
                checkInRepository.existsByUserIdAndCheckDate(userId, today),
                weekDays,
                activeWeeks(userId),
                weeklyMinutes,
                lastWeekMinutes,
                weeklyCalories);
    }

    /** Distinct ISO weeks containing at least one check-in (portable; computed in Java). */
    private long activeWeeks(Long userId) {
        return checkInRepository.distinctCheckDates(userId).stream()
                .map(d -> d.get(java.time.temporal.IsoFields.WEEK_BASED_YEAR) * 100
                        + d.get(java.time.temporal.IsoFields.WEEK_OF_WEEK_BASED_YEAR))
                .distinct()
                .count();
    }
}

