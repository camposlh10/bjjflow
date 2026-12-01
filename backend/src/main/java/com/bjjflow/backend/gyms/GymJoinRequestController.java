package com.bjjflow.backend.gyms;

import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.bjjflow.backend.gyms.GymJoinRequestService.GymPreviewDto;
import com.bjjflow.backend.gyms.GymJoinRequestService.JoinRequestBody;
import com.bjjflow.backend.gyms.GymJoinRequestService.JoinRequestDto;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

/** A gym's public preview, asking to join it, and the staff's approvals. */
@RestController
@RequestMapping("/api/v1/gyms")
@RequiredArgsConstructor
public class GymJoinRequestController {

    private final GymJoinRequestService service;

    private static Long userId(Authentication auth) {
        return Long.parseLong(auth.getName());
    }

    @GetMapping("/{gymId}/preview")
    public GymPreviewDto preview(Authentication auth, @PathVariable Long gymId) {
        return service.preview(userId(auth), gymId);
    }

    @PostMapping("/{gymId}/join-requests")
    public GymPreviewDto request(Authentication auth, @PathVariable Long gymId,
            @Valid @RequestBody(required = false) JoinRequestBody body) {
        return service.request(userId(auth), gymId, body == null ? null : body.message());
    }

    @DeleteMapping("/{gymId}/join-requests/mine")
    public GymPreviewDto cancel(Authentication auth, @PathVariable Long gymId) {
        return service.cancel(userId(auth), gymId);
    }

    @GetMapping("/me/join-requests")
    public List<JoinRequestDto> pending(Authentication auth) {
        return service.pending(userId(auth));
    }

    @PostMapping("/me/join-requests/{requestId}/approve")
    public ResponseEntity<Void> approve(Authentication auth, @PathVariable Long requestId) {
        service.approve(userId(auth), requestId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/me/join-requests/{requestId}/decline")
    public ResponseEntity<Void> decline(Authentication auth, @PathVariable Long requestId) {
        service.decline(userId(auth), requestId);
        return ResponseEntity.noContent().build();
    }
}
