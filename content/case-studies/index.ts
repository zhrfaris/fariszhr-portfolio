import "server-only";
import { mpmd } from "./mpmd";

// Never import case data into a client bundle. Only send it after authorization.
const studies = new Map([mpmd].map((study) => [study.slug, study]));
export function getCaseStudy(slug: string) {
  return studies.get(slug);
}
