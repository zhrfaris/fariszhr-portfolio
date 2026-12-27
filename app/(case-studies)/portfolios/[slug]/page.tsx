import React from "react";
import { connection } from "next/server";
import Header from "@/components/layouts/header";
import LenisProvider from "@/components/utils/providers/lenis-provider";
import CaseStudyTemplate from "@/components/case-study/template";
import { getCaseStudy } from "@/content/case-studies";
import PortfolioDetail from "@/components/portfolio-detail/portfolio-detail";
import {
  getPortfolioBySlug,
  getPostForMetadata,
  getPostSlugsShowCase,
} from "@/actions/post/get";
import { notFound, redirect } from "next/navigation";
import { Metadata, ResolvingMetadata } from "next";
import { MAIN_USERNAME } from "@/lib/db";
import { hasUnlockedPost } from "@/lib/post-lock";
import { buildLockedPreview } from "@/lib/locked-preview";
import { getUser } from "@/actions/user/get";
import PasscodeForm from "@/components/portfolio-detail/passcode-form";

interface PortfolioDetailPageProps {
  params: Promise<{ slug: string }>;
}

export const revalidate = 600;

export const dynamicParams = true;

export async function generateStaticParams() {
  const posts = await getPostSlugsShowCase(MAIN_USERNAME);

  return posts.map((post) => ({
    slug: String(post.slug),
  }));
}

export async function generateMetadata(
  { params }: PortfolioDetailPageProps,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const { slug } = await params;

  const post = await getPostForMetadata(slug);
  const previousImages = (await parent).openGraph?.images || [];
  const notFoundMetadata = {
    title: "Not Found",
    description: "The page you are looking for is doesn't exist.",
  };

  try {
    if (!post || post.status !== "ACTIVE")
      return { ...notFoundMetadata, robots: { index: false, follow: false } };
    const canonical = "/portfolios/" + encodeURIComponent(slug);
    return {
      title: post.title,
      description: post.excerpt,
      alternates: { canonical },
      ...(post.isRestricted && { robots: { index: false, follow: false } }),
      openGraph: {
        url: canonical,
        title: post.title,
        description: post.excerpt,
        images: [...previousImages],
      },
    };
  } catch (error) {
    console.error(error);
    return notFoundMetadata;
  }
}

const PortfolioDetailPage = async ({ params }: PortfolioDetailPageProps) => {
  const { slug } = await params;
  const study = getCaseStudy(slug);
  // A published case can be locked or unpublished at any time.
  if (study) await connection();

  const post = await getPortfolioBySlug(slug);

  if (!post || post.status === "INACTIVE") {
    notFound();
  }

  if (!study && post.post_sections.length === 0) {
    redirect("/coming-soon");
  }

  // Never hand the stored password (or the old preview setting) to the page.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHashed, previewSectionAmount, ...publicPost } = post;

  // Restricted post: without a valid signed unlock cookie, the server sends
  // the header plus only the first few text blocks of Content (trimmed here,
  // on the server). The rest never leaves the server until unlocked.
  if (post.isRestricted && !(await hasUnlockedPost(slug, post))) {
    const user = await getUser();
    const lockedPost = {
      ...publicPost,
      post_sections: buildLockedPreview(
        study
          ? post.post_sections.filter(
              (section) => !section.title.trim().startsWith("Case: "),
            )
          : post.post_sections,
      ),
    } as unknown as NonNullable<typeof post>;

    return (
      <LegacyLayout>
        <PortfolioDetail
          post={lockedPost}
          lockedSlot={
            <PasscodeForm
              slug={slug}
              email={user?.email}
              startAtTop={!!study}
            />
          }
        />
      </LegacyLayout>
    );
  }

  if (study)
    return <CaseStudyTemplate study={study} sections={post.post_sections} />;

  return (
    <LegacyLayout>
      <PortfolioDetail post={publicPost as NonNullable<typeof post>} />
    </LegacyLayout>
  );
};

// Only legacy articles and locked teasers use the portfolio header and Lenis.
// The editorial layout uses native scrolling for anchors and sticky layers.
function LegacyLayout({ children }: { children: React.ReactNode }) {
  return (
    <LenisProvider>
      <main>
        <Header />
        {children}
      </main>
    </LenisProvider>
  );
}

export default PortfolioDetailPage;
