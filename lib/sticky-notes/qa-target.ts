// Server/operator code only. Pin the direct endpoint independently of any
// integration-provided connection URL. The operator verifies the mapping first.
export function qaTarget(env: NodeJS.ProcessEnv) {
  const host = env.NOTES_QA_ENDPOINT;
  const branch = env.NOTES_QA_BRANCH;
  if (!host || !/^ep-[a-z0-9-]+\.([a-z0-9-]+\.)+neon\.tech$/.test(host) ||
      host.split(".")[0].endsWith("-pooler") || !branch || !/^br-[a-z0-9-]+$/.test(branch)) {
    throw Error("Missing QA endpoint pin");
  }
  return { branch, host, pool: host.replace(".", "-pooler.") };
}
