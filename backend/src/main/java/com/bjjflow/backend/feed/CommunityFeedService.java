package com.bjjflow.backend.feed;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.bjjflow.backend.auth.AuthDtos.BeltDto;
import com.bjjflow.backend.checkins.CheckIn;
import com.bjjflow.backend.checkins.CheckInRepository;
import com.bjjflow.backend.common.ApiException;
import com.bjjflow.backend.feed.CommunityFeedDtos.FeedAuthorDto;
import com.bjjflow.backend.feed.CommunityFeedDtos.FeedCommentDto;
import com.bjjflow.backend.feed.CommunityFeedDtos.FeedItemDto;
import com.bjjflow.backend.feed.CommunityFeedDtos.FeedPage;
import com.bjjflow.backend.feed.CommunityFeedDtos.FeedSubmissionDto;
import com.bjjflow.backend.feed.CommunityFeedDtos.LikeResponse;
import com.bjjflow.backend.feed.CommunityFeedDtos.PersonDto;
import com.bjjflow.backend.feed.CommunityFeedDtos.RepostResponse;
import com.bjjflow.backend.feed.CommunityFeedDtos.ShareResponse;
import com.bjjflow.backend.feed.CommunityFeedDtos.TrainingDayDto;
import com.bjjflow.backend.storage.MediaStorage;
import com.bjjflow.backend.submissions.SubmissionLog;
import com.bjjflow.backend.submissions.SubmissionLogRepository;
import com.bjjflow.backend.users.User;
import com.bjjflow.backend.users.UserBeltProgress;
import com.bjjflow.backend.users.UserBeltProgressRepository;
import com.bjjflow.backend.users.UserRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class CommunityFeedService {

    private static final int MAX_COMMENTS = 200;

    private final CheckInRepository checkInRepository;
    private final UserRepository userRepository;
    private final UserBeltProgressRepository beltProgressRepository;
    private final SubmissionLogRepository submissionLogRepository;
    private final CheckInLikeRepository likeRepository;
    private final CheckInCommentRepository commentRepository;
    private final MediaStorage mediaStorage;
    private final com.bjjflow.backend.social.FollowRepository followRepository;
    private final com.bjjflow.backend.notifications.NotificationService notificationService;
    private final com.bjjflow.backend.posts.PostService postService;
    private final CheckInRepostRepository repostRepository;
    private final com.bjjflow.backend.messages.ConversationService conversationService;

    /** Reposts attached to one page of "Seguindo", at most. */
    private static final int MAX_REPOSTS = 20;
    /** Longest "Curtidas" / "Reposts" list. */
    private static final int MAX_PEOPLE = 200;

    /** Gym posts attached to one page of the global feed, at most. */
    private static final int MAX_GYM_POSTS = 20;

    @Transactional(readOnly = true)
    public FeedPage feed(Long requesterId, Long cursor, int limit) {
        return feed(requesterId, cursor, limit, false);
    }

    /** @param following only sessions by people the requester follows, plus their own ("Seguindo"). */
    @Transactional(readOnly = true)
    public FeedPage feed(Long requesterId, Long cursor, int limit, boolean following) {
        List<CheckIn> checkIns;
        if (following) {
            Set<Long> authorIds = new HashSet<>(followRepository.findFollowingIds(requesterId));
            authorIds.add(requesterId);
            checkIns = cursor == null
                    ? checkInRepository.findByVisibilityAndUserIdInOrderByIdDesc("PUBLIC", authorIds, PageRequest.of(0, limit))
                    : checkInRepository.findByVisibilityAndUserIdInAndIdLessThanOrderByIdDesc("PUBLIC", authorIds, cursor,
                            PageRequest.of(0, limit));
        } else {
            checkIns = cursor == null
                    ? checkInRepository.findByVisibilityOrderByIdDesc("PUBLIC", PageRequest.of(0, limit))
                    : checkInRepository.findByVisibilityAndIdLessThanOrderByIdDesc("PUBLIC", cursor, PageRequest.of(0, limit));
        }
        // Private accounts are hidden from the global feed.
        Set<Long> privateUsers = userRepository
                .findAllById(checkIns.stream().map(CheckIn::getUserId).collect(Collectors.toSet())).stream()
                .filter(u -> Boolean.TRUE.equals(u.getPrivateAccount()))
                .map(User::getId)
                .collect(Collectors.toSet());
        FeedPage page = toPage(requesterId, checkIns, limit, privateUsers);
        if (following) {
            // Reposts by the same people, from the same stretch of time as this page's trainings.
            java.time.Instant to = cursor == null
                    ? java.time.Instant.now().plusSeconds(60)
                    : checkInRepository.findById(cursor).map(CheckIn::getCreatedAt).orElse(java.time.Instant.now());
            java.time.Instant from = page.nextCursor() != null && !checkIns.isEmpty()
                    ? checkIns.get(checkIns.size() - 1).getCreatedAt()
                    : java.time.Instant.EPOCH;
            return new FeedPage(page.items(), page.nextCursor(), List.of(),
                    repostsFor(requesterId, authorIdsOf(requesterId), from, to));
        }
        // The global feed also carries gyms' public posts from the same stretch of time:
        // newer than this page's oldest training (or any age, on the last page) and older
        // than the previous page's last one (or now, on the first page).
        java.time.Instant to = cursor == null
                ? java.time.Instant.now().plusSeconds(60)
                : checkInRepository.findById(cursor).map(CheckIn::getCreatedAt).orElse(java.time.Instant.now());
        java.time.Instant from = page.nextCursor() != null && !checkIns.isEmpty()
                ? checkIns.get(checkIns.size() - 1).getCreatedAt()
                : java.time.Instant.EPOCH;
        return new FeedPage(page.items(), page.nextCursor(), postService.publicPosts(from, to, MAX_GYM_POSTS));
    }

    /**
     * One person's public sessions, newest first, for the Treinos tab of their profile.
     * A private account shows them only to itself and to its followers.
     */
    @Transactional(readOnly = true)
    public FeedPage userFeed(Long requesterId, Long userId, Long cursor, int limit) {
        if (!canSeeSessionsOf(requesterId, userId)) {
            return new FeedPage(List.of(), null);
        }
        List<CheckIn> checkIns = cursor == null
                ? checkInRepository.findByVisibilityAndUserIdInOrderByIdDesc("PUBLIC", Set.of(userId), PageRequest.of(0, limit))
                : checkInRepository.findByVisibilityAndUserIdInAndIdLessThanOrderByIdDesc("PUBLIC", Set.of(userId), cursor,
                        PageRequest.of(0, limit));
        return toPage(requesterId, checkIns, limit, Set.of());
    }

    /** Longest look back for the profile's weekly chart and month calendar. */
    private static final int MAX_DAYS_BACK = 120;

    /**
     * Dates, lengths and types of someone's sessions since {@code from} (at most 120 days
     * back), oldest first: the profile's weekly chart, its "this week" numbers and its
     * month calendar. Your own include private sessions; anyone else's only public ones.
     */
    @Transactional(readOnly = true)
    public List<TrainingDayDto> trainingDays(Long requesterId, Long userId, java.time.LocalDate from) {
        if (!canSeeSessionsOf(requesterId, userId)) {
            return List.of();
        }
        java.time.LocalDate today = java.time.LocalDate.now();
        java.time.LocalDate floor = today.minusDays(MAX_DAYS_BACK);
        java.time.LocalDate start = from == null || from.isBefore(floor) ? floor : from;
        boolean mine = userId.equals(requesterId);
        // A day of slack past "today": the phone's date can be ahead of the server's.
        return checkInRepository.findAllByUserIdAndCheckDateBetweenOrderByCheckDateAsc(userId, start, today.plusDays(1))
                .stream()
                .filter(c -> mine || "PUBLIC".equals(c.getVisibility()))
                .map(c -> new TrainingDayDto(c.getCheckDate(), c.getDurationMinutes(), c.getSessionType()))
                .toList();
    }

    /** Your own sessions, a public account's, or a private one's that you follow. */
    private boolean canSeeSessionsOf(Long requesterId, Long userId) {
        if (userId.equals(requesterId)) {
            return true;
        }
        User u = userRepository.findById(userId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "USER_NOT_FOUND", "User not found"));
        return !Boolean.TRUE.equals(u.getPrivateAccount())
                || followRepository.existsByFollowerIdAndFollowingId(requesterId, userId);
    }

    private FeedPage toPage(Long requesterId, List<CheckIn> checkIns, int limit, Set<Long> hiddenAuthors) {
        if (checkIns.isEmpty()) {
            return new FeedPage(List.of(), null);
        }
        List<FeedItemDto> items = toItems(requesterId, checkIns, hiddenAuthors, null, null);
        // Continue the next page from the OLDEST fetched id (not the last shown one)
        // so private-author rows we filtered out are never skipped or duplicated.
        Long nextCursor = checkIns.size() == limit ? checkIns.get(checkIns.size() - 1).getId() : null;
        return new FeedPage(items, nextCursor);
    }

    /** The cards for these trainings; with the two maps, each card says who reposted it and when. */
    private List<FeedItemDto> toItems(Long requesterId, List<CheckIn> checkIns, Set<Long> hiddenAuthors,
            Map<Long, FeedAuthorDto> repostedBy, Map<Long, java.time.Instant> repostedAt) {
        if (checkIns.isEmpty()) {
            return List.of();
        }
        Set<Long> userIds = checkIns.stream().map(CheckIn::getUserId).collect(Collectors.toSet());
        Map<Long, FeedAuthorDto> authors = authorMap(userIds);

        List<Long> checkInIds = checkIns.stream().map(CheckIn::getId).toList();
        Map<Long, List<SubmissionLog>> subsByCheckIn = submissionLogRepository.findByCheckInIdIn(checkInIds).stream()
                .collect(Collectors.groupingBy(SubmissionLog::getCheckInId));
        Map<Long, Long> likeCounts = toCountMap(likeRepository.countByCheckInIds(checkInIds));
        Map<Long, Long> commentCounts = toCountMap(commentRepository.countByCheckInIds(checkInIds));
        Set<Long> liked = new HashSet<>(likeRepository.likedCheckInIds(requesterId, checkInIds));
        Map<Long, Long> repostCounts = toCountMap(repostRepository.countByCheckInIds(checkInIds));
        Set<Long> reposted = new HashSet<>(repostRepository.repostedCheckInIds(requesterId, checkInIds));
        Set<Long> following = new HashSet<>(followRepository.findFollowingIds(requesterId));
        Map<Long, List<FeedAuthorDto>> likedBy = likedByPreview(requesterId, checkIns, likeCounts, following);

        List<FeedItemDto> items = new ArrayList<>(checkIns.size());
        for (CheckIn c : checkIns) {
            FeedAuthorDto author = authors.get(c.getUserId());
            if (author == null || hiddenAuthors.contains(c.getUserId())) {
                continue;
            }
            List<SubmissionLog> subs = subsByCheckIn.getOrDefault(c.getId(), List.of());
            List<FeedSubmissionDto> subDtos = subs.stream()
                    .map(s -> new FeedSubmissionDto(s.getSubmission(), s.getDirection(), qty(s)))
                    .toList();

            items.add(new FeedItemDto(
                    c.getId(),
                    author,
                    c.getSessionType(),
                    c.getDurationMinutes(),
                    c.getCheckDate(),
                    c.getCreatedAt(),
                    c.getTitle(),
                    c.getNotes(),
                    c.getPhotoKey() == null ? null : mediaStorage.urlFor(c.getPhotoKey()),
                    sumQty(subs, "HIT"),
                    sumQty(subs, "CONCEDED"),
                    subDtos,
                    likeCounts.getOrDefault(c.getId(), 0L),
                    commentCounts.getOrDefault(c.getId(), 0L),
                    c.getShareCount() == null ? 0 : c.getShareCount(),
                    liked.contains(c.getId()),
                    following.contains(c.getUserId()),
                    repostCounts.getOrDefault(c.getId(), 0L),
                    reposted.contains(c.getId()),
                    likedBy.getOrDefault(c.getId(), List.of()),
                    repostedBy == null ? null : repostedBy.getOrDefault(c.getId(), null),
                    repostedAt == null ? null : repostedAt.get(c.getId())));
        }
        return items;
    }

    @Transactional
    public LikeResponse toggleLike(Long userId, Long checkInId) {
        CheckIn checkIn = requirePublic(checkInId);
        boolean liked;
        if (likeRepository.existsByCheckInIdAndUserId(checkIn.getId(), userId)) {
            likeRepository.deleteByCheckInIdAndUserId(checkIn.getId(), userId);
            liked = false;
        } else {
            CheckInLike like = new CheckInLike();
            like.setCheckInId(checkIn.getId());
            like.setUserId(userId);
            likeRepository.save(like);
            liked = true;
            notifyActor(checkIn.getUserId(), userId, "curtiu seu treino.", checkIn.getId());
        }
        return new LikeResponse(liked, likeRepository.countByCheckInId(checkIn.getId()));
    }

    @Transactional
    public ShareResponse share(Long userId, Long checkInId) {
        CheckIn checkIn = requirePublic(checkInId);
        checkIn.setShareCount((checkIn.getShareCount() == null ? 0 : checkIn.getShareCount()) + 1);
        checkInRepository.save(checkIn);
        return new ShareResponse(checkIn.getShareCount());
    }

    @Transactional(readOnly = true)
    public List<FeedCommentDto> listComments(Long checkInId) {
        requirePublic(checkInId);
        // Most recent comments only, shown oldest-first.
        List<CheckInComment> comments = new ArrayList<>(
                commentRepository.findByCheckInIdOrderByIdDesc(checkInId, PageRequest.of(0, MAX_COMMENTS)));
        java.util.Collections.reverse(comments);
        Map<Long, FeedAuthorDto> authors = authorMap(
                comments.stream().map(CheckInComment::getUserId).collect(Collectors.toSet()));
        return comments.stream()
                .map(c -> new FeedCommentDto(c.getId(),
                        authors.getOrDefault(c.getUserId(), fallbackAuthor(c.getUserId())),
                        c.getContent(), c.getCreatedAt()))
                .toList();
    }

    @Transactional
    public FeedCommentDto addComment(Long userId, Long checkInId, String content) {
        CheckIn checkIn = requirePublic(checkInId);
        CheckInComment comment = new CheckInComment();
        comment.setCheckInId(checkInId);
        comment.setUserId(userId);
        comment.setContent(content.trim());
        comment = commentRepository.save(comment);
        notifyActor(checkIn.getUserId(), userId, "comentou no seu treino.", checkInId);
        FeedAuthorDto author = authorMap(Set.of(userId)).getOrDefault(userId, fallbackAuthor(userId));
        return new FeedCommentDto(comment.getId(), author, comment.getContent(), comment.getCreatedAt());
    }

    /** The people whose trainings and reposts fill "Seguindo": everyone followed, plus the viewer. */
    private Set<Long> authorIdsOf(Long requesterId) {
        Set<Long> ids = new HashSet<>(followRepository.findFollowingIds(requesterId));
        ids.add(requesterId);
        return ids;
    }

    /**
     * Reposts by these people in (from, to], as cards marked with who reposted. A training
     * reposted by several of them shows once, with the latest repost; private-account and
     * no-longer-public trainings are skipped.
     */
    private List<FeedItemDto> repostsFor(Long requesterId, Set<Long> reposters, java.time.Instant from,
            java.time.Instant to) {
        List<CheckInRepost> reposts = repostRepository.findByUsersBetween(reposters, from, to,
                PageRequest.of(0, MAX_REPOSTS * 2));
        Map<Long, CheckInRepost> latest = new java.util.LinkedHashMap<>();
        for (CheckInRepost r : reposts) {
            latest.putIfAbsent(r.getCheckInId(), r);
        }
        if (latest.isEmpty()) {
            return List.of();
        }
        List<CheckIn> checkIns = checkInRepository.findAllById(latest.keySet()).stream()
                .filter(c -> "PUBLIC".equals(c.getVisibility()))
                .toList();
        Set<Long> privateUsers = userRepository
                .findAllById(checkIns.stream().map(CheckIn::getUserId).collect(Collectors.toSet())).stream()
                .filter(u -> Boolean.TRUE.equals(u.getPrivateAccount()))
                .map(User::getId)
                .collect(Collectors.toSet());
        Map<Long, FeedAuthorDto> reposterDtos = authorMap(
                latest.values().stream().map(CheckInRepost::getUserId).collect(Collectors.toSet()));
        Map<Long, FeedAuthorDto> by = new java.util.HashMap<>();
        Map<Long, java.time.Instant> at = new java.util.HashMap<>();
        latest.forEach((checkInId, r) -> {
            FeedAuthorDto who = reposterDtos.get(r.getUserId());
            if (who != null) {
                by.put(checkInId, who);
                at.put(checkInId, r.getCreatedAt());
            }
        });
        return toItems(requesterId, checkIns, privateUsers, by, at).stream()
                .filter(i -> i.repostedBy() != null)
                .sorted(java.util.Comparator.comparing(FeedItemDto::repostedAt).reversed())
                .limit(MAX_REPOSTS)
                .toList();
    }

    /** Up to two likers per training (not the viewer), people the viewer follows first. */
    private Map<Long, List<FeedAuthorDto>> likedByPreview(Long requesterId, List<CheckIn> checkIns,
            Map<Long, Long> likeCounts, Set<Long> following) {
        Map<Long, List<Long>> ids = new java.util.HashMap<>();
        if (!following.isEmpty()) {
            for (CheckInLike l : likeRepository.likesBy(checkIns.stream().map(CheckIn::getId).toList(), following)) {
                List<Long> list = ids.computeIfAbsent(l.getCheckInId(), k -> new ArrayList<>());
                if (list.size() < 2) {
                    list.add(l.getUserId());
                }
            }
        }
        for (CheckIn c : checkIns) {
            List<Long> list = ids.computeIfAbsent(c.getId(), k -> new ArrayList<>());
            if (list.size() >= 2 || likeCounts.getOrDefault(c.getId(), 0L) <= list.size()) {
                continue;
            }
            for (CheckInLike l : likeRepository.findByCheckInIdOrderByIdDesc(c.getId(), PageRequest.of(0, 4))) {
                if (list.size() < 2 && !l.getUserId().equals(requesterId) && !list.contains(l.getUserId())) {
                    list.add(l.getUserId());
                }
            }
        }
        Map<Long, FeedAuthorDto> people = authorMap(
                ids.values().stream().flatMap(List::stream).collect(Collectors.toSet()));
        Map<Long, List<FeedAuthorDto>> out = new java.util.HashMap<>();
        ids.forEach((checkInId, list) -> out.put(checkInId,
                list.stream().map(people::get).filter(java.util.Objects::nonNull).toList()));
        return out;
    }

    /** Everyone the viewer follows, by name: who to send a training to. */
    @Transactional(readOnly = true)
    public List<FeedAuthorDto> followingPeople(Long requesterId) {
        return authorMap(followRepository.findFollowingIds(requesterId)).values().stream()
                .sorted(java.util.Comparator.comparing(FeedAuthorDto::displayName, String.CASE_INSENSITIVE_ORDER))
                .limit(MAX_PEOPLE * 2L)
                .toList();
    }

    /** One training as a feed card (opened from a shared training in chat or a notification). */
    @Transactional(readOnly = true)
    public FeedItemDto item(Long requesterId, Long checkInId) {
        CheckIn c = requirePublic(checkInId);
        if (!canSeeSessionsOf(requesterId, c.getUserId())) {
            throw new ApiException(HttpStatus.NOT_FOUND, "CHECKIN_NOT_FOUND", "Training not found");
        }
        return toItems(requesterId, List.of(c), Set.of(), null, null).stream().findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CHECKIN_NOT_FOUND", "Training not found"));
    }

    @Transactional
    public RepostResponse toggleRepost(Long userId, Long checkInId) {
        CheckIn checkIn = requirePublic(checkInId);
        if (checkIn.getUserId().equals(userId)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "CANNOT_REPOST_OWN", "You can't repost your own training");
        }
        boolean reposted;
        if (repostRepository.existsByCheckInIdAndUserId(checkInId, userId)) {
            repostRepository.deleteByCheckInIdAndUserId(checkInId, userId);
            reposted = false;
        } else {
            CheckInRepost r = new CheckInRepost();
            r.setCheckInId(checkInId);
            r.setUserId(userId);
            repostRepository.save(r);
            reposted = true;
            notifyActor(checkIn.getUserId(), userId, "repostou seu treino.", checkInId);
        }
        return new RepostResponse(reposted, repostRepository.countByCheckInId(checkInId));
    }

    @Transactional(readOnly = true)
    public List<PersonDto> likers(Long requesterId, Long checkInId) {
        requirePublic(checkInId);
        return people(requesterId, likeRepository.findByCheckInIdOrderByIdDesc(checkInId, PageRequest.of(0, MAX_PEOPLE))
                .stream().map(CheckInLike::getUserId).toList());
    }

    @Transactional(readOnly = true)
    public List<PersonDto> reposters(Long requesterId, Long checkInId) {
        requirePublic(checkInId);
        return people(requesterId, repostRepository.findByCheckInIdOrderByIdDesc(checkInId, PageRequest.of(0, MAX_PEOPLE))
                .stream().map(CheckInRepost::getUserId).toList());
    }

    private List<PersonDto> people(Long requesterId, List<Long> userIds) {
        Map<Long, FeedAuthorDto> dtos = authorMap(userIds);
        Set<Long> following = new HashSet<>(followRepository.findFollowingIds(requesterId));
        return userIds.stream()
                .filter(dtos::containsKey)
                .map(id -> new PersonDto(dtos.get(id), following.contains(id), id.equals(requesterId)))
                .toList();
    }

    /**
     * "Send" in BJJ Flow chat: the training lands as a card in each person's conversation,
     * followed by the note if there is one. Counts toward the card's send number.
     */
    @Transactional
    public CommunityFeedDtos.ShareResponse sendToPeople(Long userId, Long checkInId, List<Long> recipients, String note) {
        CheckIn checkIn = requirePublic(checkInId);
        Set<Long> unique = new java.util.LinkedHashSet<>(recipients);
        unique.remove(userId);
        if (unique.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_RECIPIENT", "Pick someone to send it to");
        }
        String authorName = userRepository.findById(checkIn.getUserId()).map(User::getDisplayName).orElse("—");
        String label = checkIn.getTitle() != null ? checkIn.getTitle() : "treino de " + authorName;
        String text = note == null ? null : note.trim();
        for (Long to : unique) {
            Long conversationId = conversationService.start(userId, to).id();
            conversationService.sendTraining(userId, conversationId, checkInId, "Enviou um treino: " + label);
            if (text != null && !text.isEmpty()) {
                conversationService.send(userId, conversationId, text);
            }
        }
        checkIn.setShareCount((checkIn.getShareCount() == null ? 0 : checkIn.getShareCount()) + unique.size());
        checkInRepository.save(checkIn);
        return new CommunityFeedDtos.ShareResponse(checkIn.getShareCount());
    }

    /** Tell a training's author that someone liked/commented (skips self-actions). */
    private void notifyActor(Long authorId, Long actorId, String action, Long checkInId) {
        if (authorId == null || authorId.equals(actorId)) {
            return;
        }
        String name = userRepository.findById(actorId).map(User::getDisplayName).orElse("Alguém");
        notificationService.notify(authorId, com.bjjflow.backend.notifications.NotificationType.SOCIAL,
                name, action, "checkin:" + checkInId);
    }

    private CheckIn requirePublic(Long checkInId) {
        CheckIn c = checkInRepository.findById(checkInId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "CHECKIN_NOT_FOUND", "Training not found"));
        if (!"PUBLIC".equals(c.getVisibility())) {
            throw new ApiException(HttpStatus.NOT_FOUND, "CHECKIN_NOT_FOUND", "Training not found");
        }
        return c;
    }

    /** Public summaries (name, avatar, belt) of many users at once; unknown ids are left out. */
    public Map<Long, FeedAuthorDto> authorMap(Collection<Long> userIds) {
        if (userIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, User> users = userRepository.findAllById(userIds).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        Map<Long, BeltDto> belts = beltProgressRepository.findAllByUserIdIn(userIds).stream()
                .collect(Collectors.toMap(UserBeltProgress::getUserId, CommunityFeedService::beltOf));
        Map<Long, FeedAuthorDto> out = new java.util.HashMap<>();
        for (Long id : userIds) {
            User u = users.get(id);
            if (u == null) {
                continue;
            }
            out.put(id, new FeedAuthorDto(
                    u.getId(),
                    u.getUsername(),
                    u.getDisplayName(),
                    Boolean.TRUE.equals(u.getPro()),
                    u.getAvatarKey() == null ? null : mediaStorage.urlFor(u.getAvatarKey()),
                    belts.get(id)));
        }
        return out;
    }

    private FeedAuthorDto fallbackAuthor(Long userId) {
        return new FeedAuthorDto(userId, null, "—", false, null, null);
    }

    private static Map<Long, Long> toCountMap(List<Object[]> rows) {
        Map<Long, Long> out = new java.util.HashMap<>();
        for (Object[] row : rows) {
            out.put((Long) row[0], (Long) row[1]);
        }
        return out;
    }

    private static BeltDto beltOf(UserBeltProgress p) {
        var r = p.getBeltRank();
        return new BeltDto(r.getSlug(), r.getName(), r.getNamePt(), r.getColorHex(), p.getStripes());
    }

    private static int qty(SubmissionLog s) {
        return s.getQty() == null ? 0 : s.getQty();
    }

    private static int sumQty(List<SubmissionLog> subs, String direction) {
        return subs.stream().filter(s -> direction.equals(s.getDirection())).mapToInt(CommunityFeedService::qty).sum();
    }
}
