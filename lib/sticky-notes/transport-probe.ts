import "server-only";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { runtimePreloadSafe } from "./preload-probe";

// Observations only. No trust decisions, directory listing, config parsing or loading.
const files = ["OPENSSL_CONF", "SSL_CERT_FILE", "PGSSLROOTCERT"];
const dirs = ["OPENSSL_CONF_INCLUDE", "OPENSSL_MODULES", "OPENSSL_ENGINES", "SSL_CERT_DIR"];
const known = new Set([...files, ...dirs, "OPENSSL_ia32cap", "OPENSSL_armcap", "OPENSSL_TRACE",
  "OPENSSL_MALLOC_FAILURES", "OPENSSL_WIN32_UTF8", "OPENSSL_FIPS", "PGHOST", "PGHOSTADDR",
  "PGPORT", "PGDATABASE", "PGUSER", "PGSERVICE", "PGSSLMODE", "PGOPTIONS", "PGCHANNELBINDING"]);
const hash = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

function evidence(key: string, value: string) {
  const directory = dirs.includes(key);
  if (!directory && !files.includes(key)) return "present";
  const sink = key === "OPENSSL_CONF" && value === "/dev/null";
  if (!sink && (value.length > 512 || /[\s:]/.test(value) ||
      !/^\/(?:opt|var\/runtime|var\/lang|etc\/ssl|etc\/pki|usr\/local|usr\/lib64|usr\/lib|usr\/share)(?:\/[A-Za-z0-9_][A-Za-z0-9_.-]*){1,10}$/.test(value)))
    return "outside_scope";
  if (!sink && !directory && !(key === "OPENSSL_CONF" ? /\.(?:cnf|conf)$/ : /\.(?:crt|pem|cer)$/).test(value))
    return "outside_scope";
  try {
    let parent = "";
    for (const part of value.split("/").slice(1, -1)) {
      parent += "/" + part;
      const dir = fs.lstatSync(parent);
      if (!dir.isDirectory() || dir.uid !== 0 || (dir.mode & 0o022)) return "unsafe_parent";
    }
    const entry = fs.lstatSync(value);
    if (entry.isSymbolicLink() || fs.realpathSync.native(value) !== value) return "noncanonical";
    if (entry.uid !== 0) return "owner";
    const meta = "uid=0 mode=" + (entry.mode & 0o7777).toString(8) + " path_sha256=" + hash(value);
    if (sink) return entry.isCharacterDevice() && entry.rdev === 259 ? "null_device " + meta : "device_mismatch";
    if (entry.mode & 0o6022) return "unsafe_mode";
    if (directory) return entry.isDirectory() ? "directory " + meta : "not_directory";
    if (!entry.isFile() || entry.size > 2097152) return "unsupported_file";
    const same = (s: fs.Stats) => s.dev === entry.dev && s.ino === entry.ino && s.mode === entry.mode &&
      s.uid === entry.uid && s.size === entry.size && s.ctimeMs === entry.ctimeMs && s.mtimeMs === entry.mtimeMs;
    const fd = fs.openSync(value, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      if (!same(fs.fstatSync(fd))) return "changed";
      const data = Buffer.alloc(entry.size);
      if (fs.readSync(fd, data, 0, entry.size, 0) !== entry.size || !same(fs.fstatSync(fd))) return "changed";
      return "file " + meta + " file_sha256=" + hash(data);
    } finally { fs.closeSync(fd); }
  } catch { return "unavailable"; }
}

export function transportEvidence() {
  const env = process.env;
  const facts: Record<string, string> = {};
  for (const key of Object.keys(env)) {
    if (!/^(OPENSSL_|SSL_CERT_|PG[A-Z_]|LD_PRELOAD)/.test(key) || key === "LD_PRELOAD") continue;
    if (known.has(key)) facts[key] = env[key] ? evidence(key, env[key]!) : "empty";
    else facts[key.startsWith("PG") ? "pg_other" : key.startsWith("OPENSSL_") ? "openssl_other" :
      key.startsWith("SSL_CERT_") ? "cert_other" : "preload_other"] = "present";
  }
  facts.preload = !runtimePreloadSafe(env) ? "rejected" : env.LD_PRELOAD ? "pinned" : "absent";
  for (const [key, expected] of Object.entries({ VERCEL: "1", VERCEL_TARGET_ENV: "production",
    VERCEL_GIT_COMMIT_REF: "main", VERCEL_GIT_REPO_OWNER: "zhrfaris", VERCEL_GIT_REPO_SLUG: "fariszhr-portfolio" })) {
    if (env[key] !== expected) facts[key] = env[key] ? "mismatch" : "missing";
  }
  return JSON.stringify(facts);
}
