import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
// Node-only. The Next entry imports server-only, the standalone worker runs outside React.
import { join } from "node:path";

// Keep the checked, traced native package out of both webpack and public/.
export function nativeRequire() {
  return process.getBuiltinModule("node:module").createRequire(
    join(process.cwd(), "vendor/studio-pq/link-check.cjs"));
}

export function checkLink() {
  // Validate the JavaScript loader before executing it. It verifies the native ABI and addon.
  for (const [file, expected] of Object.entries({
    "client.cjs": "958373c004c9ed5730a111b7b85b49263c845045d692760d5d230a51aacfa822",
    "lib/build-result.js": "b57fd7a7bf828864920dc278ae4d34199ac9dbc6a2115cced5464da4331c0c27",
    "lib/copy-stream.js": "f188ba16b0a5e9c7a690122771b6af10d2a0eedc1dd152dcdf9ebbf498a6726d",
    "link-check.cjs": "a3ebb71bdd22107c4662af2cf6a438c2eeb5e3699fc4e6b3890be9230688d5f4",
    "pq.cjs": "1cf15dae9c67c571b36aedc1426a051a833c40ca8622ba02c78592509ba44f35",
  })) {
    const bytes = readFileSync(join(process.cwd(), "vendor/studio-pq", file));
    if (createHash("sha256").update(bytes).digest("hex") !== expected)
      throw Error("Native source integrity mismatch");
  }
  return nativeRequire()("./link-check.cjs")() as {
    node: 24; abi: 137; libpq: 180007; openssl: "3.5.10"; linked: true
  };
}
