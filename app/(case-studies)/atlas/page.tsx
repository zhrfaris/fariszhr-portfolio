import { caseMetadata, CasePage } from "@/components/case-study/entry";

const path = "/atlas";
export const metadata = caseMetadata(path);

export default function Page() {
  return <CasePage path={path} />;
}
