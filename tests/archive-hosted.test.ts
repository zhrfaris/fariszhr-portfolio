import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash,randomBytes,randomUUID } from "node:crypto";
import { authenticatedPhotos } from "../lib/archive/cloudinary";
import { invitation, PermanentlyRejected } from "../lib/archive/postcards/domain";
import { resendTest } from "../lib/archive/postcards/resend";
import { client, permit, permittedRequest } from "../scripts/archive-preview/access";

const hash = (d:Uint8Array) => createHash("sha256").update(d).digest("hex");
const jpeg = new Uint8Array([255,216,255,217]);
const credentials = {cloud:"demo",secret:randomBytes(24).toString("hex")};
const sha256 = hash(jpeg);
const manifest = Object.fromEntries(Array.from({length:18},(_,i) => {
  const id = String(i+1).padStart(3,"0");
  return [id, {variants:[240,360,480,768,1080,1200,1440,2160,3240].map(width => {
    const name = [id,width,sha256.slice(0,16)].join("-") + ".jpg";
    return {name,format:"jpg",width,height:width*2/3,bytes:4,sha256,version:12345,
      publicId:"archive/photographs/" + name.slice(0,-4)};
  })}];
}));
const data = Buffer.from(JSON.stringify(manifest));
const headers = {"Content-Length":"4","Content-Type":"image/jpeg"};

test("authenticated origin, single-flight budget, verified download, no signed client URLs",async()=>{
  let reservations = 0;
  const v = manifest["016"].variants[7];
  const files = authenticatedPhotos(data,hash(data),credentials,async cost=>{
    assert.equal(cost,1);
    reservations++;
  },async (url,options)=>{
    assert.match(String(url),/^https:\/\/res\.cloudinary\.com\/demo\/image\/authenticated\/s--[\w-]{32}--\/v12345\/archive\/photographs\//);
    assert.ok(String(url).endsWith("/"+v.publicId+".jpg"));
    assert.equal(options?.redirect,"error");
    assert.equal(options?.credentials,"omit");
    return new Response(jpeg,{headers});
  });
  assert.equal(files.sources("016")[7].img_url,"/review-media/"+v.name);
  for (const name of ["../"+v.name,"w_300/"+v.name,v.name+"?x","016.jpg"]) {
    assert.throws(()=>files.read(name));
  }
  const responses = await Promise.all([files.download("016"),files.download("016")]);
  assert.equal(reservations,1);
  assert.ok(responses.every(x=>x.status===200));
  assert.equal((await files.download("019")).status,404);
});

test("deny tampering, bad metadata, redirects, origin errors, corrupt or oversized data and quota failures",async()=>{
  assert.throws(()=>authenticatedPhotos(data,"",credentials,async()=>{}));
  const bad = structuredClone(manifest);
  bad["001"].variants[0].publicId="../master";
  const tampered = Buffer.from(JSON.stringify(bad));
  assert.throws(()=>authenticatedPhotos(tampered,hash(tampered),credentials,async()=>{}));
  for(const response of [new Response(null,{status:302}),new Response(null,{status:404}),
    new Response(jpeg,{headers:{...headers,"Content-Type":"text/html"}}),
    new Response(new Uint8Array([255,216,0,0]),{headers}),new Response(new Uint8Array(10),{headers})]){
    const files=authenticatedPhotos(data,hash(data),credentials,async()=>{},async()=>response);
    assert.equal((await files.download("001")).status,503);
  }
  let accessed=false;
  const files=authenticatedPhotos(data,hash(data),credentials,async()=>{throw Error();},async()=>{
    accessed=true;return new Response(jpeg,{headers});
  });
  assert.equal((await files.download("001")).status,503);
  assert.equal(accessed,false);
});

test("Resend sandbox always uses fixed sender and recipient with safe headers, stable retry key and no raw errors",async()=>{
  const mail=invitation("https://example.invalid/recipient",randomBytes(32).toString("base64url"),
    "qa@example.invalid","Ren",new Date());
  const key="re_"+randomBytes(20).toString("hex");
  const from="postcards@example.invalid";
  const id=randomUUID();
  const signal=AbortSignal.timeout(3000);
  let status=429;
  const seen:RequestInit[]=[];
  const provider=resendTest(key,from,async(url,o)=>{
    assert.equal(url,"https://api.resend.com/emails");
    seen.push(o!);
    return Response.json(status===200?{id:randomUUID()}:{message:mail.to},{status});
  });
  await assert.rejects(provider.send(id,mail,signal),/Delivery unavailable/);
  status=200;
  await provider.send(id,mail,signal);
  assert.equal(seen.length,2);
  for(const req of seen){
    assert.equal(req.redirect,"error");
    assert.equal(new Headers(req.headers).get("Idempotency-Key"),"archive/"+id);
    assert.equal(req.body,seen[0].body);
    assert.ok(!String(req.body).includes(mail.to));
    const body=JSON.parse(String(req.body));
    assert.ok(!body.html.includes("Ren") && !body.text.includes("Ren"));
    assert.ok(!String(req.body).includes(mail.text.match(/recipient#[\w-]{43}/)![0]));
    assert.deepEqual(body.to,["delivered@resend.dev"]);
    assert.equal(body.from,"The Archive <"+from+">");
    assert.equal(body.subject,"A postcard for you from The Archive");
  }
  status=422;
  await assert.rejects(provider.send(id,mail,signal),PermanentlyRejected);
  await assert.rejects(provider.send(id,{...mail,to:"a@example.test"},signal),PermanentlyRejected);
  assert.throws(()=>resendTest(key,from+"\nBCC: bad"));
  assert.equal(seen.length,3);
});

test("hosted review requires all gates, same origin, strong credentials and one edge identity",()=>{
  const original={...process.env};
  try {
    const pass=randomBytes(32).toString("base64url");
    const host="preview.example.invalid";
    const h=new Headers({host,authorization:"Basic "+Buffer.from("archive:"+pass).toString("base64")});
    Object.assign(process.env,{ARCHIVE_PRIVATE_QA:"hosted",ARCHIVE_PREVIEW_ORIGIN:"https://"+host,
      ARCHIVE_REVIEW_PASSWORD:pass,VERCEL_ENV:"preview"});
    const req=()=>new Request("https://"+host+"/archive-preview",{headers:h});
    assert.ok(permit(h));
    assert.throws(()=>client(req()));
    h.set("x-vercel-forwarded-for","127.0.0.1,127.0.0.2");
    assert.throws(()=>client(req()));
    h.set("x-vercel-forwarded-for","127.0.0.1");
    assert.equal(client(req()),"127.0.0.1");
    h.set("origin","https://other.invalid");
    assert.ok(!permittedRequest(req()));
    h.set("host","localhost");
    assert.ok(!permit(h));
    h.set("host",host);
    process.env.VERCEL_ENV="production";
    assert.ok(!permit(h));
    process.env.VERCEL_ENV="preview";
    h.delete("authorization");
    assert.ok(!permit(h));
  } finally { process.env=original; }
});
