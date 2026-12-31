import StudioLayout from "@/app/(studio)/layout";
import { StudioStatus } from "./status";

export default function MissingStudioPage() {
  return <StudioLayout><StudioStatus status={404} /></StudioLayout>;
}
