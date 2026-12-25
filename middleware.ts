export { auth as middleware } from "@/auth";

// Credentials auth imports Prisma and Node crypto through the server utilities.
export const config = { runtime: "nodejs" };
