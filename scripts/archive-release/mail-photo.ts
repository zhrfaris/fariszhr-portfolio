import { createHash } from "node:crypto";
import projection from "../../lib/archive/release/projection.json";
import { photography } from "../../lib/archive/photography";

// The isolated worker has no web credentials. Pin its reviewed public catalogue
// at build time, never accept an image URL or title from a submitted draft.
const approved = "b04c132a064fd6932febeb1fec3c67a3439c667bd25ffd498bcacdae49112f49";
const versions: Record<string, number> = projection.versions;
function url(area: string, name: string) {
  const version = versions[name];
  if (!Number.isSafeInteger(version) || version < 1) throw Error("Unpublished image");
  return `https://res.cloudinary.com/${projection.cloud}/image/upload/v${version}/archive/${area}/${name}`;
}
const photos = photography(projection.derivatives as Parameters<typeof photography>[0], name => url("photographs", name));

export function mailPhoto(number: string) {
  const photo = projection.photos.find(p => p.number === number);
  if (!photo || createHash("sha256").update(JSON.stringify(projection)).digest("hex") !== approved) {
    throw Error("Unapproved postcard photo");
  }
  const image = photos.sources(number).find(s => s.img_width === 1080)!;
  return { number, title: photo.title, chapter: projection.chapters.find(c => c.id === photo.chapter)!.en,
    image: image.img_url, stamp: url("support", "seal-" + photo.chapter + ".png") };
}
