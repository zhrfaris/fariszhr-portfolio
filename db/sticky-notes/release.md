# Studio Notes release checklist

Keep collection disabled during combined review. No migration, login, scheduled task or
network access is triggered by building this patch. Only the Notes API traces the native
package. Keep the license files with it. Recheck Linux x64 Node 24 ABI 137, libpq 18.7,
OpenSSL 3.5.10 and the CA bundle after dependency changes. The native driver uses at
most two connections per process. Budget for all function instances and operator sessions.

## 1. Verify the locked target

Use the Neon owner account in the dedicated Studio project super-heart-28892278,
database studio_notes. Confirm the exact direct endpoint, branch and database below
in the provider console and the reviewed locked postcheck. Use the independent
read-only postcheck only while its empty, locked assumptions hold. Do not reinstall.
The four application roles start NOLOGIN NOINHERIT. The owner stays NOLOGIN permanently.
Check the live ACLs, fixed definer search paths, public schema restrictions, lack of
memberships and the negative tests in [the operating contract](README.md).
Never use an Archive, portfolio, shared pooler or provider-admin login in the app.

## 2. Credentials after explicit activation clearance

The database owner needs an interactive trusted terminal or provider-approved
equivalent. Use psql 18 directly with a verified CA, sslmode=verify-full,
channel_binding=require, require_auth=scram-sha-256 and gssencmode=disable.
Check the session identity and project first. Stop if the provider cannot meet
these settings. Use a private password manager with unique random 32-byte hex
values for each service and another independent value for sender signing.

For each approved service separately, set SCRAM password encryption in the operator
session and use the interactive psql password prompt. For example, with a locked
backup account use `SET password_encryption='scram-sha-256';`, then
`\password studio_notes_backup`. Allow LOGIN only on that named account after
checking the grant inventory. Repeat only for the independently cleared moderator
and runtime identities, with runtime last. Do not grant additional rights, memberships
or inheritance. Do not paste secrets into SQL text, URLs, tickets, Git, shell history
or chat. Keep test credentials separate. The locked postcheck will no longer pass
after LOGIN. Check each real service in its own connection before opening ingress.

- Backup may SELECT only notes and allocator. Require the backup preflight below.
- Moderator may read the five approved note columns and execute only moderate and
  expire_submissions. Confirm latest and search from the private CLI. Runtime,
  backup and moderator passwords must never share an environment.
- Runtime uses only CONNECT, schema USAGE and EXECUTE on in_window, lock_hall,
  replay, occupied and publish with the exact approved signatures. Verify no direct
  table or moderation access. Verify the actual branch and endpoint settings are
  visible to this role and the native client can negotiate bound SCRAM.
- Test host checks and peer headers from the deployment before accepting writes.
  Use synthetic data only in the isolated rehearsal. No production smoke write
  without separate approval.

## 3. Backup and maintenance before enabling collection

Use a clean private pg_dump 18 environment. Set PGHOST to the direct host below,
PGPORT=5432, PGDATABASE=studio_notes, PGUSER=studio_notes_backup, PGSSLMODE=verify-full,
PGSSLROOTCERT to the absolute reviewed CA file, PGCHANNELBINDING=require,
PGREQUIREAUTH=scram-sha-256, PGGSSENCMODE=disable and PGCONNECT_TIMEOUT=5.
Use a protected, identity-specific PGPASSFILE outside the checkout or an interactive
prompt. Do not inherit service, hostaddr or options overrides. Run
`psql -Xw -f scripts/studio-notes/backup-check.sql` and require verified_backup=1.
Use the same target for a data-only dump. Example with a private passfile,
a verified recipient and a new private output location, in Bash with pipefail:

```sh
set -euo pipefail
umask 077
psql -Xw -f scripts/studio-notes/backup-check.sql
pg_dump -w -Fc --data-only --no-owner --no-acl -t sticky_notes.notes -t sticky_notes.allocator |
  gpg --batch --encrypt --recipient "$BACKUP_RECIPIENT" --output "$NEW_ARCHIVE"
sha256sum "$NEW_ARCHIVE"
```

Quarantine partial output after failure. Verify decryption, archive inventory and a
restore to a fresh isolated database with the same name. Follow [recovery](README.md)
including deletion reconciliation. Do not back up sender or network markers.
Establish an actual operator, retention window and verified restore before launch.

**Quiet Hall cleanup.** Admission removes expired markers on successful writes.
Expiry is one hour from acceptance. Only the moderator can run the existing cleanup
function outside admission. The private CLI uses an advisory transaction lock and
a five-second statement limit. It is safe to rerun. Never give the web project the
moderator credential.

The optional units in scripts/studio-notes/operator are inactive examples for a
confirmed always-on private Linux host. Provision a dedicated unprivileged user and
a trusted root-owned checkout at /opt/studio-operator with pinned dependencies,
Node 24 at /usr/bin/node and a host-encrypted systemd credential named moderator at
the specified protected path. No environment file. Separately approve installation.
Test an immediate sweep and two scheduled runs, concurrent rejection, reboot catch-up,
failure notification and rotation before relying on it. The timer checks at UTC
minutes 07 and 37 with 15-second accuracy. It catches up once after downtime.
The service limits attempts to three per 15 minutes with 90-second restarts and a
40-second start timeout. Monitor /var/lib/studio-expire/last-success externally.
Alert after 45 minutes without success and stop collection if unresolved within
60 minutes. Recheck after outages. Normal retention is under roughly 91 minutes
including scheduling slack. Extended outages invalidate this target. No scheduler
can guarantee deletion at exactly one hour. Do not enable collection without an
approved, monitored path that also runs during quiet periods.

## 4. Vercel Production only

Use these six settings together only on the approved main build.

| Variable | Required value |
| --- | --- |
| STUDIO_NOTES_DIRECT_HOST | ep-fancy-salad-bsjzb9pb.c-7.ap-southeast-1.aws.neon.tech |
| STUDIO_NOTES_ENDPOINT | ep-fancy-salad-bsjzb9pb |
| STUDIO_NOTES_BRANCH | br-green-fog-bs47zre9 |
| STUDIO_NOTES_PASSWORD | Sensitive runtime-only secret, 16–128 ASCII letters, digits, underscore or hyphen |
| STUDIO_NOTES_SENDER_SECRET | Sensitive independent 64 lowercase hex characters |
| STUDIO_NOTES_ENABLED | 1 only after all checks, absent or 0 otherwise |

Require the platform-provided VERCEL=1, VERCEL_ENV and VERCEL_TARGET_ENV both
production, VERCEL_GIT_COMMIT_REF=main, VERCEL_GIT_REPO_OWNER=zhrfaris and
VERCEL_GIT_REPO_SLUG=fariszhr-portfolio. Do not spoof these. No Studio socket,
pooler, moderator, owner, maintenance or backup variables. No libpq or TLS
overrides. Confirm www.farisazhar.com is still the verified ingress. The apex
redirect must not be used to submit POST. Server configuration is checked at
build and on each request. Rotate by replacing processes, never by reusing a pool.

## 5. Release and rollback

Record the last disabled deployment and exact combined SHA. Require final review
before any production change. After activation verify static controls, HEAD 204
and an authorized window GET, without exposing visitor data. Preserve Index and
the existing Archive gate. For rollback restore the prior disabled artifact,
disable the flag for subsequent builds and verify GET/HEAD/POST 404. If necessary
the owner can lock the runtime login and drain only its sessions. Keep cleanup
running until outstanding tags expire. Preserve the database and backups.
