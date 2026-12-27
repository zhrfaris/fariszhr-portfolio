export interface Artwork {
  file: string;
  width: number;
  height: number;
  alt: string;
}

export interface Copy {
  slot: string;
  html: string;
}

type Block =
  | ({ kind: "story" | "findings" } & Copy)
  | { kind: "figure"; image: Artwork; variant: string }
  | { kind: "split"; blocks: Block[] }
  | {
      kind: "principle";
      number: number;
      title: string;
      copy: Copy;
      image: Artwork;
      variant: string;
      decision: Copy;
    }
  | { kind: "closing"; intro: string; key: string; support: string };

export interface CaseStudy {
  slug: string;
  directory: string;
  banner: Artwork;
  logo: { file: string; alt: string };
  category: string;
  title: string[];
  subtitle: string;
  metadata: { label: string; value: string }[];
  chapters: {
    id: string;
    label: string;
    heading: string;
    variant: string;
    blocks: Block[];
  }[];
}
