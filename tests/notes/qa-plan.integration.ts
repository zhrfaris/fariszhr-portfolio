import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { qa } from "../../lib/sticky-notes/qa-target";

function render(...args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", "scripts/notes/plan-neon-qa.ts", ...args],
    { encoding: "utf8", timeout: 8000, env: { PATH: process.env.PATH, NODE_ENV: "test" } });
}

test("offline SQL refuses main, missing pins and unexpected actions before output", () => {
  for (const args of [["bootstrap"], ["bootstrap", qa.parent], ["bootstrap", "br-unknown"],
    ["bootstrap", qa.branch, "extra"], ["migrate", qa.branch]]) {
    const result = render(...args);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, "");
  }
});

test("review-only plans scope grants, transact once and preserve data on rollback", () => {
  for (const action of ["preflight", "bootstrap", "backup", "rollback"]) {
    const { stdout: sql, status } = render(action, qa.branch);
    assert.equal(status, 0);
    assert.ok(sql.includes(qa.branch) && !sql.includes(qa.parent));
    assert.match(sql, /session_user <> current_user/);
    assert.match(sql, /pg_db_role_setting/);
    assert.match(sql, /pg_stat_ssl/);
    assert.doesNotMatch(sql, /CREATE (?:DATABASE|ROLE)|ALTER ROLE|DROP |TRUNCATE TABLE|PASSWORD /i);
    assert.equal(sql.match(/^BEGIN(?: READ ONLY)?;/gm)?.length, 1);
    assert.equal(sql.match(/^(COMMIT|ROLLBACK);/gm)?.length, 1);
    if (action === "preflight") {
      assert.match(sql, /BEGIN READ ONLY;/);
      assert.match(sql, /ROLLBACK;\s*$/);
    } else if (action === "bootstrap") {
      assert.ok(sql.indexOf("$guard$;") < sql.indexOf("CREATE SCHEMA sticky_notes;"));
      assert.match(sql, /001_hall.sql[\s\S]+002_submission_limits.sql[\s\S]+003_network_limits.sql/);
      assert.match(sql, /GRANT EXECUTE ON FUNCTION sticky_notes.reserve_submission\(text,text,text,text\)/);
      assert.doesNotMatch(sql, /GRANT EXECUTE ON FUNCTION sticky_notes.reserve_submission\(text,text\)|sticky_notes_backup|sticky_notes_moderator/);
    } else if (action === "backup") {
      assert.match(sql, /GRANT SELECT ON sticky_notes.notes, sticky_notes.allocator TO sticky_notes_backup/);
      assert.doesNotMatch(sql, /GRANT (?:EXECUTE|UPDATE|INSERT|DELETE)/);
    } else {
      assert.match(sql, /REVOKE USAGE ON SCHEMA sticky_notes FROM sticky_notes_qa/);
      assert.doesNotMatch(sql, /\bGRANT\b|DELETE FROM|INSERT INTO|UPDATE sticky_notes/);
    }
  }
});
