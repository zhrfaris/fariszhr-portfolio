import { createHash } from "node:crypto";

const widths = [240, 360, 480, 768, 1080, 1200, 1440, 2160, 3240] as const;
type Variant = { name: string; width: number; height: number; bytes: number; sha256: string; format: "jpg" };
type Output = Record<string, { variants: Variant[] }>;

export function photoNumber(id: string) {
  return id.length === 3 && /^0(?:0[1-9]|1[0-8])$/.test(id);
}

// This consumes the offline pipeline output on the server. Only validated
// derivative fields can reach the reader or the browser.
export function photography(output: Output, url: (name: string) => string) {
  const catalogue = new Map<string, Variant[]>();
  if (Object.keys(output).length !== 18) throw new Error("Unexpected number of photos");
  for (let n = 1; n <= 18; n++) {
    const number = String(n).padStart(3, "0");
    const variants = output[number]?.variants;
    if (!Array.isArray(variants) || variants.length !== widths.length) throw new Error("Incomplete photo set");
    catalogue.set(number, widths.map(width => {
      const item = variants.find(v => v.width === width);
      if (!item || item.format !== "jpg" || item.height !== width * 2 / 3 ||
          !/^[a-f0-9]{64}$/.test(item.sha256) || !Number.isSafeInteger(item.bytes) ||
          item.bytes < 4 || item.bytes > 10 * 1024 * 1024 ||
          item.name !== [number, width, item.sha256.slice(0, 16)].join("-") + ".jpg") {
        throw new Error("Invalid photo variant");
      }
      return { name: item.name, width, height: item.height, bytes: item.bytes, sha256: item.sha256, format: "jpg" };
    }));
  }
  return {
    sources(number: string) {
      const photos = catalogue.get(number);
      if (!photos) throw new Error("Unknown photo");
      return photos.map(v => ({ img_url: url(v.name), img_width: v.width, img_height: v.height }));
    },
    async download(number: string, read: (name: string) => Promise<Uint8Array>) {
      const variant = catalogue.get(number)?.find(v => v.width === 2160);
      if (!variant) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
      try {
        const bytes = await read(variant.name);
        if (bytes.length !== variant.bytes || bytes[0] !== 255 || bytes[1] !== 216 ||
            createHash("sha256").update(bytes).digest("hex") !== variant.sha256) {
          throw new Error("Photo integrity check failed");
        }
        return new Response(new Uint8Array(bytes), { headers: {
          "Content-Type": "image/jpeg",
          "Content-Disposition": 'attachment; filename="The-Archive-' + number + '-2160.jpg"',
          "Content-Length": String(bytes.length),
          "Cache-Control": "private, no-store, no-transform",
          "X-Content-Type-Options": "nosniff",
          "Cross-Origin-Resource-Policy": "same-origin",
          "X-Robots-Tag": "noindex, noarchive",
        } });
      } catch {
        return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
      }
    },
  };
}

// Explicit server configuration only. No transformations, redirects or URL
// supplied by the request. Use the original uploaded derivative on both CDNs.
export function publishedPhotography(output: Output, storage:
  | { kind: "r2"; domain: string }
  | { kind: "cloudinary"; cloud: string }, request = fetch) {
  let base: string;
  if (storage.kind === "cloudinary") {
    if (!/^[a-z0-9_-]+$/i.test(storage.cloud)) throw new Error("Invalid media account");
    base = "https://res.cloudinary.com/" + storage.cloud + "/image/upload/";
  } else {
    if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(storage.domain)) throw new Error("Invalid media host");
    base = "https://" + storage.domain + "/";
  }
  const url = (name: string) => base + "archive/photographs/" + name;
  const store = photography(output, url);
  return {
    sources: store.sources,
    download: (number: string) => store.download(number, async name => {
      const response = await request(url(name), { redirect: "error", cache: "no-store",
        credentials: "omit", signal: AbortSignal.timeout(10000) });
      const length = Number(response.headers.get("content-length"));
      if (response.status !== 200 || response.headers.get("content-type") !== "image/jpeg" ||
          !Number.isSafeInteger(length) || length < 4 || length > 10 * 1024 * 1024) {
        throw new Error("Unexpected photo response");
      }
      return new Uint8Array(await response.arrayBuffer());
    }),
  };
}
