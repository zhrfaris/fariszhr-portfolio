-- Only after operator checks the project, branch, endpoint and expiry in Neon.
-- Fresh connection AS sticky_notes_qa, not SET ROLE. Run on direct and pooled.
-- All columns must be true. Missing objects, no row or NULL mean STOP.
BEGIN READ ONLY;
WITH r AS (SELECT * FROM pg_catalog.pg_roles WHERE rolname = session_user)
SELECT
 current_database() = 'sticky_notes_qa' AND current_user = session_user
   AND session_user = 'sticky_notes_qa' AS runtime_identity,
 coalesce(current_setting('studio.qa_branch',true) = 'br-steep-moon-bsu0un8s',false) AS branch_marker,
 NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
   AND rolcanlogin AND NOT EXISTS (
     SELECT 1 FROM pg_catalog.pg_auth_members WHERE member = r.oid
   ) AS ordinary_login,
 NOT EXISTS (SELECT 1 FROM pg_catalog.pg_database WHERE datdba = r.oid)
   AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE nspowner = r.oid)
   AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class WHERE relowner = r.oid)
   AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc WHERE proowner = r.oid) AS no_ownership,
 NOT has_database_privilege(current_database(),'CREATE,TEMPORARY')
   AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace WHERE has_schema_privilege(oid,'CREATE'))
   AND has_schema_privilege('sticky_notes','USAGE') AS no_ddl,
 has_table_privilege('sticky_notes.allocator','SELECT')
   AND has_column_privilege('sticky_notes.allocator','desktop_next','UPDATE')
   AND has_column_privilege('sticky_notes.allocator','mobile_next','UPDATE')
   AND NOT has_column_privilege('sticky_notes.allocator','singleton','UPDATE')
   AND NOT has_any_column_privilege('sticky_notes.allocator','INSERT')
   AND NOT has_table_privilege('sticky_notes.allocator','DELETE,TRUNCATE,TRIGGER,REFERENCES') AS allocator_access,
 NOT has_any_column_privilege('sticky_notes.notes','UPDATE')
   AND NOT has_table_privilege('sticky_notes.notes','DELETE,TRUNCATE,TRIGGER,REFERENCES')
   AND NOT has_any_column_privilege('sticky_notes.notes','REFERENCES')
   AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute
    WHERE attrelid='sticky_notes.notes'::regclass AND attnum>0 AND NOT attisdropped
      AND (has_column_privilege(attrelid,attnum,'INSERT') IS DISTINCT FROM
        (attname IN ('request_id','message','name','desktop_x','desktop_y','desktop_angle',
                     'desktop_height','mobile_x','mobile_y','mobile_angle','mobile_height'))
        OR NOT has_column_privilege(attrelid,attnum,'SELECT'))
   ) AS notes_access,
 NOT EXISTS (
   SELECT 1 FROM (VALUES ('sticky_notes.limits'),('sticky_notes.recent_submissions')) t(obj)
    WHERE has_any_column_privilege(obj,'SELECT,INSERT,UPDATE,REFERENCES')
       OR has_table_privilege(obj,'DELETE,TRUNCATE,TRIGGER')
 ) AS no_limit_table_access,
 has_function_privilege('sticky_notes.footprint(float8,float8,float8,float8,float8)','EXECUTE')
   AND has_function_privilege('sticky_notes.reserve_submission(text,text,text,text)','EXECUTE')
   AND NOT has_function_privilege('sticky_notes.reserve_submission(text,text)','EXECUTE')
   AND NOT has_function_privilege('sticky_notes.expire_submissions()','EXECUTE') AS runtime_functions,
 (SELECT count(*)=2 FROM pg_catalog.pg_constraint
    WHERE conrelid='sticky_notes.notes'::regclass AND contype='x' AND convalidated) AS both_exclusions
FROM r;
ROLLBACK;
