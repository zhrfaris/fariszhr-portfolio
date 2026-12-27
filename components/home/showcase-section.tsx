import { studyPath, type StudyEntry } from "@/content/portfolio";
import ShowcaseCard from "./showcase-card";
import ShowcaseSectionWrapper from "./showcase-section-wrapper";

export default function ShowcaseSection({ posts }: { posts: StudyEntry[] }) {
  return (
    <ShowcaseSectionWrapper>
      <>
        {posts.map((post) => (
          <ShowcaseCard
            key={post.slug}
            title={post.title}
            description={post.teaser}
            link={studyPath(post)}
            image_url={post.cover.src}
            prefetch={false}
          />
        ))}
      </>
    </ShowcaseSectionWrapper>
  );
}
