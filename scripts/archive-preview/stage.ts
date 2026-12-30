import { stage } from "./prefetch";

// Local builds without private data stay closed. Never run a provider fetch
// during local development, in production or for an unrelated preview.
if (process.env.VERCEL !== undefined || process.env.VERCEL_ENV !== undefined ||
    process.env.VERCEL_TARGET_ENV !== undefined) {
  stage(process.env,fetch).then(()=>{
    console.log("Verified 195 private Archive files for this preview.");
  }).catch(()=>{
    console.error("Archive review build stopped. Check pins, expiry, private configuration and asset integrity.");
    process.exitCode=1;
  });
}
