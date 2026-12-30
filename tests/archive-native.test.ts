import assert from "node:assert/strict";
import { test } from "node:test";
import { credentials } from "../lib/archive/release/credentials";

test("native configuration rejects wrong roles, poolers, wrong authority and TLS overrides",()=>{
  const url="postgresql://archive_api:fixture@db.invalid/neondb?sslmode=verify-full";
  const parse=(input:string,host="db.invalid")=>credentials("archive_api",{
    ARCHIVE_DATABASE_URL:input,ARCHIVE_DATABASE_HOST:host,
  });
  assert.equal(parse(url).username,"archive_api");
  for (const s of [url.replace("archive_api","archive_worker"),url.replace("neondb","studio_notes"),
    url.replace("verify-full","require"),url+"&channel_binding=disable",url+"#frag",
    url.replace("fixture","%00abc"),url.replace("fixture",""),url.replace("db.invalid","db.invalid:5433")])
    assert.throws(()=>parse(s),/Archive database unavailable/);
  assert.throws(()=>parse(url,"wrong.invalid"));
  const pooled="ep-test-pooler.example.invalid";
  assert.throws(()=>parse(url.replace("db.invalid",pooled),pooled));
});
