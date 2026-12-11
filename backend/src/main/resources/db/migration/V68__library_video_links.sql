-- Videos shared into "Minhas técnicas" from Instagram, YouTube, Facebook...: a stored copy of
-- the post's thumbnail (their CDN links expire) and room for long share links.
ALTER TABLE personal_techniques ADD COLUMN thumbnail_key VARCHAR(300);
ALTER TABLE personal_techniques ALTER COLUMN video_url SET DATA TYPE VARCHAR(1000);
