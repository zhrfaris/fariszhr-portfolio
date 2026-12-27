// Only publication-cleared fields belong here. Full articles live in the private provider.
export type Publication = "draft" | "published";
export type StudyEntry = {
  slug: string;
  directory: string;
  status: Publication;
  access: { kind: "restricted"; passwordEnv: string } | { kind: "public" };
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
    access: { kind: "restricted", passwordEnv: "MPMD_PASSWORD_HASH" },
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
    access: { kind: "restricted", passwordEnv: "SAVED_ADDRESS_PASSWORD_HASH" },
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
    access: { kind: "restricted", passwordEnv: "ATLAS_PASSWORD_HASH" },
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
