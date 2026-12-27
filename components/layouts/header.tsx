import HeaderClient from "./header-client";
import { profile } from "@/content/profile";

export default function Header() {
  return <HeaderClient user={profile} />;
}
