// Offline only. Supply a journal, visually verified source records, a private
// directory of unmodified numbered JPEGs, a new output path and the byte total.
// Add --compare to encode extra WebP and AVIF samples for quality checks.
import { createHash } from "node:crypto";
import { readFile, realpath, mkdir, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const [journal, matches, originals, result, expected, option] = process.argv.slice(2);
if (!expected || !Number.isSafeInteger(Number(expected)) || (option && option !== "--compare")) {
  throw Error("Pass journal.json, matched records, originals, output directory and expected total bytes [--compare].");
}
const root = await realpath(dirname(fileURLToPath(new URL("../package.json", import.meta.url))));
async function external(path) {
  const dir = await realpath(path);
  const rel = relative(root, dir);
  if (!isAbsolute(rel) && !rel.startsWith(".." + sep)) throw Error("Use private paths outside the checkout.");
  return dir;
}
const source = await external(originals);
const parent = await external(dirname(result));
const load = async file => JSON.parse(await readFile(file, "utf8"));
const { photos } = await load(await external(journal));
const records = await load(await external(matches));
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const sources = [];
sharp.cache(false);

if (photos.length !== 18 || records.length !== photos.length ||
    !photos.every((p, index) => p.number === String(index + 1).padStart(3, "0"))) {
  throw Error("Expected a complete journal and one match per photo");
}

for (const { number, source: master } of photos) {
  const record = records.find(entry => entry.number === number);
  if (!record?.matched || record.nodeId !== master.node || record.hash !== master.imageRef) {
    throw Error("Missing source match for " + number);
  }
  const file = await external(join(source, number + ".jpg"));
  const bytes = await readFile(file);
  const sha256 = digest(bytes);
  if (record.sha256 && record.sha256 !== sha256) throw Error("Original checksum mismatch for " + number);
  const image = sharp(bytes, { failOn: "warning" });
  const { format, width, height, orientation, space, icc } = await image.metadata();
  // The photographer's JPEG can be larger than the copy embedded in Figma.
  // Only accept those dimensions with a verified file checksum and matching framing.
  const expectedSize = record.sha256 && record.dimensions ? record.dimensions : master.embeddedSize;
  if (format !== "jpeg" || width !== expectedSize.width || height !== expectedSize.height ||
      Math.abs(width / height - master.embeddedSize.width / master.embeddedSize.height) > .002 ||
      (orientation && orientation !== 1) || space !== "srgb") {
    throw Error("Review format, dimensions, color space or orientation for " + number);
  }
  await image.stats(); // Decode through the end of the file before writing any derivatives.
  sources.push({ number, width, height, bytes: bytes.length, sha256, icc: icc && digest(icc), master });
}
if (sources.length !== 18 || new Set(sources.map(s => s.sha256)).size !== 18 ||
    sources.reduce((sum, s) => sum + s.bytes, 0) !== Number(expected)) throw Error("Incomplete original set");

const output = join(parent, basename(result));
await mkdir(output, { mode: 0o700 }); // refuse to overwrite a previous run
const manifest = {};
for (const { master, ...src } of sources) {
  const file = await readFile(join(source, src.number + ".jpg"));
  if (digest(file) !== src.sha256) throw Error("Original changed during processing");
  const input = sharp(file, { failOn: "warning" }).keepIccProfile();
  if (master.fit === "CROP") {
    // Map the normalized Figma crop to pixels. Preserve edge sampling if the
    // crop touches the edge of the image, without distorting the aspect ratio.
    const [[sx, skewX, x], [skewY, sy, y]] = master.matrix;
    if (Math.abs(skewX) + Math.abs(skewY) > .00001 || sx <= 0 || sy <= 0) throw Error("Unsupported crop");
    const left = Math.round(x * src.width), top = Math.round(y * src.height);
    const width = Math.min(src.width - left, Math.round(sx * src.width));
    const height = Math.min(src.height - top, Math.round(sy * src.height));
    input.extract({ left, top, width, height });
  }
  const variants = [];
  // Small prints serve the picker and the viewer while a larger image decodes.
  for (const width of [240, 360, 480, 768, 1080, 1200, 1440, 2160, 3240]) {
    const resized = () => input.clone().resize(width, width * 2 / 3, {
      fit: "cover", kernel: "lanczos3", withoutEnlargement: true, fastShrinkOnLoad: false,
    });
    // Preserve chroma detail and keep the delivery path free of content negotiation.
    const encoders = {
      jpg: () => resized().jpeg({ quality: 95, chromaSubsampling: "4:4:4", progressive: true }),
      webp: () => resized().webp({ quality: 95, effort: 5 }),
      avif: () => resized().avif({ quality: 82, chromaSubsampling: "4:4:4", effort: 5 }),
    };
    for (const [format, encode] of Object.entries(encoders)) {
      if (format !== "jpg" && (option !== "--compare" || width !== 2160)) continue;
      const { data, info } = await encode().toBuffer({ resolveWithObject: true });
      if (info.width !== width || info.height !== width * 2 / 3) throw Error("Unexpected dimensions");
      const meta = await sharp(data).metadata();
      if (meta.exif || meta.xmp || meta.iptc || meta.comments?.length) {
        throw Error("Unexpected metadata in derivative of " + src.number);
      }
      if (src.icc && (!meta.icc || digest(meta.icc) !== src.icc)) {
        throw Error("Color profile changed in " + src.number + " " + format);
      }
      const sha256 = digest(data);
      const name = [src.number, width, sha256.slice(0, 16)].join("-") + "." + format;
      await writeFile(join(output, name), data, { flag: "wx", mode: 0o600 });
      variants.push({ name, format, width, height: info.height, bytes: info.size, sha256 });
    }
  }
  manifest[src.number] = { ...src, variants };
}
await writeFile(join(output, "manifest.json"), JSON.stringify(manifest, null, 2), { mode: 0o600 });
