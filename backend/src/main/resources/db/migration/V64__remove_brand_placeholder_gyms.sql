-- V3 seeded 8 placeholder gyms named after real academies and teams (Gracie Barra, Alliance,
-- Checkmat, GFTeam, Nova União, Atos, CT Leão, Soul Fighters) and V12 marked them verified.
-- They were never run by those academies, so remove them and everything hanging off them.
--
-- They are matched by the invite codes V4 gave them: a gym's code is set once when it is created
-- (random, unique), so a real gym can never carry one of these.
--
-- An athlete's own history stays: belt promotions and timeline events only lose the gym link.

CREATE TABLE brand_seed_gyms AS
SELECT id FROM gyms
WHERE invite_code IN ('GBCENTRO', 'ALLTAT', 'CHKVM', 'GFCOPA', 'NUTIJ', 'ATOSBH', 'CTLEAO', 'SOULFLP');

-- Athlete history: keep the rows, drop the gym.
UPDATE belt_promotions SET gym_id = NULL WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
UPDATE user_events SET gym_id = NULL WHERE gym_id IN (SELECT id FROM brand_seed_gyms);

-- Wall posts.
DELETE FROM gym_post_likes WHERE post_id IN (SELECT id FROM gym_posts WHERE gym_id IN (SELECT id FROM brand_seed_gyms));
DELETE FROM gym_post_comments WHERE post_id IN (SELECT id FROM gym_posts WHERE gym_id IN (SELECT id FROM brand_seed_gyms));
DELETE FROM gym_post_media WHERE post_id IN (SELECT id FROM gym_posts WHERE gym_id IN (SELECT id FROM brand_seed_gyms));
DELETE FROM gym_post_saves WHERE post_id IN (SELECT id FROM gym_posts WHERE gym_id IN (SELECT id FROM brand_seed_gyms));
DELETE FROM gym_posts WHERE gym_id IN (SELECT id FROM brand_seed_gyms);

-- Classes, attendance and access control.
DELETE FROM class_attendances
WHERE gym_class_id IN (SELECT id FROM gym_classes WHERE gym_id IN (SELECT id FROM brand_seed_gyms))
   OR access_event_id IN (SELECT id FROM raw_access_events WHERE gym_id IN (SELECT id FROM brand_seed_gyms));
DELETE FROM device_enrollments WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM raw_access_events WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM access_devices WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM bridge_commands WHERE bridge_id IN (SELECT id FROM access_bridges WHERE gym_id IN (SELECT id FROM brand_seed_gyms));
DELETE FROM access_bridges WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM member_credentials WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM biometric_consents WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM gym_classes WHERE gym_id IN (SELECT id FROM brand_seed_gyms);

-- Payments and card machines.
DELETE FROM pos_webhook_events WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM pos_integrations WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM payment_transactions WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM invoices WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM payment_plans WHERE gym_id IN (SELECT id FROM brand_seed_gyms);

-- Shop and profile.
DELETE FROM gym_orders WHERE product_id IN (SELECT id FROM gym_products WHERE gym_id IN (SELECT id FROM brand_seed_gyms));
DELETE FROM gym_products WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM gym_photos WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM gym_reviews WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM gym_medals WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM gym_verification_media WHERE verification_id IN (SELECT id FROM gym_verifications WHERE gym_id IN (SELECT id FROM brand_seed_gyms));
DELETE FROM gym_verifications WHERE gym_id IN (SELECT id FROM brand_seed_gyms);

-- Kids program.
DELETE FROM student_documents WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM gym_document_types WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM guardianships WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM authorized_pickups WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM student_health_info WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM kids_age_groups WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM gym_kids_settings WHERE gym_id IN (SELECT id FROM brand_seed_gyms);

-- Membership and staff tools.
DELETE FROM gym_join_requests WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM gym_student_notes WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM automation_events WHERE gym_id IN (SELECT id FROM brand_seed_gyms);
DELETE FROM gym_members WHERE gym_id IN (SELECT id FROM brand_seed_gyms);

DELETE FROM gyms WHERE id IN (SELECT id FROM brand_seed_gyms);

DROP TABLE brand_seed_gyms;
