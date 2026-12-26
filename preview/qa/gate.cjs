const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const load = createRequire(process.cwd() + "/package.json");
const Module = require("node:module");
const original = Module._load;
process.env.AUTH_SECRET = "synthetic-test-only";
let cookie;
let post;
const component = () => null;
const stubs = {
  "next/headers": { cookies: async () => ({ get: () => ({ value: cookie }) }) },
  "next/navigation": {
    notFound() {
      throw Error("404");
    },
    redirect(path) {
      throw Error(path);
    },
  },
  "@/actions/post/get": { getPortfolioBySlug: async () => post },
  "@/actions/user/get": {
    getUser: async () => ({ email: "fixture@example.org" }),
  },
  "@/lib/db": { MAIN_USERNAME: "fixture" },
  "@/components/portfolio-detail/portfolio-detail": component,
  "@/components/portfolio-detail/passcode-form": component,
};
Module._load = function (id, ...rest) {
  if (id.includes("prisma")) throw Error("Database dependency");
  if (Object.hasOwn(stubs, id)) return stubs[id];
  return original.call(this, id, ...rest);
};
const { createUnlockToken } = load("./lib/post-lock.ts");
const Page = load("./app/(public)/portfolios/[slug]/page.tsx").default;
async function run() {
  const render = async () =>
    (await Page({ params: Promise.resolve({ slug: "sample" }) })).props;
  await assert.rejects(render, /404/);
  post = {
    id: "fixture",
    isRestricted: true,
    passwordHashed: "fake",
    status: "INACTIVE",
    post_sections: [
      {
        title: "Title",
        contents: [{ content: '<p>Intro</p><img src="private"><p>Hidden</p>' }],
      },
    ],
  };
  await assert.rejects(render, /404/);
  post.status = "ACTIVE";
  for (cookie of [
    undefined,
    createUnlockToken({ ...post, id: "other" }),
    createUnlockToken({ ...post, passwordHashed: "old" }),
  ]) {
    const props = await render();
    assert(props.lockedSlot);
    assert.equal(
      props.post.post_sections[0].contents[0].content,
      "<p>Intro</p>",
    );
    assert(!("passwordHashed" in props.post));
  }
  cookie = createUnlockToken(post);
  assert.deepEqual((await render()).post.post_sections, post.post_sections);
  cookie = undefined;
  post.isRestricted = false;
  assert.deepEqual((await render()).post.post_sections, post.post_sections);
  console.log(
    "PASS missing, inactive, locked, wrong post, old password, unlocked, public",
  );
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
