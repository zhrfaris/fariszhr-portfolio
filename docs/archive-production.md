# The Archive • local release candidate

Keep all Archive flags unset. Public /archive stays Coming Soon. This is an offline review plan. No deployment, publication, account changes, schema changes on hosted systems or real delivery are authorized. Odasaku decides release readiness.

## 1. Public journal first

Use Node 24 and the repository lock. Keep DNS, site metadata and Studio unchanged. Archive gates require VERCEL=1, VERCEL_ENV=production, exact Host www.farisazhar.com and trusted x-forwarded-proto https. Reject QA settings and worker credentials. Confirm header normalization on a separately approved rehearsal. The logo returns to the top of this journal. The recipient opens two cards on desktop and one message sheet on mobile.

The checked-in server projection is {}. Separately approve rights, alt text, 016 crop, 162 JPEG variants with ICC, 30 support PNGs and font. Verify immutable Cloudinary versions, hashes, actual byte lengths, content type, ICC, dimensions, CORS, cache and free transfer headroom. Keep authenticated objects intact. Never package a review manifest, path, master, location, signature or fallback. Use tests/archive-release.test.ts for public-derivatives-v1 schema and 193 version keys. Review the exact public fields including copy. Compute independent ARCHIVE_PUBLIC_SHA256 on UTF-8 JSON with recursively sorted object keys (JS default sort), original array order, JSON.stringify compact output and no newline. Record the reviewed digest separately.

In a fresh external git archive of the approved tree, install locked dependencies. Run node_modules/.bin/tsx scripts/archive-release/project.ts EXTERNAL_PUBLIC_JSON REVIEWED_SHA256 before the normal Next build. It refuses a working checkout, a populated target or a bad pin. The static server import travels in the function bundle and is rechecked at runtime. Supply this staged source to a future reviewed build, or separately approve the public-only JSON as a release input in source control. No absolute runtime file. No projection in middleware. A changed projection requires a rebuild and matching pin. The 2160 download verifies length, MIME and digest, with a 4,400,000-byte ceiling below the 4.5 MB function response limit.

Only after publication approval set ARCHIVE_PUBLIC=enabled with the pin. Leave every other Archive gate off. All send controls stay visibly disabled, including the viewer. Verify logo, theme, downloads and contact. Rehearse rollback to Coming Soon before opening any other gate.

## 2. Dedicated database

Use a fresh, dedicated Neon project and branch with neondb as its only application database. Never share Studio data, owners, credentials, backups or integrations. Hosted defaults are unverified. Never modify postgres, template databases or provider databases. Under separate authorization inventory in read-only sessions before bootstrap and after upgrades.

```sql
SELECT datname,datistemplate,datallowconn,pg_get_userbyid(datdba),datacl FROM pg_database;
SELECT rolname,rolinherit,rolsuper,rolbypassrls,rolcreatedb,rolcreaterole,rolreplication,
  ARRAY(SELECT roleid::regrole FROM pg_auth_members WHERE member=r.oid)
FROM pg_roles r WHERE rolname IN ('archive_api','archive_worker','archive_owner');
SELECT current_database(),session_user,current_user,datname,
  has_database_privilege(oid,'CONNECT'),has_database_privilege(oid,'TEMP'),
  has_database_privilege(oid,'CREATE') FROM pg_database;
SELECT nspname,has_schema_privilege(oid,'USAGE'),has_schema_privilege(oid,'CREATE')
FROM pg_namespace;
SELECT schemaname,tablename,tableowner,rowsecurity FROM pg_tables
WHERE schemaname NOT IN ('pg_catalog','information_schema');
```

Repeat effective privilege checks as each runtime login. Inspect non-system relations, views, extensions, functions, grants and owners in every permitted catalog with an authorized auditor. Verify no user data or writable shared schemas there. postgres and genuine template0/1 may retain default CONNECT. The guard permits neon_maintenance only if inaccessible. Any extra app database, unrecognized provider database, unverifiable catalog, elevated membership including neon_superuser, or unexpected grants block release. Runtime checks cannot inspect another database's contents. Investigate drift before reopening.

Only in the new neondb revoke PUBLIC database and public schema rights. Use NOLOGIN archive_owner and initially NOLOGIN NOINHERIT unprivileged archive_api and archive_worker without memberships. Grant runtime CONNECT only to neondb. Under SET ROLE archive_owner apply scripts/archive-release/001-archive.sql then 002-wake.sql once. Verify ACLs and RLS before enabling runtime logins. No TEMP, CREATE, public schema usage or other app access. Use role-specific ARCHIVE_DATABASE_URL with sslmode=verify-full and pinned ARCHIVE_DATABASE_HOST. Test negative grants, restore, concurrency and latency. Set ARCHIVE_DB_VERIFIED=yes only after both role checks.

## 3. Worker and delivery

Build a separate project offline with node scripts/archive-release/package-worker.mjs NEW_EXTERNAL_DIR. Check emitted file list and lock. Use Vercel Other, Node 24, public output, no framework, no inherited variables. Only api/wake.js is a function. Verify Hobby eligibility including personal use, function execution, transfer, invocations, platform protection, Neon and Resend Free allowances across all usage. No paid overages. Stop if uncertain.

Both projects need their own DB login, persistent ARCHIVE_CARD_KEY (32 random bytes, base64url), pinned ARCHIVE_WORKER_HOST (dedicated stable project.vercel.app), verified DB flag and independent switches ARCHIVE_PUBLIC, ARCHIVE_READ and ARCHIVE_FEEDBACK set to enabled for sending. Only web has ARCHIVE_WAKE_SIGN (Ed25519 PKCS8 DER base64) and ARCHIVE_WEBHOOK_KEY. Only worker has ARCHIVE_WAKE_VERIFY (matching public SPKI DER base64), ARCHIVE_WORKER=enabled, ARCHIVE_SEND_KEY (send only), ARCHIVE_FROM on postcards.farisazhar.com, ARCHIVE_FREE_LIMIT (1–1240, actual remaining 31-day budget) and ARCHIVE_DISPATCH=enabled. No web key inheritance. Use no tracking, request-body logs, referrers, analytics or session replay. Retain the encryption key for outstanding links and suppression HMACs.

Enable reads and verify https://www.farisazhar.com/archive/recipient#CAPABILITY with synthetic data. Browser POSTs to /api/archive/letter and /api/archive/send require the exact www Origin and a trusted single client IP. Verify signed bounce and complaint events at https://www.farisazhar.com/api/archive/feedback and suppression. Keep feedback available during intake shutdown. Require abuse controls, edge throttling including worker traffic, quota alarms and redaction before setting ARCHIVE_ABUSE_GUARD=verified. These flags record operator verification. Monitor runtime health separately.

Every committed pending intake requests one immediate empty HTTPS POST to /api/wake. No job ID or personal payload travels there. Signature covers method, endpoint, timestamp and UUID. Reject outside 30 seconds, persist nonce once, prune after two minutes. Public network reachability still consumes function invocations. Worker claims one oldest due lease, runs bounded cleanup, reserves before provider I/O. Web limits wakes to one per job per ten seconds and 120 per 24-hour bucket. Provider ceiling is one per second, 40 per rolling day and the rolling cap including failures. Only persisted provider acceptance with an ID shows success. Timeouts remain unconfirmed. Retry the unchanged draft with its original key. Reload loses in-memory state.

## 4. Recovery and rollback

No scheduler or queue installed. Hobby classic daily cron cannot guarantee prompt retries. Do not depend on beta Queues or Schedules. A retry or later intake can wake backlog. Before opening intake require an approved reliable recovery owner and runner within verified free limits. Run signer(process.env)() from the trusted web environment on a bounded cadence, including quiet periods. Monitor counts, oldest lease, failures and spend. Reconcile uncertain receipts within 24 hours. Verify recovery independently with synthetic failures and set ARCHIVE_WORKER_VERIFIED=yes and ARCHIVE_RECOVERY_VERIFIED=yes on web only. Until recovery is proven keep ARCHIVE_ACCEPT unset. Enable it last only with approval.

Pause intake then dispatch. Preserve receipts, outbox, media, reads, feedback and keys. A 60-second lease, six-try ceiling and 24-hour cutoff constrain retries. Do not replay stale jobs. Signed wakes with dispatch disabled still clean expired cards (720 hours), quotas and 31-day attempt records. Monitor cleanup even when closed. Approve suppression, backup and provider retention. Emergency public closure suspends links. Restore the prior build without dropping data.

## Local proof

Run repository checks and npm test. ARCHIVE_TEST_SOCKET enables destructive fixture tests only on a fresh local PostgreSQL 17 cluster named archive_disposable_test with private Unix socket, no TCP, administrator harness and port 57492. Bootstrap only that disposable fixture as above. Never point tests at existing data. Stop it after tests. Use mocked transport and offline browser asset interception.
