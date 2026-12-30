-- Review first. Run manually in an empty, dedicated database under SET ROLE archive_owner.
-- No public schema changes, login creation, credentials or automatic migrations.
BEGIN;
SET LOCAL search_path = pg_catalog;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_namespace WHERE nspname='archive') OR
     EXISTS (SELECT FROM pg_roles WHERE rolname=current_user AND (rolcanlogin OR rolsuper OR rolbypassrls))
     OR current_database() <> 'neondb' OR current_user <> 'archive_owner' OR
     (SELECT count(*) FROM pg_roles WHERE rolname IN ('archive_api','archive_worker')
       AND NOT (rolcanlogin OR rolinherit OR rolcreaterole OR rolcreatedb OR rolsuper OR rolreplication OR rolbypassrls)) <> 2
     OR EXISTS (SELECT FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member
       WHERE r.rolname IN ('archive_worker','archive_api')) THEN
    RAISE EXCEPTION 'Expected clean, unprivileged NOLOGIN roles before activation';
  END IF;
END $$;
CREATE SCHEMA archive;
CREATE TABLE archive.cards (
  id uuid PRIMARY KEY,
  request_hash bytea UNIQUE NOT NULL CHECK (octet_length(request_hash) = 32),
  payload_hash bytea NOT NULL CHECK (octet_length(payload_hash) = 32),
  capability_hash bytea UNIQUE NOT NULL CHECK (octet_length(capability_hash) = 32),
  body bytea NOT NULL,
  destination bytea,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT (statement_timestamp() + interval '720 hours'),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','leased','sent','failed')),
  due_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 6),
  lease uuid,
  CHECK ((lease IS NOT NULL) = (state = 'leased')),
  CHECK ((destination IS NULL) = (state IN ('failed','sent'))),
  CHECK (expires_at <= created_at + interval '720 hours')
);
CREATE INDEX archive_due ON archive.cards (due_at) WHERE state IN ('queued','leased');
CREATE INDEX archive_expiration ON archive.cards (expires_at);
CREATE TABLE archive.limits (
  bucket bytea PRIMARY KEY CHECK (octet_length(bucket) = 32),
  hits integer NOT NULL,
  resets timestamptz NOT NULL
);
CREATE INDEX archive_reset ON archive.limits (resets);
CREATE TABLE archive.attempts (at_time timestamptz NOT NULL);
CREATE INDEX archive_attempt_time ON archive.attempts(at_time);
CREATE TABLE archive.suppressed (digest bytea PRIMARY KEY CHECK (octet_length(digest)=32));
REVOKE ALL ON SCHEMA archive FROM PUBLIC;
REVOKE ALL ON archive.cards, archive.limits, archive.attempts, archive.suppressed FROM PUBLIC;
GRANT USAGE ON SCHEMA archive TO archive_api, archive_worker;
GRANT SELECT, INSERT, UPDATE(hits,resets) ON archive.limits TO archive_api;
GRANT SELECT(id,request_hash,payload_hash,capability_hash,body,state,expires_at),
  INSERT(id,request_hash,payload_hash,capability_hash,body,destination) ON archive.cards TO archive_api;
GRANT INSERT(digest) ON archive.suppressed TO archive_api;
GRANT SELECT(id,body,created_at,expires_at,state,due_at,attempts,lease,destination), UPDATE(state,lease,attempts,due_at,destination), DELETE ON archive.cards TO archive_worker;
GRANT SELECT, UPDATE(resets), DELETE ON archive.limits TO archive_worker;
GRANT SELECT, INSERT, DELETE ON archive.attempts TO archive_worker;
GRANT SELECT ON archive.suppressed TO archive_worker;
-- Workers can only delete expired data. The application never gets a deletion grant.
ALTER TABLE archive.cards ENABLE ROW LEVEL SECURITY;
CREATE POLICY api_read ON archive.cards FOR SELECT TO archive_api USING (expires_at > now());
CREATE POLICY api_create ON archive.cards FOR INSERT TO archive_api WITH CHECK (state='queued');
CREATE POLICY worker_read ON archive.cards FOR SELECT TO archive_worker USING (true);
CREATE POLICY worker_update ON archive.cards FOR UPDATE TO archive_worker
  USING (state IN ('queued','leased') OR expires_at <= now()) WITH CHECK (true);
CREATE POLICY worker_delete ON archive.cards FOR DELETE TO archive_worker USING (expires_at <= now());
ALTER TABLE archive.attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY worker_budget ON archive.attempts FOR SELECT TO archive_worker USING (true);
CREATE POLICY worker_reserve ON archive.attempts FOR INSERT TO archive_worker WITH CHECK (at_time >= now());
CREATE POLICY worker_prune ON archive.attempts FOR DELETE TO archive_worker
  USING (at_time <= now() - interval '31 days');
COMMIT;
