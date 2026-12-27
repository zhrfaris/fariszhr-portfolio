// Only copied over lib/db.ts inside a disposable, offline QA build.
import type { PrismaClient } from "@prisma/client";
import { hashPassword } from "@/app/(private)/api/utils";
export const MAIN_USERNAME = "fixture";
const user = {
  id: "user01",
  name: "Test User",
  email: "test@example.invalid",
  username: "fixture",
  password: hashPassword("local-test-pass"),
  intro_product: "Product fixture",
  intro_photo: "Photo fixture",
};
const image = { img_url: "/avatar.png", img_height: 100, img_width: 100 };
// All server bundles must see the same stored value. Encrypting on import
// would generate a different IV in each worker and invalidate unlock cookies.
// This is the synthetic "local-case-pass" under the disposable test key.
const fixtureLock = "22376a6ee69a904e7384f621:7e3776c89f1e8c5323441c516aa2c289:d2e43c6a7c9c399f252a50151d82bc";
const posts = [
  "public",
  "restricted",
  "draft",
  "one-booking-flow-every-delivery",
].map((slug, i) => ({
  authorId: "user01",
  id: "id" + i,
  title: "Test " + slug,
  slug,
  status:
    i === 2 || (i === 3 && process.env.CASE_STATE === "draft")
      ? "INACTIVE"
      : "ACTIVE",
  excerpt: "Fixture synopsis",
  categories: [],
  workplace: null,
  header_image: image,
  thumbnail_image: image,
  isRestricted: i === 1 || (i === 3 && process.env.CASE_STATE !== "public"),
  passwordHashed: i === 1 || i === 3 ? fixtureLock : null,
  post_sections:
    i === 3
      ? []
      : [
          {
            id: "s",
            title: "Sample",
            contents: [
              {
                id: "a",
                content:
                  "<p>First</p><p>Second</p><p>Third</p><p>Fourth</p><p>Fifth</p><p>PRIVATE-" +
                  slug +
                  "-DETAIL</p>",
              },
            ],
          },
        ],
}));
export const db = {
  user: {
    findUnique: async ({
      where,
    }: {
      where: { username?: string; id?: string };
    }) =>
      where.username === MAIN_USERNAME || where.id === user.id ? user : null,
  },
  post: {
    findMany: async ({
      where,
      select,
    }: {
      where: { status?: string };
      select?: Record<string, unknown>;
    }) =>
      posts
        .filter((p) => !where.status || p.status === where.status)
        .map((p) =>
          select
            ? Object.fromEntries(
                Object.entries(p)
                  .filter(([k]) => select[k])
                  .map(([k, v]) => [
                    k,
                    k === "post_sections"
                      ? p.post_sections.map(({ id }) => ({ id }))
                      : v,
                  ]),
              )
            : p,
        ),
    findUnique: async ({ where }: { where: { slug: string } }) =>
      posts.find((p) => p.slug === where.slug) ?? null,
  },
  galleryPhoto: { findMany: async () => [] },
} as unknown as PrismaClient;
