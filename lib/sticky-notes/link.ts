import "server-only";
import { join } from "node:path";

// Keep the checked, traced native package out of both webpack and public/.
export function nativeRequire() {
  return process.getBuiltinModule("node:module").createRequire(
    join(process.cwd(), "vendor/studio-pq/link-check.cjs"));
}

export function checkLink() {
  return nativeRequire()("./link-check.cjs")() as {
    node: 24; abi: 137; libpq: 180007; openssl: "3.5.10"; linked: true
  };
}
