-- Run once after 001, as the same isolated owner. No secrets or job references.
BEGIN;
SET LOCAL search_path = pg_catalog;
DO $$
BEGIN
  IF current_database() <> 'neondb' OR current_user <> 'archive_owner' OR
     to_regclass('archive.cards') IS NULL THEN RAISE EXCEPTION 'Unexpected target'; END IF;
END $$;
CREATE TABLE archive.wakes (nonce uuid PRIMARY KEY, received timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON archive.wakes FROM PUBLIC, archive_api;
GRANT INSERT(nonce), SELECT, DELETE ON archive.wakes TO archive_worker;
ALTER TABLE archive.wakes ENABLE ROW LEVEL SECURITY;
CREATE POLICY wake_read ON archive.wakes FOR SELECT TO archive_worker USING (true);
CREATE POLICY wake_insert ON archive.wakes FOR INSERT TO archive_worker WITH CHECK (received=now());
CREATE POLICY wake_prune ON archive.wakes FOR DELETE TO archive_worker USING (received < now()-interval '2 minutes');
COMMIT;
