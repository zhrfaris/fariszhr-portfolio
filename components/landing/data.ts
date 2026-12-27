import { collections } from "@/content/collections";
import { profile, landing } from "@/content/profile";
import { publishedStudies, type StudyEntry } from "@/content/portfolio";

export type LandingPost = StudyEntry;
export const getUser = () => ({ ...profile, ...landing });
export const getLandingPosts = () => publishedStudies;
export const getPublicGalleryPhotos = () =>
  collections.filter((item) => item.status === "published").flatMap((item) => item.photos);
