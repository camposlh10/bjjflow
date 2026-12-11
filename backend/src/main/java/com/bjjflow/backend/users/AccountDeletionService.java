package com.bjjflow.backend.users;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.bjjflow.backend.common.ApiException;
import com.bjjflow.backend.storage.MediaStorage;

import jakarta.persistence.EntityManager;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

/**
 * Deletes a person's account from inside the app (required by the stores).
 *
 * The users row stays, emptied, so the gym's own records that point at it (attendance,
 * payments, access logs, belt promotions, matches) keep working; everything that is the
 * person's own goes: profile details, photos, trainings, posts, comments, likes, follows,
 * messages, ratings, sign-ins. What remains shows as "Conta excluída" and can't sign in.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class AccountDeletionService {

    static final String DELETED_NAME = "Conta excluída";

    private final NamedParameterJdbcTemplate jdbc;
    private final MediaStorage mediaStorage;
    private final EntityManager entityManager;

    @Transactional
    public void deleteAccount(Long userId) {
        MapSqlParameterSource u = new MapSqlParameterSource("u", userId);
        Integer alive = jdbc.queryForObject(
                "select count(*) from users where id = :u and deleted_at is null", u, Integer.class);
        if (alive == null || alive == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Account not found");
        }
        guardLastOwner(u);
        // Raw SQL below: write out pending changes first, forget loaded rows after.
        entityManager.flush();

        List<String> media = mediaKeys(u);

        // Trainings, with everything hanging off them.
        String myCheckIns = "(select id from check_ins where user_id = :u)";
        run(u, "delete from check_in_likes where user_id = :u or check_in_id in " + myCheckIns);
        run(u, "delete from check_in_comments where user_id = :u or check_in_id in " + myCheckIns);
        run(u, "delete from check_in_reposts where user_id = :u or check_in_id in " + myCheckIns);
        run(u, "update messages set check_in_id = null where check_in_id in " + myCheckIns);
        run(u, "delete from submission_logs where user_id = :u or check_in_id in " + myCheckIns);
        run(u, "delete from pain_logs where user_id = :u");
        run(u, "delete from pain_assessments where user_id = :u");
        run(u, "delete from check_ins where user_id = :u");

        // Posts on gym walls, and their likes, comments, saves and media.
        String myPosts = "(select id from gym_posts where author_user_id = :u)";
        run(u, "delete from gym_post_likes where user_id = :u or post_id in " + myPosts);
        run(u, "delete from gym_post_comments where user_id = :u or post_id in " + myPosts);
        run(u, "delete from gym_post_saves where user_id = :u or post_id in " + myPosts);
        run(u, "delete from gym_post_media where post_id in " + myPosts);
        run(u, "delete from gym_posts where author_user_id = :u");

        // People: follows, blocks and direct messages (both sides of each conversation).
        run(u, "delete from user_follows where follower_id = :u or following_id = :u");
        run(u, "delete from challenge_blocks where user_id = :u or blocked_user_id = :u");
        String myConversations = "(select id from conversations where user_a_id = :u or user_b_id = :u)";
        run(u, "delete from messages where conversation_id in " + myConversations);
        run(u, "delete from conversations where user_a_id = :u or user_b_id = :u");

        // The rest of what is the person's own.
        for (String table : List.of("user_photos", "user_events", "user_medals", "technique_favorites",
                "personal_techniques", "notifications", "push_tokens", "password_reset_tokens", "email_verification_codes",
                "oauth_accounts", "refresh_tokens", "mfa_recovery_codes", "user_rhythms", "nudges",
                "feedback", "idempotency_records", "gym_join_requests", "gym_reviews", "match_posts",
                "rating_events", "player_ratings", "gym_members")) {
            run(u, "delete from " + table + " where user_id = :u");
        }

        // The emptied account: no way in, nothing personal, not findable.
        run(u.addValue("now", java.sql.Timestamp.from(Instant.now())).addValue("name", DELETED_NAME), """
                update users set
                  email = concat('deleted+', id, '@bjjflow.invalid'),
                  password_hash = '!deleted',
                  username = concat('deleted_', id),
                  display_name = :name,
                  first_name = null, last_name = null, bio = null, city = null, state = null, country = null,
                  age = null, birth_date = null, gender = null, weight_kg = null, height_cm = null,
                  favorite_art = null, training_start_year = null, accent_color = null,
                  avatar_key = null, banner_key = null, certificate_key = null,
                  totp_secret = null, mfa_enabled = false, pro = false, private_account = true,
                  notify_community = false, notify_messages = false, notify_promotions = false,
                  current_streak = 0, longest_streak = 0, last_check_in_date = null,
                  credentials_changed_at = :now, deleted_at = :now, updated_at = :now
                where id = :u
                """);

        entityManager.clear();

        // Files go once the rows are gone for good.
        if (!media.isEmpty() && TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    deleteFiles(userId, media);
                }
            });
        }
        log.info("Account {} deleted", userId);
    }

    /** The only owner of a gym others belong to has to hand it over first. */
    private void guardLastOwner(MapSqlParameterSource u) {
        List<Map<String, Object>> owned = jdbc.queryForList("""
                select m.gym_id,
                       (select count(*) from gym_members o where o.gym_id = m.gym_id and o.role = 'OWNER') as owners,
                       (select count(*) from gym_members a where a.gym_id = m.gym_id) as members
                from gym_members m
                where m.user_id = :u and m.role = 'OWNER'
                """, u);
        for (Map<String, Object> row : owned) {
            long owners = ((Number) row.get("owners")).longValue();
            long members = ((Number) row.get("members")).longValue();
            if (owners <= 1 && members > 1) {
                throw new ApiException(HttpStatus.CONFLICT, "LAST_GYM_OWNER",
                        "Make another member the gym's owner before deleting your account");
            }
        }
    }

    private List<String> mediaKeys(MapSqlParameterSource u) {
        List<String> keys = new ArrayList<>();
        jdbc.query("select avatar_key, banner_key, certificate_key from users where id = :u", u, rs -> {
            keys.add(rs.getString(1));
            keys.add(rs.getString(2));
            keys.add(rs.getString(3));
        });
        keys.addAll(jdbc.queryForList("select storage_key from user_photos where user_id = :u", u, String.class));
        keys.addAll(jdbc.queryForList("select photo_key from check_ins where user_id = :u", u, String.class));
        keys.addAll(jdbc.queryForList("select media_key from personal_techniques where user_id = :u", u, String.class));
        keys.addAll(jdbc.queryForList("select thumbnail_key from personal_techniques where user_id = :u", u,
                String.class));
        keys.addAll(jdbc.queryForList("""
                select m.storage_key from gym_post_media m
                join gym_posts p on p.id = m.post_id
                where p.author_user_id = :u
                """, u, String.class));
        return keys.stream().filter(Objects::nonNull).filter(k -> !k.isBlank()).distinct().toList();
    }

    private void deleteFiles(Long userId, List<String> keys) {
        for (String key : keys) {
            try {
                mediaStorage.delete(key);
            } catch (RuntimeException e) {
                log.warn("Account {}: could not delete media {}: {}", userId, key, e.getMessage());
            }
        }
    }

    private void run(MapSqlParameterSource params, String sql) {
        jdbc.update(sql, params);
    }
}
