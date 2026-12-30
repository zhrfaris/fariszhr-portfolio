-- Read-only preflight for psql 18, using the private backup identity.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL statement_timeout = 5000;
SELECT 1 / coalesce(bool_and(
  current_database()='studio_notes' AND current_user=session_user AND current_user='studio_notes_backup'
  AND current_setting('server_version_num')::int / 10000 = 18
  AND current_setting('server_encoding')='UTF8'
  AND current_setting('neon.branch_id',true) IS NOT DISTINCT FROM 'br-green-fog-bs47zre9'
  AND current_setting('neon.endpoint_id',true) IS NOT DISTINCT FROM 'ep-fancy-salad-bsjzb9pb'
  AND coalesce(nullif(current_setting('neon.project_id',true),''),'super-heart-28892278')='super-heart-28892278'
  AND r.rolcanlogin AND NOT (r.rolinherit OR r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
  AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid)
  AND NOT EXISTS (SELECT FROM pg_database WHERE datdba=r.oid)
  AND NOT has_database_privilege(current_database(),'CREATE,TEMP,CONNECT WITH GRANT OPTION')
  AND NOT has_schema_privilege('public','USAGE,CREATE')
  AND n.nspowner='studio_notes_owner'::regrole AND has_schema_privilege(n.oid,'USAGE')
  AND NOT has_schema_privilege(n.oid,'CREATE,USAGE WITH GRANT OPTION')
  AND NOT EXISTS (SELECT FROM pg_proc f WHERE f.pronamespace=n.oid AND has_function_privilege(f.oid,'EXECUTE'))
  AND has_table_privilege('sticky_notes.notes','SELECT')
  AND has_table_privilege('sticky_notes.allocator','SELECT')
  AND NOT EXISTS (SELECT FROM pg_class c WHERE c.relnamespace=n.oid AND c.relkind IN ('r','v','p','f','m') AND
       (c.relowner<>n.nspowner OR has_table_privilege(c.oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN') OR
        has_any_column_privilege(c.oid,'INSERT,UPDATE,REFERENCES,SELECT WITH GRANT OPTION') OR
        (c.relname NOT IN ('notes','allocator') AND has_any_column_privilege(c.oid,'SELECT'))))
  )::int,0) AS verified_backup
FROM pg_roles r CROSS JOIN pg_namespace n WHERE r.rolname=current_user AND n.nspname='sticky_notes';
ROLLBACK;
