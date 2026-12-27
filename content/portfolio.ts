// Only publication-cleared fields belong here.
export type Publication = "draft" | "published";
export type StudyEntry = {
  slug: string;
  directory: string;
  status: Publication;
  access: { kind: "restricted"; passwordEnv: string } | { kind: "public"; mediaDigest: string };
  title: string;
  brand: string;
  teaser?: string;
  cover: { src: string; alt: string };
  studio?: { card: string; art: string; label?: string };
};

export const portfolio: readonly StudyEntry[] = [
  {
    slug: "one-booking-flow-every-delivery",
    directory: "mpmd",
    status: "published",
    access: { kind: "public", mediaDigest: "26f8e74a5102ee28487833a1601ab248c1566a4eabf79a12303b0668ca998be9" },
    title: "One Booking Flow, Every Delivery",
    brand: "Gojek",
    teaser: "Building a unified booking foundation across Gojek’s delivery services.",
    cover: {
      src: "/studio-assets/booking.webp",
      alt: "Faris’s MPMD cover with delivery and route-map screens",
    },
    studio: { card: "card-main", art: "mpmd-custom" },
  },
  {
    slug: "one-address-every-service",
    directory: "saved-address",
    status: "published",
    access: { kind: "public", mediaDigest: "681c20a02e2ad7cf7493c56fc1093caf9a06e60a7e97b739f3a9e75dc61c46a5" },
    title: "One Address, Every Service",
    brand: "Gojek",
    cover: {
      src: "/studio-assets/address.webp",
      alt: "Faris’s Saved Address cover showing address details and location selection",
    },
    studio: { card: "saved", art: "saved-custom", label: "Saved Address Standardization" },
  },
  {
    slug: "real-time-supply-and-demand-balancing-for-on-demand-services",
    directory: "atlas",
    status: "published",
    access: { kind: "public", mediaDigest: "f78ebe085fdc689c2d88fa845ef2a1f10368e02c972d929bb14ca8f0860bf9ec" },
    title: "Spatial Operations Tool",
    brand: "Pinhome",
    cover: {
      src: "/studio-assets/atlas.webp",
      alt: "Atlas desktop monitor showing service-provider supply and demand across Jakarta",
    },
    studio: { card: "atlas", art: "atlas-custom" },
  },
];

export const publishedStudies = portfolio.filter((item) => item.status === "published");
export const findStudy = (slug: string) => publishedStudies.find((item) => item.slug === slug);
export const studyPath = (item: StudyEntry) => "/" + item.directory;
export const studyAt = (path: string) => publishedStudies.find((item) => studyPath(item) === path);

export const publicStudies = publishedStudies.filter((entry) => entry.access.kind === "public");
export const restrictedStudies = publishedStudies.filter((entry) => entry.access.kind === "restricted");
export const publicMediaPath = (directory: string) => "/case-media/" + directory;
