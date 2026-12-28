import { z } from "zod";
import type { CaseStudy } from "@/components/case-study/types";
import type { StudyEntry } from "@/content/portfolio";

export const mediaTypes = {
  webp: "image/webp", png: "image/png", svg: "image/svg+xml",
  js: "text/javascript", css: "text/css", woff: "font/woff", mp4: "video/mp4",
} as const;

export function mediaType(file: string) {
  const match = /^([\w-]+)\.(webp|png|svg|js|css|woff|mp4)$/.exec(file);
  return match && mediaTypes[match[2] as keyof typeof mediaTypes];
}

// Only the editorial formatting already used by the approved articles.
// Reject unsupported markup instead of transforming the authored HTML.
const markup = /<\/?(?:p|ul|li|strong|em|br|h3|table|tbody|tr|td|th)>|<h3 id="[a-z0-9-]+">|<th scope="(?:col|row)">/g;
const text = z.string();
const copy = z.object({
  slot: text,
  html: text.refine((s) => !s.replace(markup, "").includes("<")),
});
const dimension = z.number().int().positive();
const file = text.refine((s) => !!mediaType(s));
const artwork = z.object({ file, alt: text, width: dimension, height: dimension });
const demo = z.object({ kind: z.literal("demo"), id: text, label: text, image: artwork });
type Block = CaseStudy["chapters"][number]["blocks"][number];
const block: z.ZodType<Block> = z.lazy(() => z.union([
  demo,
  z.object({
    kind: z.literal("video"), file, poster: file, alt: text,
    caption: text, storyboard: artwork, width: dimension, height: dimension,
  }),
  copy.extend({
    kind: z.enum(["story", "findings"]),
    features: z.array(copy.extend({ demo })).optional(),
  }),
  z.object({ kind: z.literal("figure"), image: artwork, variant: text }),
  z.object({ kind: z.literal("split"), blocks: z.array(block) }),
  z.object({
    kind: z.literal("principle"), number: dimension.optional(), title: text, copy,
    image: artwork.optional(), variant: text, decision: copy.optional(),
  }),
  z.object({ kind: z.literal("closing"), intro: text, key: text, support: text }),
]));
export const articleSchema: z.ZodType<CaseStudy> = z.object({
  slug: text, directory: text, banner: artwork,
  player: z.object({ style: file, module: file }).optional(),
  logo: z.object({ file, alt: text }),
  category: text, title: text.array(), subtitle: text,
  metadata: z.array(z.object({ label: text, value: text })),
  chapters: z.array(z.object({
    id: text, heading: text, label: text, variant: text, blocks: z.array(block),
  })).nonempty(),
});

export const digest = z.string().regex(/^[a-f0-9]{64}$/);
const manifest = z.object({ study: articleSchema, files: z.record(file, digest) });
export type StudyPackage = z.infer<typeof manifest>;

export function parsePackage(source: string, entry: StudyEntry): StudyPackage {
  const data = manifest.parse(JSON.parse(source));
  if (data.study.slug !== entry.slug || data.study.directory !== entry.directory)
    throw Error("Package identity mismatch");
  const ids = data.study.chapters.map((chapter) => chapter.id);
  if (new Set(ids).size !== ids.length) throw Error("Duplicate chapter ID");
  function checkRefs(node: unknown) {
    if (!node || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node)) {
      if (["file", "style", "module", "poster"].includes(key) && !Object.hasOwn(data.files, value))
        throw Error("Unregistered media");
      checkRefs(value);
    }
  }
  checkRefs(data.study);
  return data;
}
