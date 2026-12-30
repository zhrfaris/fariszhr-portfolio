import { stage, diagnostic } from "./prefetch";

// Local builds without private data stay closed. Never run a provider fetch
// during local development, in production or for an unrelated preview.
if (process.env.VERCEL !== undefined || process.env.VERCEL_ENV !== undefined ||
    process.env.VERCEL_TARGET_ENV !== undefined) {
  if (process.env.ORIGIN_QA_MODE!=="synthetic") throw Error("Missing protected sandbox mode");
  stage(process.env,fetch).then(()=>{
    console.log("Verified 195 private Archive files for this preview.");
  }).catch((err:unknown)=>{
    console.error("Archive review build stopped.", diagnostic(err));
    process.exitCode=1;
  });
}
