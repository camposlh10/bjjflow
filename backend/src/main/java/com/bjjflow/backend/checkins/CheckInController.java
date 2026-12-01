package com.bjjflow.backend.checkins;

import java.time.LocalDate;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.bjjflow.backend.checkins.CheckInDtos.CheckInDto;
import com.bjjflow.backend.checkins.CheckInDtos.CreateCheckInRequest;
import com.bjjflow.backend.checkins.CheckInDtos.StatsResponse;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
public class CheckInController {

    private final CheckInService checkInService;

    @PostMapping("/api/v1/checkins")
    public CheckInDto create(Authentication auth, @Valid @RequestBody CreateCheckInRequest request) {
        Long userId = Long.parseLong(auth.getName());
        try {
            return checkInService.create(userId, request);
        } catch (org.springframework.dao.DataIntegrityViolationException duplicate) {
            // Two copies of the same check-in raced; the other one won. Return it.
            return checkInService.findByClientId(userId, request.clientId()).orElseThrow(() -> duplicate);
        }
    }

    @org.springframework.web.bind.annotation.PutMapping("/api/v1/checkins/{id}")
    public CheckInDto update(Authentication auth, @org.springframework.web.bind.annotation.PathVariable Long id,
            @Valid @RequestBody CheckInDtos.UpdateCheckInRequest request) {
        return checkInService.update(Long.parseLong(auth.getName()), id, request);
    }

    @org.springframework.web.bind.annotation.DeleteMapping("/api/v1/checkins/{id}")
    public org.springframework.http.ResponseEntity<Void> delete(Authentication auth,
            @org.springframework.web.bind.annotation.PathVariable Long id) {
        checkInService.delete(Long.parseLong(auth.getName()), id);
        return org.springframework.http.ResponseEntity.noContent().build();
    }

    @GetMapping("/api/v1/checkins")
    public List<CheckInDto> list(Authentication auth,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return checkInService.list(Long.parseLong(auth.getName()), from, to);
    }

    @PutMapping("/api/v1/users/me/weekly-goal")
    public CheckInDtos.WeeklyGoalRequest setWeeklyGoal(Authentication auth,
            @Valid @RequestBody CheckInDtos.WeeklyGoalRequest request) {
        checkInService.setWeeklyGoal(Long.parseLong(auth.getName()), request.weeklyGoal());
        return request;
    }

    @GetMapping("/api/v1/users/me/stats")
    public StatsResponse stats(Authentication auth) {
        return checkInService.stats(Long.parseLong(auth.getName()));
    }
}
