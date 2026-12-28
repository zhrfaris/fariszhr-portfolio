import type { Publication } from "./portfolio";

export type Photograph = {
  id: string;
  alt: string;
  image: { img_url: string; img_width: number; img_height: number };
};
export interface Collection {
  slug: string;
  title: string;
  status: Publication;
  photos: Photograph[];
}
export interface Experiment {
  slug: string;
  title: string;
  status: Publication;
  href: `/${string}`;
}

// Only add cleared public images here. The existing gallery uses array order.
export const collections: readonly Collection[] = [];
export const experiments: readonly Experiment[] = [];
