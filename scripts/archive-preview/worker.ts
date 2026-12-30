import { localService } from "./db/local";

async function main() {
  const service = localService();
  let stop = false;
  process.once("SIGTERM", () => { stop = true; });
  process.once("SIGINT", () => { stop = true; });
  try {
    do {
      try {
        await service.cleanup();
        for (let i = 0; i < 20 && !stop; i++) {
          if (await service.dispatch() === "idle") break;
        }
      } catch {
        console.error("Archive mock worker could not complete this cycle.");
        if (!process.argv.includes("--watch")) process.exitCode = 1;
      }
      if (!process.argv.includes("--watch")) break;
      await new Promise(resolve => setTimeout(resolve, 10000));
    } while (!stop);
  } finally {
    await service.db.end();
  }
}
void main();
