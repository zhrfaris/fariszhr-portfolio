import { getLandingPosts, getUser } from "@/components/landing/data";
import CaseGrid from "@/components/landing/case-grid";
import LandingIntro, { LandingContent } from "@/components/landing/landing-intro";

export default async function Home() {
  const [user, posts] = await Promise.all([getUser(), getLandingPosts()]);

  return (
    <>
      <LandingIntro text={user?.intro_product} />
      <LandingContent>
        <CaseGrid posts={posts} />
      </LandingContent>
    </>
  );
}
