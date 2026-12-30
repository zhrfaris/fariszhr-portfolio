import { once } from "node:events";
import assert from "node:assert/strict";
import { test } from "node:test";
import postgres from "postgres";
import { qa, qaConnection } from "../../lib/sticky-notes/qa-target";

const pin = { NOTES_QA_BRANCH: qa.branch, NOTES_QA_ENDPOINT: qa.host };
for (const purpose of ["runtime", "backup"] as const) {
  const runtime = purpose === "runtime";
  const key = runtime ? "NOTES_DATABASE_URL" : "NOTES_BACKUP_DATABASE_URL";
  const host = runtime ? qa.host.replace(".", "-pooler.") : qa.host;
  const role = runtime ? "sticky_notes_qa" : "sticky_notes_backup";
  const raw = "postgresql://" + role + ":fixture%40only@" + host + ":5432/sticky_notes_qa";
  const parse = (s: string) => qaConnection({ ...pin, [key]: s }, purpose);

  test(purpose + " enforces TLS with hostname verification in the lazy driver", async () => {
    for (const query of ["", "?sslmode=require", "?sslmode=verify-full"]) {
      const options = parse(raw + query);
      assert.equal(options.password, "fixture@only");
      assert.equal(options.host, host);
      const client = postgres(options); // No query or connection.
      try {
        assert.deepEqual(client.options.ssl, {
          rejectUnauthorized: true, minVersion: "TLSv1.2", servername: host,
        });
      } finally { await client.end(); }
    }
  });

  test(purpose + " refuses ambiguous options, unsupported binding and target changes", () => {
    for (const s of [
      ...["channel_binding=require", "channel_binding=prefer", "channel_binding=disable",
        "sslmode=require&channel_binding=require", "sslmode=verify-full&sslmode=disable",
        "sslmode=", "sslmode=prefer", "sslmode=no-verify", "sslmode=require&", "host=elsewhere",
        "options=-csearch_path%3Dpublic", "sslmode=require#fragment", "sslmode=require%00", ""]
        .map(query => raw + "?" + query),
      raw + "#", raw + "\n", raw.replace(":5432", ":5433"), raw.replace(":5432", ":"),
      raw.replace(host, host + ".other.invalid"), raw.replace(host, "ep-main.c-7.ap-southeast-1.aws.neon.tech"),
      raw.replace(host, runtime ? qa.host : qa.host.replace(".", "-pooler.")),
      raw.replace("/sticky_notes_qa", "/wrong/../sticky_notes_qa"), raw.replace(role, "owner"),
      raw.replace("fixture%40only", "%ZZ"), raw.replace("fixture%40only", ""), raw.replace("%40", "%00"),
    ]) {
      assert.throws(() => parse(s), { message: "Invalid Neon QA connection settings" });
    }
    const other = "ep-other.c-7.ap-southeast-1.aws.neon.tech";
    assert.throws(() => qaConnection({ ...pin, NOTES_QA_ENDPOINT: other,
      [key]: raw.replace(host, runtime ? other.replace(".", "-pooler.") : other) }, purpose));
    assert.throws(() => qaConnection({ ...pin, NOTES_QA_BRANCH: qa.parent, [key]: raw }, purpose));
  });
}

test("the installed driver never sends a plaintext startup packet when TLS is refused", async t => {
  const { createServer } = await import("node:net");
  const received: Buffer[] = [];
  const server = createServer(socket => {
    socket.on("error", () => {});
    socket.once("data", request => {
      received.push(request);
      socket.write("N");
      socket.once("data", next => { received.push(next); socket.destroy(); });
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const options = qaConnection({ ...pin, NOTES_BACKUP_DATABASE_URL:
    "postgresql://sticky_notes_backup:fixture@" + qa.host + "/sticky_notes_qa?sslmode=require" }, "backup");
  const client = postgres({ ...options, host: "127.0.0.1", port: address.port,
    max: 1, connect_timeout: 2, fetch_types: false });
  try {
    await assert.rejects(client.unsafe("SELECT 1"));
    assert.equal(received[0]?.toString("hex"), "0000000804d2162f"); // PostgreSQL SSLRequest
    // After refusal the driver must either close or start TLS, never send credentials.
    if (received[1]) assert.equal(received[1][0], 0x16);
  } finally { await client.end({ timeout: 1 }); }
});
