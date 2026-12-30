import "server-only";
import { createHash } from "node:crypto";
import fs from "node:fs";

// Evidence only. A matching path, owner or digest never grants transport access.
// Never log environment strings, file names, file contents or filesystem errors.
export function preloadEvidence() {
  const value = process.env.LD_PRELOAD;
  if (!value) return "prefix_only";
  if (value.length > 512 || /[\s:]/.test(value)) return "invalid_or_list";
  const match = /^\/(opt|var\/runtime|var\/lang|usr\/lib64|usr\/lib|usr\/local\/lib|lib64|lib)\/(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*\/){0,8}[a-zA-Z0-9_][a-zA-Z0-9_.-]*\.so(?:\.\d+)*$/.exec(value);
  if (!match) return "outside_scope";
  const root = match[1];
  try {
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
    const fd = fs.openSync(value, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const info = fs.fstatSync(fd);
      if (info.dev !== file.dev || info.ino !== file.ino || info.mode !== file.mode ||
          info.uid !== file.uid || info.size !== file.size) return "changed";
      const bytes = Buffer.alloc(info.size);
      if (fs.readSync(fd, bytes, 0, info.size, 0) !== info.size ||
          bytes.readUInt32BE() !== 0x7f454c46 || bytes[4] !== 2 || bytes[5] !== 1 ||
          bytes.readUInt16LE(16) !== 3 || bytes.readUInt16LE(18) !== 62) return "not_elf_x64_shared";
      const pathHash = createHash("sha256").update(value).digest("hex");
      const digest = createHash("sha256").update(bytes).digest("hex");
      return `canonical root=/${root} uid=0 mode=${(info.mode & 0o7777).toString(8)} path_sha256=${pathHash} file_sha256=${digest}`;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return "unavailable";
  }
}
