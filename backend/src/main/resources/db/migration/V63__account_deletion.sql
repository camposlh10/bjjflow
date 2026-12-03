-- When a person deleted their account in the app (the row stays, emptied, for the gym's records).
alter table users add column deleted_at timestamp with time zone;
