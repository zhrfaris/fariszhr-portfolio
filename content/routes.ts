import { publishedStudies, studyPath } from "./portfolio";

export const routes = {
  studio: "/",
  index: "/index",
  archive: "/archive",
  lab: "/lab",
  experience: "/experience",
} as const;

// The archive and lab still serve the existing gallery and availability notice.
export const redirects = [
  { source: "/studio", destination: routes.studio, permanent: true },
  { source: "/index-preview", destination: routes.index, permanent: true },
  { source: "/professional-experience", destination: routes.experience, permanent: true },
  ...publishedStudies.map((entry) => ({
    source: "/portfolios/" + entry.slug, destination: studyPath(entry), permanent: true,
  })),
  { source: "/photography", destination: routes.archive, permanent: true },
  { source: "/coming-soon", destination: routes.lab, permanent: false },
  { source: "/portfolios", destination: routes.studio, permanent: false },
  ...[...Object.values(routes), ...publishedStudies.map(studyPath)]
    .filter((path) => path !== "/")
    .map((destination) => ({ source: destination + "/", destination, permanent: true })),
];
