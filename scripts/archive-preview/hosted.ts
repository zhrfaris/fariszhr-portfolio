// Server-only composition root for the explicitly assembled private preview.
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { authenticatedPhotos } from "../../lib/archive/cloudinary";
import { type Delivery } from "../../lib/archive/postcards/domain";
import { protect } from "../../lib/archive/postcards/privacy";
import { resendTest } from "../../lib/archive/postcards/resend";
import { postcards } from "../../lib/archive/postcards/service";
import { postgresStore } from "../../lib/archive/postcards/store";
import { localService } from "./db/local";
import { hosted } from "./guard";

function required(name:string) {
  const value = process.env[name];
  if (!value) throw Error("Missing private preview configuration");
  return value;
}

function hostedService() {
  if (!hosted()) throw Error("Hosted review disabled");
  const origin = required("ARCHIVE_PREVIEW_ORIGIN");
  const url = new URL(required("ARCHIVE_PREVIEW_DATABASE_URL"));
  if (url.protocol !== "postgresql:" || !url.hostname || !url.username || !url.password ||
      !/^\/[\w-]+$/.test(url.pathname) || url.hash || (url.search && url.search !== "?sslmode=require")) {
    throw Error("Invalid preview database");
  }
  const secret = required("ARCHIVE_PREVIEW_KEY");
  const vault = protect(secret);
  const db = postgres({
    host:url.hostname, port:Number(url.port || 5432), username:decodeURIComponent(url.username),
    password:decodeURIComponent(url.password), database:url.pathname.slice(1),
    ssl:"verify-full", max:2, prepare:false, connect_timeout:4, idle_timeout:10,
    connection:{statement_timeout:5000,lock_timeout:3000},
  });
  const store = postgresStore(db);
  const mode = process.env.ARCHIVE_DELIVERY ?? "mock";
  if (!["mock","resend-test"].includes(mode)) throw Error("Unknown preview provider");
  const transport = mode === "resend-test"
    ? resendTest(required("RESEND_API_KEY"),required("ARCHIVE_RESEND_FROM")) : undefined;
  const provider:Delivery = {
    async send(id,mail,signal) {
      if (!mail.to.endsWith(".invalid")) throw Error("Preview addresses only");
      if (!transport) return;
      // All attempts, including worker retries, share the same atomic counters.
      await store.allow({key:vault.tag("provider","second"),limit:1,seconds:1});
      await store.allow({key:vault.tag("provider","day"),limit:40,seconds:86400});
      await transport.send(id,mail,signal);
    },
  };
  return { ...postcards(store,secret,provider,origin + "/archive-preview/recipient"),vault,db };
}

let local:ReturnType<typeof localService> | undefined;
let remote:ReturnType<typeof hostedService> | undefined;
export function loopback() {
  if (process.env.VERCEL_ENV || process.env.ARCHIVE_PRIVATE_QA !== "loopback-only") throw Error("Local review disabled");
  return local ??= localService();
}
export const service = () => hosted() ? remote ??= hostedService() : loopback();

let media:ReturnType<typeof authenticatedPhotos> | undefined;
export function cloudPhotos() {
  if (!hosted() && process.env.ARCHIVE_PHOTO_SOURCE !== "cloudinary") return undefined;
  if (media) return media;
  if (!hosted() && process.env.ARCHIVE_PRIVATE_QA !== "loopback-only") throw Error("Preview disabled");
  const {db,vault} = service();
  const store = postgresStore(db);
  // Reserve each upstream read before network I/O, including failed reads.
  // Bound outbound usage to 4 GiB per 31-day window across instances.
  const reserve = (cost:number) => store.allow({
    key:vault.tag("media","cloudinary"),limit:4*1024*1024,seconds:31*86400,cost,
  });
  const manifest = required("ARCHIVE_CLOUD_MANIFEST");
  if (!manifest.startsWith("/")) throw Error("Expected an external manifest path");
  media = authenticatedPhotos(readFileSync(manifest),
    "32e1ab5ad6c87d60dfc01c86e3ef49f89d42656fdb4d421c0c707b3a1585fb39",
    {cloud:required("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME"),secret:required("CLOUDINARY_API_SECRET")},reserve);
  return media;
}
