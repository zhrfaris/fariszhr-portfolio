import { IndexResult } from "@/components/index/result";
import { routes } from "@/content/routes";
import { pageMetadata } from "@/content/seo";

export const metadata = pageMetadata(routes.lab, "Work in progress | Muhammad Faris Azhar", false);

export default function Laboratory() {
  return <IndexResult />;
}
