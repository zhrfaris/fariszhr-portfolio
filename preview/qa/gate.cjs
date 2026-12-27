const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const load = createRequire(process.cwd() + "/package.json");
const Module = require("node:module");
const original = Module._load;
process.env.AUTH_SECRET = "synthetic-test-only";
process.env.ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef";
process.env.NODE_ENV = "production";
let cookie;
let issued;
let post;
const component = () => null;
const stubs = {
  "next/headers": {
    cookies: async () => ({
      get: (name) =>
        name === "post_unlock_sample" ? { value: cookie } : undefined,
      set: (name, value, options) => {
        issued = { name, options };
        cookie = value;
      },
    }),
  },
  "next/navigation": {
    notFound() {
      throw Error("404");
    },
    redirect(path) {
      throw Error(path);
    },
  },
  "@/actions/post/get": {
    getPortfolioBySlug: async () => post,
    getPostBySlug: async () => post,
  },
  "@/actions/user/get": {
    getUser: async () => ({ email: "fixture@example.org" }),
  },
  "@/lib/db": {
    MAIN_USERNAME: "fixture",
    db: { post: { findUnique: async () => post } },
  },
  "server-only": {},
  "@/components/case-study/template": component,
  "@/components/layouts/header": component,
  "@/components/utils/providers/lenis-provider": component,
  "@/components/portfolio-detail/portfolio-detail": component,
  "@/components/portfolio-detail/passcode-form": component,
};
Module._load = function (id, ...rest) {
  if (id.includes("prisma")) throw Error("Database dependency");
  if (Object.hasOwn(stubs, id)) return stubs[id];
  return original.call(this, id, ...rest);
};
const { createUnlockToken } = load("./lib/post-lock.ts");
const Page = load("./app/(case-studies)/portfolios/[slug]/page.tsx").default;
const { encrypt } = load("./app/(private)/api/utils.ts");
const { unlockPost } = load("./actions/post/unlock/index.ts");
const { GET } = load("./app/(private)/api/post/[slug]/post_section/route.ts");

async function run() {
  const sections = () =>
    GET(null, { params: Promise.resolve({ slug: "sample" }) });
  const unlock = (passcode) => {
    const data = new FormData();
    data.set("passcode", passcode);
    return unlockPost("sample", data);
  };
  const render = async () =>
    (await Page({ params: Promise.resolve({ slug: "sample" }) })).props.children
      .props;
  await assert.rejects(render, /404/);
  post = {
    id: "fixture",
    isRestricted: true,
    passwordHashed: encrypt("sample-passcode"),
    status: "INACTIVE",
    post_sections: [
      {
        title: "Title",
        contents: [{ content: '<p>Intro</p><img src="private"><p>Hidden</p>' }],
      },
    ],
  };
  await assert.rejects(render, /404/);
  assert.equal((await sections()).status, 404);
  assert.equal((await unlock("sample-passcode")).success, false);
  post.status = "ACTIVE";
  for (const input of ["", "wrong-passcode"]) {
    assert.equal((await unlock(input)).success, false);
    assert.equal(issued, undefined);
  }
  for (cookie of [
    undefined,
    createUnlockToken({ ...post, id: "other" }),
    createUnlockToken({ ...post, passwordHashed: "old" }),
  ]) {
    const props = await render();
    assert(props.lockedSlot);
    const response = await sections();
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "Locked" });
    assert.equal(
      props.post.post_sections[0].contents[0].content,
      "<p>Intro</p>",
    );
    assert(!("passwordHashed" in props.post));
  }
  assert.equal((await unlock("sample-passcode")).success, true);
  assert.equal(issued.name, "post_unlock_sample");
  assert.equal(issued.options.httpOnly, true);
  assert.equal(issued.options.secure, true);
  assert.equal(issued.options.sameSite, "lax");
  assert.equal(issued.options.maxAge, 7 * 24 * 60 * 60);
  assert.deepEqual(await (await sections()).json(), post.post_sections);
  assert.deepEqual((await render()).post.post_sections, post.post_sections);
  cookie = undefined;
  assert.equal((await sections()).status, 403);
  post.isRestricted = false;
  assert.deepEqual((await render()).post.post_sections, post.post_sections);
  console.log(
    "PASS missing, inactive, preview, rejected passwords, wrong post, rotated password, unlock, cookie flags, API, relock, public",
  );
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
