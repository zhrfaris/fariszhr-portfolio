import "server-only";
import { createHash } from "node:crypto";
import fs from "node:fs";

// Observed on production 028d0c6. A provider update requires independent review.
const pathPin = "43899605683a78d834a168d999b050973e248c805e94b8c39fc2bbe8de1eee00";
const filePin = "0a8bd2b3ccfd68bed4b6820e3b4c822c3b05452fc74ca7def99f3c6fc51c3e09";
const runtime = process.env;
const initial = runtime.LD_PRELOAD;
let verified: fs.Stats | undefined;

function sameFile(a: fs.Stats, b: fs.Stats) {
  return a.dev === b.dev && a.ino === b.ino && a.mode === b.mode && a.uid === b.uid &&
    a.size === b.size && a.ctimeMs === b.ctimeMs && a.mtimeMs === b.mtimeMs;
}

// Only the original process environment, never a configuration object or a changed loader.
export function runtimePreloadSafe(env: Readonly<Record<string, string | undefined>>) {
  if (!env.LD_PRELOAD) return initial === undefined && env.LD_PRELOAD === undefined;
  if (env !== runtime || env !== process.env || env.LD_PRELOAD !== initial ||
      env.NODE_ENV !== "production" || env.VERCEL !== "1" || env.VERCEL_ENV !== "production" ||
      env.VERCEL_TARGET_ENV !== "production" || env.VERCEL_GIT_COMMIT_REF !== "main" ||
      env.VERCEL_GIT_REPO_OWNER !== "zhrfaris" || env.VERCEL_GIT_REPO_SLUG !== "fariszhr-portfolio" ||
      env.STUDIO_NOTES_ENABLED !== "1" || process.platform !== "linux" || process.arch !== "x64" ||
      process.versions.modules !== "137") return false;
  return inspect(true) === "pinned";
}

// Never log environment strings, file names, file contents or filesystem errors.
export function preloadEvidence() {
  return inspect(false);
}

function inspect(pin: boolean) {
  const value = process.env.LD_PRELOAD;
  if (!value) return "prefix_only";
  if (value.length > 512 || /[\s:]/.test(value)) return "invalid_or_list";
  const match = /^\/(opt|var\/runtime|var\/lang|usr\/lib64|usr\/lib|usr\/local\/lib|lib64|lib)\/(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*\/){0,8}[a-zA-Z0-9_][a-zA-Z0-9_.-]*\.so(?:\.\d+)*$/.exec(value);
  if (!match) return "outside_scope";
  const root = match[1];
  try {
    const pathHash = createHash("sha256").update(value).digest("hex");
    if (pin && (root !== "opt" || pathHash !== pathPin)) return "wrong_path";
    let directory = "";
    for (const part of value.split("/").slice(1, -1)) {
      directory += "/" + part;
      const entry = fs.lstatSync(directory);
      if (!entry.isDirectory() || entry.uid !== 0 || (entry.mode & 0o022)) return "unsafe_parent";
    }
    const file = fs.lstatSync(value);
    if (!file.isFile() || fs.realpathSync.native(value) !== value) return "noncanonical";
    if (file.uid !== 0 || (file.mode & 0o6022)) return "unsafe_file";
    if (file.size < 64 || file.size > 16 * 1024 * 1024) return "size_limit";
    if (pin && (file.mode & 0o7777) !== 0o755) return "wrong_mode";
    // Recheck path, parent permissions and file identity even on a warm invocation.
    if (pin && verified && sameFile(file, verified)) return "pinned";
    const fd = fs.openSync(value, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const info = fs.fstatSync(fd);
      if (!sameFile(info, file)) return "changed";
      const bytes = Buffer.alloc(info.size);
      if (fs.readSync(fd, bytes, 0, info.size, 0) !== info.size ||
          bytes.readUInt32BE() !== 0x7f454c46 || bytes[4] !== 2 || bytes[5] !== 1 ||
          bytes.readUInt16LE(16) !== 3 || bytes.readUInt16LE(18) !== 62) return "not_elf_x64_shared";
      if (!sameFile(info, fs.fstatSync(fd))) return "changed";
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (pin) {
        if (digest !== filePin) return "wrong_digest";
        verified = info;
        return "pinned";
      }
      return `canonical root=/${root} uid=0 mode=${(info.mode & 0o7777).toString(8)} path_sha256=${pathHash} file_sha256=${digest}`;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return "unavailable";
  }
}
