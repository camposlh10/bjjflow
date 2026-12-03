package com.bjjflow.backend.gyms;

import static org.assertj.core.api.Assertions.assertThat;

import org.flywaydb.core.Flyway;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * V64 removes the placeholder gyms V3 seeded under real academy names. Runs the upgrade on its
 * own database: migrate to V63, give a brand gym members, posts, classes and payments as a live
 * database might, then apply V64.
 */
class BrandPlaceholderGymsRemovedTest {

    private static final String CODES =
            "('GBCENTRO','ALLTAT','CHKVM','GFCOPA','NUTIJ','ATOSBH','CTLEAO','SOULFLP')";

    @Test
    void upgradeRemovesBrandGymsAndTheirRowsButKeepsAthleteHistory() {
        JdbcDataSource ds = new JdbcDataSource();
        ds.setURL("jdbc:h2:mem:v64-upgrade;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1");
        ds.setUser("sa");
        JdbcTemplate jdbc = new JdbcTemplate(ds);

        flyway(ds, "63").migrate();
        assertThat(count(jdbc, "select count(*) from gyms where invite_code in " + CODES)).isEqualTo(8);

        long brand = jdbc.queryForObject("select id from gyms where invite_code = 'GBCENTRO'", Long.class);
        jdbc.update("insert into gyms (name, city, invite_code, created_at) values ('Equipe Real', 'São Paulo', 'REAL1234', current_timestamp)");
        long real = jdbc.queryForObject("select id from gyms where invite_code = 'REAL1234'", Long.class);

        jdbc.update("insert into users (email, password_hash, display_name, username, created_at, updated_at) "
                + "values ('a@test.invalid', 'x', 'Atleta', 'atleta_v64', current_timestamp, current_timestamp)");
        long user = jdbc.queryForObject("select id from users where username = 'atleta_v64'", Long.class);
        long belt = jdbc.queryForObject("select min(id) from belt_ranks", Long.class);

        for (long gym : new long[] {brand, real}) {
            jdbc.update("insert into gym_members (gym_id, user_id, joined_at) values (?, ?, current_timestamp)", gym, user);
            jdbc.update("insert into gym_posts (gym_id, author_user_id, content, created_at, updated_at) "
                    + "values (?, ?, 'Aviso', current_timestamp, current_timestamp)", gym, user);
            long post = jdbc.queryForObject("select max(id) from gym_posts where gym_id = ?", Long.class, gym);
            jdbc.update("insert into gym_post_likes (post_id, user_id, created_at) values (?, ?, current_timestamp)", post, user);
            jdbc.update("insert into gym_classes (gym_id, name, day_of_week, start_time, end_time, session_type, created_at, updated_at) "
                    + "values (?, 'Gi', 1, time '19:00:00', time '20:30:00', 'GI', current_timestamp, current_timestamp)", gym);
            long klass = jdbc.queryForObject("select max(id) from gym_classes where gym_id = ?", Long.class, gym);
            jdbc.update("insert into class_attendances (gym_class_id, class_date, user_id, created_at) "
                    + "values (?, current_date, ?, current_timestamp)", klass, user);
            jdbc.update("insert into invoices (gym_id, member_user_id, description, amount, due_date, status, provider, created_at, updated_at) "
                    + "values (?, ?, 'Mensalidade', 200, current_date, 'PAID', 'MANUAL', current_timestamp, current_timestamp)", gym, user);
            long invoice = jdbc.queryForObject("select max(id) from invoices where gym_id = ?", Long.class, gym);
            jdbc.update("insert into payment_transactions (gym_id, invoice_id, amount, provider, paid_at, created_at) "
                    + "values (?, ?, 200, 'MANUAL', current_timestamp, current_timestamp)", gym, invoice);
            jdbc.update("insert into belt_promotions (user_id, gym_id, belt_rank_id, created_at) values (?, ?, ?, current_timestamp)", user, gym, belt);
            jdbc.update("insert into user_events (user_id, gym_id, type, occurred_at, created_at) "
                    + "values (?, ?, 'FIRST_TRAINING', current_timestamp, current_timestamp)", user, gym);
        }

        flyway(ds, "64").migrate();

        assertThat(count(jdbc, "select count(*) from gyms where invite_code in " + CODES)).isZero();
        assertThat(count(jdbc, "select count(*) from gyms where id = " + real)).isEqualTo(1);
        for (String table : new String[] {"gym_members", "gym_posts", "gym_classes", "invoices", "payment_transactions"}) {
            assertThat(count(jdbc, "select count(*) from " + table + " where gym_id = " + real)).as(table).isEqualTo(1);
        }
        assertThat(count(jdbc, "select count(*) from gym_post_likes")).isEqualTo(1);
        assertThat(count(jdbc, "select count(*) from class_attendances")).isEqualTo(1);
        // The athlete keeps both promotions and both events; the brand gym's ones lose the link.
        assertThat(count(jdbc, "select count(*) from belt_promotions where user_id = " + user)).isEqualTo(2);
        assertThat(count(jdbc, "select count(*) from belt_promotions where gym_id is null")).isEqualTo(1);
        assertThat(count(jdbc, "select count(*) from user_events where user_id = " + user)).isEqualTo(2);
        assertThat(count(jdbc, "select count(*) from information_schema.tables where table_name = 'brand_seed_gyms'")).isZero();
    }

    private static Flyway flyway(JdbcDataSource ds, String target) {
        return Flyway.configure().dataSource(ds).locations("classpath:db/migration").target(target).load();
    }

    private static int count(JdbcTemplate jdbc, String sql) {
        return jdbc.queryForObject(sql, Integer.class);
    }
}
