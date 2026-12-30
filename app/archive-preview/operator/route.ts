import { panel } from "@/scripts/archive-preview/one/panel";
import { operate } from "@/scripts/archive-preview/one/operator";

export const runtime="nodejs";
export const maxDuration=30;
export const dynamic="force-dynamic";
export const GET=panel;
export const HEAD=panel;
export const POST=operate;
