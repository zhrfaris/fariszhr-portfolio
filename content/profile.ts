import type { LanyardSettings } from "@/lib/lanyard-settings";

const resumeId = "1JIaVMd-xwIkeaMp9sI7065bCV-CLh3-b";
export const profile = {
  name: "Muhammad Faris Azhar",
  role: "Product Designer",
  introduction: "I’m Faris, Product Designer at ",
  statement: "Humanizing technology through design.",
  body: "Design is a tool for Business to address Technological disruption, therefore Design become the catalyst between Business & Technology",
  email: "fariszhr.studio@gmail.com",
  linkedin_url: "https://www.linkedin.com/in/fariszhr/",
  cv_url: `https://drive.google.com/file/d/${resumeId}/view`,
  download: `https://drive.google.com/uc?export=download&id=${resumeId}`,
};

export type Contact = Pick<typeof profile, "email" | "linkedin_url" | "cv_url">;

type Face = { img_url: string };
export interface LandingProfile {
  intro_product?: string;
  intro_photo?: string;
  photo?: Face;
  card_front?: Face;
  card_back?: Face;
  band_image?: Face;
  lanyard?: LanyardSettings;
}

export const landing: LandingProfile = {};
