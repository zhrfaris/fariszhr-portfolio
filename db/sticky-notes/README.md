# Studio Notes operating contract

The static Studio at / mounts the approved Hall only when STUDIO_NOTES_ENABLED is exactly 1 during the build. The Node route checks configuration again on every request. Leave it unset by default. An enabled build with missing settings must fail. No database calls occur during build or on the homepage. The only web endpoint is /api/notes. There is no mail provider, outbox, scheduled task, login, moderation URL, automatic migration, sample content or browser storage import. Notes never use portfolio credentials. Keep DNS, Vercel settings and migrations outside of application builds.

## Verification

Use Node 24, PostgreSQL 17 binaries and a non-root OS user. Run normal repository checks. From the repository root run the following in a clean local environment. The integration test creates its own private temporary Unix socket and an isolated disposable cluster. It ignores any existing application database and removes only its own test cluster. The scale option raises the global limit only inside that test after the default limits have passed.

```sh
STUDIO_TEST_PG_BIN="$(pg_config --bindir)" STUDIO_TEST_SCALE=1 \
  node --conditions=react-server --import tsx --test tests/notes/*.integration.ts
```

For an interactive rehearsal only, use a fresh socket directory made with mktemp -d /tmp/studio-notes-XXXXXXXX. The local server must listen only on this socket at port 5432 with cluster_name=studio_local. Keep both directory and socket private, disable TCP, and use a disposable cluster. Use the roles and migrations below. Pass the directory as STUDIO_NOTES_SOCKET, set STUDIO_NOTES_ENABLED=1 and generate a local random sender secret. Use the same settings for build and start. Bind Next to 127.0.0.1 only. Never set a socket in a hosted environment.

## Provisioning gate

1. After separate approval, use a new dedicated Studio-only Neon project in Singapore on Free. Verify the exact account, project, branch, endpoint, region, available free capacity and backups independently. Do not connect Archive or other project integrations, inherit branch secrets, copy trial data, or reuse the existing production or trial databases. Stop if isolation, capacity or a zero-cost path is uncertain.
2. In a new, empty UTF-8 database named studio_notes, use an independent operator as database owner. Provision studio_notes_owner as NOLOGIN with no admin privileges. Provision studio_notes_runtime, studio_notes_moderator and studio_notes_backup as ordinary separate logins without memberships, elevated attributes or ownership. Vault passwords outside Git. Allow only the migration operator to SET ROLE studio_notes_owner. Revoke all database and public schema privileges from PUBLIC on this new database. Grant CONNECT only as needed. No application role may inherit owner privileges or obtain any Archive access.
3. Use a verified direct TLS connection as migration operator. Temporarily grant database CREATE to studio_notes_owner solely to create the schema. Run migrations/001_hall.sql then migrations/002_runtime.sql in order, once, with stop-on-error. Revoke that CREATE grant immediately, including on failure. Each file has its own transaction. Stop on drift, ambiguous commit or an existing schema. Verify ownership, fixed search paths, role membership, grants, zero notes, zero cursors and default limits. Check failed table reads and writes as runtime and failed writes as backup. No down migration on rollback.
4. Runtime receives only database CONNECT, sticky_notes schema USAGE and five function executions. Require the production-only variables STUDIO_NOTES_DIRECT_HOST (exact Studio direct endpoint pinned in config.ts), STUDIO_NOTES_ENDPOINT (underlying ep- ID), STUDIO_NOTES_BRANCH (br- ID), STUDIO_NOTES_PASSWORD (runtime only) and STUDIO_NOTES_SENDER_SECRET (32 random bytes encoded as 64 lowercase hex characters). Keep the last two sensitive. No URLs or public client variables. Confirm both Neon identity settings are readable under the runtime role. Remove the former STUDIO_NOTES_POOL_HOST in any future isolated configuration. The client enforces TLS 1.2+, verify-full, mandatory SCRAM channel binding and a pinned CA bundle. Each process has at most two pool clients. Verify connection budget at peak concurrency.
5. Only the production build of zhrfaris/fariszhr-portfolio on main may opt in. Check the approved SHA, project binding, Vercel production environment and target. Validate direct HTTPS ingress at https://www.farisazhar.com/api/notes. Both Host and X-Forwarded-Host must equal www.farisazhar.com. Require X-Forwarded-Proto https. An internal HTTPS localhost URL reconstructed by Next still requires both public host headers. Require the exact www Origin on POST. On HEAD and GET reject any different Origin. Require one matching peer in X-Vercel-Forwarded-For and X-Forwarded-For for session setup and submission. X-Real-IP must agree if present. Reject lists and inconsistent peers. Forwarded never grants authority. Check these conditions at the edge without logging header values or IP addresses. The apex redirects to www externally. Do not follow redirects to submit writes. Keep domain, DNS and SEO policy independent of this gate. Keep the flag off until separately cleared. A change in the flag requires a new build. Never enable a preview by imitating production environment variables. Test both the disabled and enabled artifacts locally first. Confirm the release artifact contains no test listeners or elevated credentials.

## Managed defaults and isolation

Before any grant, inspect the catalog read-only on the new dedicated project. Use a trusted operator. Repeat after grants and before opt-in.

```sql
BEGIN READ ONLY;
SELECT r.rolname, d.datname, d.datallowconn, d.datistemplate,
       has_database_privilege(r.oid,d.oid,'CONNECT') AS can_connect,
       has_database_privilege(r.oid,d.oid,'TEMP') AS can_temp,
       has_database_privilege(r.oid,d.oid,'CREATE') AS can_create
FROM pg_roles r CROSS JOIN pg_database d
WHERE r.rolname IN ('studio_notes_runtime','studio_notes_backup','studio_notes_moderator','studio_notes_owner')
ORDER BY 1,2;
SELECT r.rolname, r.rolsuper, r.rolcreaterole, r.rolcreatedb, r.rolreplication,
       r.rolbypassrls, r.rolcanlogin, parent.rolname AS member_of
FROM pg_roles r LEFT JOIN pg_auth_members m ON m.member=r.oid
LEFT JOIN pg_roles parent ON parent.oid=m.roleid
WHERE r.rolname IN ('studio_notes_runtime','studio_notes_backup','studio_notes_moderator','studio_notes_owner');
ROLLBACK;
```

- Distinguish the effective PUBLIC privileges on managed defaults from application data access. CONNECT alone does not grant table reads. A role-specific REVOKE cannot cancel a grant inherited through PUBLIC. Do not change any managed default, template or system database, PUBLIC privileges there, or provider roles. Never store Studio, Archive or visitor data there.
- Restrict database and schema ACL changes to the newly approved studio_notes database. Require no role memberships or admin attributes on these four roles. Owner has NOLOGIN. Only the three service logins require CONNECT here, no TEMP or CREATE. Verify schema ownership, default privileges, exact routine grants, and negative permission tests. Inspect accessible default databases read-only for untrusted writable objects or privileged functions. Stop if other application data is reachable or a required isolation policy cannot be satisfied. Record any residual managed CONNECT or TEMP explicitly for approval, without claiming exclusive connectivity.
- On Vercel Hobby keep the feature off until connection limits and a maintenance path for quiet periods are verified. Do not depend on a paid scheduler. If a one-hour cleanup schedule cannot be guaranteed, document the residual retention and require a decision before enabling collection.

## Operations

Use only a private workstation for moderation. Do not put moderator or backup keys in the web environment. Use STUDIO_MODERATOR_HOST for the direct Singapore endpoint, STUDIO_MODERATOR_PASSWORD from a local secret manager and the verified STUDIO_NOTES_ENDPOINT and STUDIO_NOTES_BRANCH. For local tests use only STUDIO_NOTES_SOCKET. The CLI checks the target and executes parameterized queries. Do not log visitor content, IDs, bodies, cookies, peer headers, SQL arguments or sensitive search terms. Treat all note text as untrusted.

```sh
node --import tsx scripts/studio-notes/moderate.ts latest --limit 10
node --import tsx scripts/studio-notes/moderate.ts search --text "example" --name "example" --from YYYY-MM-DD --to YYYY-MM-DD
node --import tsx scripts/studio-notes/moderate.ts hide ID
node --import tsx scripts/studio-notes/moderate.ts restore ID
node --import tsx scripts/studio-notes/moderate.ts delete ID --confirm ID
node --import tsx scripts/studio-notes/moderate.ts expire
```

Prefer hiding. Require explicit owner authorization for permanent deletion. Deleted notes retain their reserved geometry and request IDs to prevent replay. Public reads and retries omit hidden and deleted text. Open clients refresh on synchronization. Limits are 3/minute and 20/hour per signed browser, 36/minute and 180/hour per temporary network group, and 60/minute and 600/hour globally. Configure limits through the owner only. Admission deletes expired tags on subsequent requests. Run expire at least hourly through a separately approved private maintenance process to bound retention during quiet periods. No raw IP is stored in these tables. Confirm platform logging and retention separately.

## Backup, recovery and rollback

Use one consistent custom-format data-only pg_dump as studio_notes_backup with --no-owner --no-acl and only -t sticky_notes.notes -t sticky_notes.allocator. Encrypt the archive, restrict readers, verify its digest, record the migration version and document retention and deletion handling. Separately record any customized policy. Do not back up ephemeral rate tags. Keep all material outside the repository and web root.

Rehearse on an empty isolated database with matching migrations and grants. Verify archive inventory and provenance before restore. Remove the singleton allocator seed only on that empty destination. Restore both tables together using pg_restore --data-only --single-transaction --exit-on-error --no-owner --no-privileges --role=studio_notes_owner. Compare ordered row and cursor digests, statuses, geometry and replay keys. Check exclusions, moderated visibility, privileges and a new write before reopening. Reapply any post-backup deletions and moderation before allowing reads. Never restore over the serving database.

Before activation record a known-good disabled deployment. On failure immediately switch back to that artifact and stop writes, including direct access through previous deployment URLs. If needed have the authorized database operator revoke runtime access and drain sessions. Keep the database and backups intact. Check that / has no Notes controls, all three API methods return 404, Index and case routes still work and no consumer is writing. Reconcile ambiguous submissions by their existing request IDs before any forward recovery. Rehearse this independently of Archive delivery and its outbox.


## Native candidate (disabled by default)

Linux x64 Node 24 only, ABI 137. Keep the server-only vendor/studio-pq folder intact.
No native npm lifecycle step is required. The reviewed native bundle, source recipe,
license files, CA pin and SHA manifest travel together. Rebuild and verify after
security updates or runtime changes. Never weaken channel binding or switch to a
pooler on failure. The socket-only local driver remains independent of the native
bundle. Use a clean PG18 test environment for native.integration.ts, including
Python 3, OpenSSL CLI and the disposable PostgreSQL tools. Never point tests at a service.

The optional GET /api/studio-link is for an isolated SSO-protected preview only.
Verify Vercel Authentication independently, with no bypass or public aliases.
No production credentials or Notes flags. After protection review, set only
STUDIO_LINK_PROBE_SHA to the exact reviewed commit for that isolated preview.
It requires preview/studio-native and the generated deployment URL in VERCEL_URL,
not a branch alias. Protection is enforced by Vercel before the function. The SHA
is an opt-in switch, not a credential. Remove the switch after the test.
The check loads and verifies the binary only. It cannot establish service connectivity.
