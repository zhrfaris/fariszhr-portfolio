-- Apply once with a migration role, outside the application build.
BEGIN;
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
REVOKE ALL ON SCHEMA archive FROM PUBLIC;
COMMIT;
