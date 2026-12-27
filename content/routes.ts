// Retain existing destinations until a replacement is published.
export const routes = {
  studio: "/studio",
  index: "/index-preview",
  archive: "/photography",
  lab: "/coming-soon",
  experience: "/professional-experience",
} as const;

export const redirects: { source: string; destination: string; permanent: boolean }[] = [
  { source: "/portfolios", destination: "/", permanent: false },
];
