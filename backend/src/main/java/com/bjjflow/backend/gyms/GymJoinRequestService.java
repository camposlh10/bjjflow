package com.bjjflow.backend.gyms;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.bjjflow.backend.classes.GymClassRepository;
import com.bjjflow.backend.common.ApiException;
import com.bjjflow.backend.feed.CommunityFeedDtos.FeedAuthorDto;
import com.bjjflow.backend.feed.CommunityFeedService;
import com.bjjflow.backend.notifications.NotificationService;
import com.bjjflow.backend.notifications.NotificationType;
import com.bjjflow.backend.storage.MediaStorage;
import com.bjjflow.backend.users.User;
import com.bjjflow.backend.users.UserRepository;

import lombok.RequiredArgsConstructor;

/**
 * Finding a gym in the app and asking to join it: a public preview of the gym,
 * the request, and the staff's approve / decline. Approving makes the member a
 * student, the same as joining with the invite code.
 */
@Service
@RequiredArgsConstructor
public class GymJoinRequestService {

    public static final String PENDING = "PENDING";
    public static final String APPROVED = "APPROVED";
    public static final String DECLINED = "DECLINED";
    public static final String CANCELLED = "CANCELLED";

    /** What someone outside the gym sees before asking to join. */
    public record GymPreviewDto(Long id, String name, String city, String description, String logoUrl,
            long memberCount, long classCount, List<String> photoUrls,
            /** The viewer's latest request to this gym: PENDING, DECLINED, or null. */
            String myRequest, boolean alreadyInAGym) {
    }

    public record JoinRequestDto(Long id, FeedAuthorDto user, String city, String message, Instant createdAt) {
    }

    public record JoinRequestBody(@jakarta.validation.constraints.Size(max = 200) String message) {
    }

    private final JdbcTemplate jdbc;
    private final GymRepository gymRepository;
    private final GymMemberRepository gymMemberRepository;
    private final GymPhotoRepository gymPhotoRepository;
    private final GymClassRepository gymClassRepository;
    private final UserRepository userRepository;
    private final CommunityFeedService communityFeedService;
    private final NotificationService notificationService;
    private final MediaStorage mediaStorage;

    @Transactional(readOnly = true)
    public GymPreviewDto preview(Long userId, Long gymId) {
        Gym gym = requireGym(gymId);
        List<String> photos = gymPhotoRepository.findAllByGymIdOrderByPositionAsc(gymId).stream()
                .limit(6).map(p -> mediaStorage.urlFor(p.getStorageKey())).toList();
        return new GymPreviewDto(gym.getId(), gym.getName(), gym.getCity(), gym.getDescription(),
                gym.getLogoKey() == null ? null : mediaStorage.urlFor(gym.getLogoKey()),
                gymMemberRepository.findAllByGymId(gymId).size(), gymClassRepository.countByGymIdAndActiveTrue(gymId),
                photos, latestStatus(userId, gymId), gymMemberRepository.findFirstByUserId(userId).isPresent());
    }

    /** Asks to join; the gym's owner and instructors are notified. Asking twice keeps one request. */
    @Transactional
    public GymPreviewDto request(Long userId, Long gymId, String message) {
        Gym gym = requireGym(gymId);
        if (gymMemberRepository.findFirstByUserId(userId).isPresent()) {
            throw new ApiException(HttpStatus.CONFLICT, "ALREADY_IN_GYM", "You already belong to a gym");
        }
        if (!PENDING.equals(latestStatus(userId, gymId))) {
            jdbc.update("INSERT INTO gym_join_requests (gym_id, user_id, status, message, created_at) VALUES (?, ?, ?, ?, ?)",
                    gymId, userId, PENDING, blankToNull(message), Timestamp.from(Instant.now()));
            String name = userRepository.findById(userId).map(User::getDisplayName).orElse("Alguém");
            for (GymMember staff : gymMemberRepository.findAllByGymId(gym.getId())) {
                if (staff.getRole() != GymRole.MEMBER) {
                    notificationService.notify(staff.getUserId(), NotificationType.ACADEMY, name,
                            "pediu para entrar na academia.", "gym-requests");
                }
            }
        }
        return preview(userId, gymId);
    }

    @Transactional
    public GymPreviewDto cancel(Long userId, Long gymId) {
        jdbc.update("UPDATE gym_join_requests SET status = ?, decided_at = ? WHERE gym_id = ? AND user_id = ? AND status = ?",
                CANCELLED, Timestamp.from(Instant.now()), gymId, userId, PENDING);
        return preview(userId, gymId);
    }

    /** Pending requests to the staff member's gym, oldest first. */
    @Transactional(readOnly = true)
    public List<JoinRequestDto> pending(Long staffId) {
        GymMember staff = requireStaff(staffId);
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, user_id, message, created_at FROM gym_join_requests WHERE gym_id = ? AND status = ? ORDER BY created_at",
                staff.getGymId(), PENDING);
        List<Long> userIds = rows.stream().map(r -> ((Number) r.get("user_id")).longValue()).toList();
        Map<Long, FeedAuthorDto> people = communityFeedService.authorMap(userIds);
        Map<Long, User> users = new java.util.HashMap<>();
        userRepository.findAllById(userIds).forEach(u -> users.put(u.getId(), u));
        List<JoinRequestDto> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Long uid = ((Number) r.get("user_id")).longValue();
            FeedAuthorDto person = people.get(uid);
            if (person == null) {
                continue;
            }
            User u = users.get(uid);
            String city = u == null ? null : u.getCity();
            Object created = r.get("created_at");
            Instant at = created instanceof Timestamp ts ? ts.toInstant()
                    : created instanceof java.time.OffsetDateTime odt ? odt.toInstant() : null;
            out.add(new JoinRequestDto(((Number) r.get("id")).longValue(), person, city, (String) r.get("message"), at));
        }
        return out;
    }

    /** Approves: the person becomes a student of the gym and is told so. */
    @Transactional
    public void approve(Long staffId, Long requestId) {
        GymMember staff = requireStaff(staffId);
        Map<String, Object> req = requirePending(staff.getGymId(), requestId);
        Long userId = ((Number) req.get("user_id")).longValue();
        if (gymMemberRepository.findFirstByUserId(userId).isPresent()) {
            // They joined another gym meanwhile: the request no longer applies.
            decide(requestId, CANCELLED, staffId);
            throw new ApiException(HttpStatus.CONFLICT, "ALREADY_IN_GYM", "This person already belongs to a gym");
        }
        GymMember member = new GymMember();
        member.setGymId(staff.getGymId());
        member.setUserId(userId);
        member.setRole(GymRole.MEMBER);
        gymMemberRepository.save(member);
        decide(requestId, APPROVED, staffId);
        // Their other open requests no longer apply.
        jdbc.update("UPDATE gym_join_requests SET status = ?, decided_at = ? WHERE user_id = ? AND status = ?",
                CANCELLED, Timestamp.from(Instant.now()), userId, PENDING);
        String gymName = gymRepository.findById(staff.getGymId()).map(Gym::getName).orElse("a academia");
        notificationService.notify(userId, NotificationType.ACADEMY, "Bem-vindo à " + gymName,
                "Seu pedido foi aprovado. Agora você vê a agenda, o mural e o ranking da academia.", "gym:" + staff.getGymId());
    }

    @Transactional
    public void decline(Long staffId, Long requestId) {
        GymMember staff = requireStaff(staffId);
        requirePending(staff.getGymId(), requestId);
        decide(requestId, DECLINED, staffId);
    }

    // ---------------------------------------------------------------- helpers

    private String latestStatus(Long userId, Long gymId) {
        String status = jdbc.query(
                "SELECT status FROM gym_join_requests WHERE gym_id = ? AND user_id = ? ORDER BY created_at DESC, id DESC",
                rs -> rs.next() ? rs.getString(1) : null, gymId, userId);
        return PENDING.equals(status) || DECLINED.equals(status) ? status : null;
    }

    private Map<String, Object> requirePending(Long gymId, Long requestId) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT id, user_id FROM gym_join_requests WHERE id = ? AND gym_id = ? AND status = ?", requestId, gymId, PENDING);
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "REQUEST_NOT_FOUND", "Request not found");
        }
        return rows.get(0);
    }

    private void decide(Long requestId, String status, Long staffId) {
        jdbc.update("UPDATE gym_join_requests SET status = ?, decided_at = ?, decided_by = ? WHERE id = ?",
                status, Timestamp.from(Instant.now()), staffId, requestId);
    }

    private GymMember requireStaff(Long userId) {
        GymMember m = gymMemberRepository.findFirstByUserId(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NO_GYM", "You are not in a gym"));
        if (m.getRole() == GymRole.MEMBER) {
            throw new ApiException(HttpStatus.FORBIDDEN, "NOT_STAFF", "Only the gym's staff can do this");
        }
        return m;
    }

    private Gym requireGym(Long gymId) {
        return gymRepository.findById(gymId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "GYM_NOT_FOUND", "Gym not found"));
    }

    private static String blankToNull(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }
}
