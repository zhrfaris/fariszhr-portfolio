// node --conditions=react-server --import tsx --test tests/notes/expiry.integration.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { POST } from "../../app/api/studio-expire/route";
import { handleExpiry } from "../../lib/sticky-notes/expiry";
import { studioHost, studioBranch, endpointId } from "../../lib/sticky-notes/config";
import type { Query, Transactions } from "../../lib/sticky-notes/native";

const event = {
  "ce-specversion":"1.0", "ce-type":"com.vercel.schedule.v1beta",
  "ce-source":"/schedule/default/studio-expire", "ce-vssnamespace":"default",
  "ce-vssschedulename":"studio-expire", "ce-vssschedulesource":"static",
  "ce-id":"run", "ce-vssscheduleid":"fixture",
};

function request(headers: HeadersInit = event, method = "POST", query = "") {
  return new Request("https://example.invalid/api/studio-expire" + query, {method, headers});
}

test("private static target only, no path, manual invocation endpoint or jitter override", () => {
  const config = JSON.parse(readFileSync("vercel.json","utf8"));
  assert.deepEqual(config.functions["app/api/studio-expire/route.ts"],
    {experimentalTriggers:[{type:"schedule/v1beta"}]});
  assert.deepEqual(config.schedules["studio-expire"],
    {schedule:"7,37 * * * *", timezone:"UTC", function:"api/studio-expire"});
  for (const job of Object.values<{path?:string}>(config.schedules))
    assert.notEqual(job.path,"/api/studio-expire");
});

test("closed by default, no error details, verified transaction before every idempotent sweep", async t => {
  const original = process.env;
  t.after(() => { process.env = original; });
  const env = {
    NODE_ENV:"test" as const, VERCEL:"1", VERCEL_ENV:"production", VERCEL_TARGET_ENV:"production",
    VERCEL_GIT_COMMIT_REF:"main", VERCEL_GIT_REPO_OWNER:"zhrfaris", VERCEL_GIT_REPO_SLUG:"fariszhr-portfolio",
    STUDIO_NOTES_ENABLED:"1", STUDIO_EXPIRY_ENABLED:"1", STUDIO_NOTES_DIRECT_HOST:studioHost,
    STUDIO_NOTES_BRANCH:studioBranch, STUDIO_NOTES_ENDPOINT:endpointId,
    STUDIO_NOTES_SENDER_SECRET:randomBytes(32).toString("hex"), STUDIO_NOTES_PASSWORD:randomBytes(24).toString("hex"),
    STUDIO_EXPIRY_PASSWORD:randomBytes(24).toString("hex"),
  };
  let opens=0, closes=0, sweeps=0;
  let mode="ok";
  function fixture() {
    opens++;
    const tx = (async (parts:TemplateStringsArray,...args:unknown[]) => {
      const sql=parts.join("?");
      if (sql.startsWith("WITH expected")) {
        assert.ok(args.includes("studio_notes_expiry"));
        return [{ok:mode!=="drift"}];
      }
      if (sql.includes("transaction_read_only")) return [{locked:mode!=="unlocked"}];
      if (sql.includes("pg_try_advisory_xact_lock(176669, 1)")) return [{acquired:mode!=="busy"}];
      if (sql === "SELECT sticky_notes.expire_submissions()") {
        if (mode==="down") throw Error(env.STUDIO_EXPIRY_PASSWORD);
        sweeps++;
      } else assert.match(sql,/^SET LOCAL /);
      return [];
    }) as Query;
    const begin:Transactions["begin"] = async (level,body) => {
      assert.equal(level,process.env.STUDIO_NOTES_READ_PROOF ? "read only" : "isolation level read committed");
      return body(tx);
    };
    return {begin,end(){closes++;}};
  }
  async function check(req:Request, status:number) {
    const result=await handleExpiry(req,fixture);
    assert.equal(result.status,status);
    assert.equal(await result.text(),"");
    assert.equal(result.headers.get("cache-control"),"private, no-store");
  }
  process.env={...env};
  for (const key of Object.keys(event)) await check(request({...event,[key]:""}),404);
  for (const field of ["ce-type","ce-source","ce-vssschedulesource","ce-vssnamespace","ce-vssschedulename"])
    await check(request({...event,[field]:"other"}),404);
  await check(request({}),404);
  await check(request(event,"GET"),404);
  await check(request(event,"POST","?force=true"),404);
  for (const change of [{STUDIO_NOTES_DIAGNOSTICS:"1"}, {STUDIO_NOTES_ENABLED:"0"},{STUDIO_EXPIRY_ENABLED:"0"},{STUDIO_EXPIRY_ENABLED:undefined}]) {
    process.env={...env,...change};
    await check(request(),204);
    assert.equal((await POST(request())).status,204);
  }
  for (const change of [{VERCEL_ENV:"preview"},{VERCEL_GIT_COMMIT_REF:"test"},{PGSERVICE:"other"},
    {STUDIO_NOTES_ENDPOINT:"other"},{STUDIO_NOTES_BRANCH:"other"},{STUDIO_OWNER_PASSWORD:"invalid"},
    {STUDIO_MODERATOR_PASSWORD:"invalid"},{STUDIO_BACKUP_PASSWORD:"invalid"}]) {
    process.env={...env,...change};
    await check(request(),503);
  }
  assert.equal(opens,0);
  for (const key of [undefined,"short",env.STUDIO_NOTES_PASSWORD,env.STUDIO_NOTES_SENDER_SECRET]) {
    process.env={...env,STUDIO_EXPIRY_PASSWORD:key};
    assert.equal((await POST(request())).status,503);
  }
  const proof={...env,STUDIO_NOTES_DIAGNOSTICS:"1",STUDIO_EXPIRY_ENABLED:"0",STUDIO_NOTES_READ_PROOF:"expiry"};
  process.env={...proof,STUDIO_NOTES_READ_PROOF:"runtime"};
  await check(request(),204);
  process.env={...proof,STUDIO_EXPIRY_ENABLED:"1"};
  await check(request(),503);
  process.env=proof;
  await check(request({}),404);
  assert.equal(opens,0);
  await check(request(),202);
  for (mode of ["drift","unlocked"]) await check(request(),503);
  assert.equal(opens,3);
  assert.equal(sweeps,0);
  process.env={...env};
  for (mode of ["busy","down","drift"]) await check(request(),503);
  assert.equal(sweeps,0);
  mode="ok";
  await check(request(),200);
  await check(request(),200);
  assert.equal(sweeps,2);
  assert.equal(closes,opens);
});
