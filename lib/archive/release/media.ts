import { createHash } from "node:crypto";
import type { Journal, Plate } from "../../../components/archive/photo-journal";
import { photography } from "../photography";

type Release = Pick<Journal,"intro"|"footer"> & {
  approved: "public-derivatives-v1";
  cloud: string;
  versions: Record<string,number>;
  derivatives: Parameters<typeof photography>[0];
  chapters: {id:string; en:string; ja:string; range:string; paragraphs:[string,string]}[];
  photos: {number:string; id:string; title:string; alt:string; chapter:string}[];
};

function required(value: unknown) {
  if (typeof value !== "string" || !value.trim()) throw Error("Incomplete public copy");
  return value;
}

// Stable across JSON formatting and bundler property order. Arrays keep their order.
export function projectionBytes(value: unknown) {
  return Buffer.from(JSON.stringify(value, (_, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(k=>[k,item[k]]))
      : item));
}

// The pin is the publication allowlist. Only a projected, reviewed release file
// belongs here. Never spread untrusted collection metadata into a client prop.
export function releaseMedia(bytes: Uint8Array, pin: string, request = fetch) {
  if (bytes.length > 256000 || createHash("sha256").update(bytes).digest("hex") !== pin) throw Error("Release mismatch");
  const m: Release = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if (m.approved !== "public-derivatives-v1" || !/^[a-z0-9_-]+$/i.test(required(m.cloud)) ||
      m.chapters.length !== 3 || m.photos.length !== 18 || m.intro.length !== 3 || m.footer.length !== 4 ||
      Object.keys(m.versions).length !== 193) throw Error("Invalid release");
  // Production accepts only the reviewed public projection, never a source or review manifest.
  const fields=(item:object,names:string)=>Object.keys(item).sort().join(",")===names;
  if (!fields(m,"approved,chapters,cloud,derivatives,footer,intro,photos,versions") ||
      m.footer[0] !== "Photographs © 2026 Faris Azhar" ||
      m.chapters.some(c=>!fields(c,"en,id,ja,paragraphs,range")) ||
      m.photos.some(p=>!fields(p,"alt,chapter,id,number,title")) ||
      Object.values(m.derivatives).some(p=>!fields(p,"variants") ||
        p.variants.some(v=>(v.width===2160 && v.bytes>4_400_000) || !fields(v,"bytes,format,height,name,sha256,width")))) throw Error("Invalid projection");
  const url = (name:string, area="support") => {
    const version = m.versions[name];
    if (!Number.isSafeInteger(version) || version < 1) throw Error("Missing public version");
    const kind = name === "inter.woff2" ? "raw" : "image";
    return `https://res.cloudinary.com/${m.cloud}/${kind}/upload/v${version}/archive/${area}/${name}`;
  };
  const files = photography(m.derivatives, name=>url(name,"photographs"));
  const mark = (name:string) => url(name+".png");
  const artwork: Journal["artwork"] = {
    switches:{light:mark("switch-light"),dark:mark("switch-dark")},
    close:{light:mark("close-light"),dark:mark("close-dark")},
    previous:mark("previous"), wordmark:mark("wordmark"), download:mark("download"), send:mark("send"),
    postcard:{
      mobileBlank:mark("mobile-blank"), mobileReady:mark("mobile-ready"), mobileSent:mark("mobile-sent"),
      paper:mark("paper"),stock:mark("stock"),sheet:mark("sheet"),contact:mark("contact"),discard:mark("discard"),
      letterhead:mark("letterhead"),change:mark("change"),inline:mark("inline"),box:mark("box"),
      blank:mark("blank"),rest:mark("rest"),press:mark("press"),sent:mark("sent"),
    },
  };
  const chapters = m.chapters.map(({id,en,ja,range,paragraphs},i)=>{
    if (id !== ["kyoto","hakuba","tokyo"][i] || paragraphs.length !== 2) throw Error("Invalid chapter");
    const photos = m.photos.slice(i*6,i*6+6).map((photo,j):Plate=>{
      const number = String(i*6+j+1).padStart(3,"0");
      if (photo.number !== number || photo.id !== "moa-"+number || photo.chapter !== id) throw Error("Invalid order");
      const sources = files.sources(number);
      return {number, id:required(photo.id), title:required(photo.title), alt:required(photo.alt),
        chapter:{name:required(en),seal:mark("seal-"+id)}, sources,image:sources[0],downloadHref:"/archive/download/"+number};
    });
    return {id,en,ja:required(ja),range:required(range),mark:mark(id),paragraphs:paragraphs.map(required),
      photos} as Journal["chapters"][number];
  });
  const plates = chapters.flatMap(c=>c.photos);
  if (new Set(plates.map(p=>p.id)).size !== 18) throw Error("Duplicate plate");
  const journal: Journal = { artwork, chapters, intro:m.intro.map(required) as Journal["intro"],
    footer:m.footer.map(required) as Journal["footer"] };
  return { journal, font:url("inter.woff2"), plate:(n:string)=>plates.find(p=>p.number===n),
    download:(number:string)=>files.download(number, async name=>{
      const response = await request(url(name,"photographs"),{cache:"no-store",redirect:"error",credentials:"omit",
        signal:AbortSignal.timeout(10000),headers:{"Accept-Encoding":"identity"}});
      const size = m.derivatives[number].variants.find(v=>v.name===name)?.bytes;
      if (!size || response.status !== 200 || response.headers.get("content-type") !== "image/jpeg" ||
          response.headers.get("content-length") !== String(size) || !response.body) throw Error("Unavailable");
      const out = new Uint8Array(size);
      const reader = response.body.getReader();
      let offset = 0;
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        if (offset+part.value.length > size) { await reader.cancel(); throw Error("Oversize"); }
        out.set(part.value,offset);
        offset+=part.value.length;
      }
      if (offset !== size) throw Error("Truncated");
      return out;
    }) };
}
