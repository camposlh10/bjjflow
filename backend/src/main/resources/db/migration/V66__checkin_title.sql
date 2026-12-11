-- A training can have a title ("Rola pesado de sexta") shown on the feed, and a
-- longer description (the existing notes) for the details of the session.
ALTER TABLE check_ins ADD COLUMN title VARCHAR(80);
ALTER TABLE check_ins ALTER COLUMN notes SET DATA TYPE VARCHAR(2000);
