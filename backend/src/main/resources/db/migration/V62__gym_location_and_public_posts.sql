-- Where a gym is, so people looking for one see the nearest first.
alter table gyms add column latitude double precision;
alter table gyms add column longitude double precision;

-- A staff post the gym chose to show on the global Comunidade feed too.
alter table gym_posts add column public_feed boolean not null default false;
create index idx_gym_posts_public_feed on gym_posts (public_feed, created_at);
