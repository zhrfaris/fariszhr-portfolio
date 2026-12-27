import { caseMetadata, CasePage } from "@/components/case-study/entry";

export const dynamic = "force-dynamic";
const path = "/saved-address";
export const metadata = caseMetadata(path);

export default function Page() {
  return <CasePage path={path} />;
}
