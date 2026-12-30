import { origin } from "../lib/archive/release/policy";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID } from "node:crypto";
import type { NativeQuery as Query } from "../lib/sticky-notes/native";
import { projectionBytes, releaseMedia } from "../lib/archive/release/media";
import { feedback, validWebhookKey } from "../lib/archive/release/feedback";
import { post } from "../lib/archive/release/handlers";
import { transport } from "../lib/archive/release/transport";
import { reserve } from "../lib/archive/release/database";
import { Limited, PermanentlyRejected } from "../lib/archive/postcards/domain";

const sha = (bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const jpeg = new Uint8Array([255,216,255,217]);
function fixture() {
  const versions:Record<string,number>={"inter.woff2":42};
  for (const key of ("blank box change close-dark close-light contact discard download hakuba inline kyoto letterhead " +
      "mobile-blank mobile-ready mobile-sent paper press previous rest seal-hakuba seal-kyoto seal-tokyo send sent " +
      "sheet stock switch-dark switch-light tokyo wordmark").split(" ")) versions[key+".png"]=42;
  const chapters=["kyoto","hakuba","tokyo"].map(id=>({id,en:id,ja:id,range:"six",paragraphs:["a","b"]}));
  const photos=Array.from({length:18},(_,i)=>{
    const number=String(i+1).padStart(3,"0");
    return {id:"moa-"+number,number,title:"title",alt:"alt",chapter:chapters[Math.floor(i/6)].id};
  });
  const derivatives=Object.fromEntries(photos.map(({number})=>[number,{
    variants:[240,360,480,768,1080,1200,1440,2160,3240].map(width=>{
      const name=[number,width,sha(jpeg).slice(0,16)].join("-")+".jpg";
      versions[name]=42;
      return {width,height:width*2/3,format:"jpg",name,sha256:sha(jpeg),bytes:4};
    }),
  }]));
  return {approved:"public-derivatives-v1",cloud:"demo",versions,derivatives,photos,chapters,
    intro:["a","b","c"],footer:["Photographs © 2026 Faris Azhar","b","c","d"]};
}
function catalogue(m=fixture(), request:typeof fetch=async()=>assert.fail()) {
  const bytes=Buffer.from(JSON.stringify(m));
  return releaseMedia(bytes,sha(bytes),request);
}

test("only authorized versions and exact 2160 attachments",async()=>{
  const m=fixture();
  assert.throws(()=>releaseMedia(Buffer.from(JSON.stringify(m)),"wrong"));
  const review={...m,source:"private"};
  assert.throws(()=>catalogue(review));
  assert.throws(()=>catalogue({...m,approved:"authenticated"}));
  m.versions["switch-dark.png"]=0;
  assert.throws(()=>catalogue(m));
  const media=catalogue(fixture(),async (url,init)=>{
    assert.match(String(url),/^https:\/\/res.cloudinary.com\/demo\/image\/upload\/v42\/archive\/photographs\/016-2160-/);
    assert.equal(init?.redirect,"error");
    return new Response(jpeg,{headers:{"content-type":"image/jpeg","content-length":"4"}});
  });
  assert.equal(media.journal.delivery,undefined);
  assert.equal(media.plate("018")?.sources?.length,9);
  assert.equal((await media.download("016")).status,200);
  assert.equal((await media.download("019")).status,404);
  assert.equal((await catalogue().download("001")).status,503);
});

const policy={origin,read:true,send:true};
const key=randomUUID();
function req(action:string,body:object,source=origin) {
  return new Request(origin+"/api/archive/"+action,{method:"POST",body:JSON.stringify(body),headers:{
    host:new URL(origin).host,origin:source,"content-type":"application/json","x-vercel-forwarded-for":"192.0.2.1",
    "idempotency-key":key,
  }});
}
const card={number:"011",to:"You",from:"QA",message:"fixture",expires:Date.now()+60000};
const token="A".repeat(43);
const backend:Parameters<typeof post>[3]=()=>({
  async wake(id){assert.equal(id,key);},async ingress(){},async suppress(){assert.fail();},async read(value){return value===token ? card : null;},
  async submit(_,id){assert.equal(id,key);return {id:key,state:"queued"};},async status(){return "sent";},
});
const release=async()=>catalogue();

test("non-consuming GET, strict origin, canonical capability, only selected photo",async()=>{
  const get=new Request(origin+"/api/archive/letter",{headers:{host:new URL(origin).host}});
  assert.equal((await post(get,"letter",policy,()=>assert.fail(),release)).status,404);
  for (const value of [token+"=",token.slice(1)+"B","",token+"\n"]) {
    assert.equal((await post(req("letter",{token:value}),"letter",policy,backend,release)).status,404);
  }
  const request=req("letter",{token});
  const res=await post(request,"letter",policy,backend,release);
  assert.match(res.headers.get("cache-control")! ,/no-store/);
  const data=await res.text();
  assert.equal(JSON.parse(data).photo.sources.length,9);
  assert.ok(!data.includes(token) && !data.includes("012-240-") && data.includes("011-240-"));
});

test("only a confirmed outbox status acknowledges the composer",async()=>{
  const draft={number:"011",email:"preview@example.org",name:"QA",message:"fixture"};
  const send=()=>req("send",draft);
  assert.equal((await post(send(),"send",{...policy,send:false},()=>assert.fail(),release)).status,404);
  assert.equal((await post(req("send",draft,"https://elsewhere.invalid"),"send",policy,()=>assert.fail(),release)).status,404);
  assert.equal((await post(send(),"send",policy,backend,async()=>undefined)).status,503);
  for (const status of ["failed","sent"] as const) {
    const res=await post(send(),"send",policy,()=>({...backend(),async status(){return status;}}),release);
    if (status==="sent") assert.deepEqual(await res.json(),{accepted:true});
    else assert.equal(res.status,503);
  }
  const pending=await post(send(),"send",policy,()=>({...backend(),async status(){return "leased";}}),release);
  assert.equal(pending.status,202);
  assert.equal(await pending.text(),"");
});

test("retry debits before each attempt and reuses provider id, never trusts a blank receipt",async()=>{
  const identifiers:string[]=[];
  let debits=0;
  const sender=transport("re_"+"x".repeat(20),"qa@postcards.farisazhar.com",async()=>{debits++;},async(_,init)=>{
    identifiers.push(new Headers(init?.headers).get("Idempotency-Key")!);
    assert.equal(debits,identifiers.length);
    return Response.json(identifiers.length===1 ? {} : {id:"receipt"});
  });
  const send=()=>sender.send(key,{to:"preview@example.org",subject:"QA",text:"QA",html:"QA"},new AbortController().signal);
  await assert.rejects(send());
  await send();
  assert.deepEqual(identifiers,Array(2).fill("archive/v1/"+key));
});

test("suppression, daily exhaustion and invalid monthly cap never debit",async()=>{
  let writes=0,blocked=true,available=false;
  const tx=(async (parts:TemplateStringsArray)=>{
    const sql=parts.join("?");
    if (sql.includes("INSERT")) writes++;
    if (sql.includes("count(*)")) {
      assert.match(sql,/24 hours'\)<40/);
      return [{blocked,available}];
    }
    return [];
  }) as unknown as Query;
  const reserveOne=(cap=1240)=>reserve(tx,Buffer.alloc(32),cap);
  await assert.rejects(reserveOne(1241),Limited);
  await assert.rejects(reserveOne(),PermanentlyRejected);
  blocked=false;
  await assert.rejects(reserveOne(),Limited);
  assert.equal(writes,0);
  available=true;
  await reserveOne();
  assert.equal(writes,1);
});

test("feedback verifies raw signed body and clock before extracting a suppression",()=>{
  const bytes=Buffer.alloc(32,1);
  const secret="whsec_"+bytes.toString("base64");
  assert.equal(validWebhookKey("whsec_"),false);
  for (const type of ["email.bounced","email.complained","email.delivered"]) {
    const raw=Buffer.from(JSON.stringify({type,data:{to:["Qa@example.org"]}}));
    const ts=Math.floor(Date.now()/1000);
    const signature=createHmac("sha256",bytes).update("msg_fixture."+ts+".").update(raw).digest("base64");
    const headers=new Headers({"svix-id":"msg_fixture","svix-timestamp":String(ts),"svix-signature":"v1,"+signature});
    assert.throws(()=>feedback(raw,headers,secret,(ts+301)*1000));
    assert.throws(()=>feedback(Buffer.concat([raw,Buffer.from(" ")]),headers,secret));
    assert.equal(feedback(raw,headers,secret),type==="email.delivered" ? undefined : "qa@example.org");
  }
});

test("a pending provider response with an ID cannot mark a card sent",async()=>{
  const sender=transport("re_"+"x".repeat(20),"qa@postcards.farisazhar.com",async()=>{},
    async()=>Response.json({id:"queued"},{status:202}));
  await assert.rejects(sender.send(key,{to:"preview@example.org",subject:"QA",text:"QA",html:"QA"},
    new AbortController().signal));
});

test("projection pin is stable across formatting, order and bundle reserialization",()=>{
  const m=fixture();
  const bytes=projectionBytes(m);
  assert.deepEqual(projectionBytes(Object.fromEntries(Object.entries(m).reverse())),bytes);
  assert.equal(releaseMedia(bytes,sha(bytes)).plate("016")?.number,"016");
  m.photos[0].title="changed";
  assert.throws(()=>releaseMedia(projectionBytes(m),sha(bytes)));
  m.derivatives["001"].variants[7].bytes=4_500_001;
  assert.throws(()=>catalogue(m));
});

test("all Archive POSTs reject the apex host, browser actions reject the apex Origin",async()=>{
  for (const action of ["send","letter","feedback"]) {
    const request=req(action,{});
    request.headers.set("host","farisazhar.com");
    assert.equal((await post(request,action,{...policy,webhook:"test"},()=>assert.fail(),release)).status,404);
    if (action!=="feedback") assert.equal((await post(req(action,{},"https://farisazhar.com"),action,policy,
      ()=>assert.fail(),release)).status,404);
  }
});

test("immediate wake follows a committed pending job, and a wake never acknowledges the email",async()=>{
  const draft={number:"011",email:"preview@example.org",name:"QA",message:"fixture"};
  const steps:string[]=[];
  const result=await post(req("send",draft),"send",policy,()=>({...backend(),
    async submit(){steps.push("commit");return {id:key,state:"queued"};},
    async wake(id){assert.equal(id,key);steps.push("wake");throw Error("timeout");},
    async status(){steps.push("status");return "sent";},
  }),release);
  assert.deepEqual(steps,["commit","wake","status"]);
  assert.equal(result.status,200);
  const replay=await post(req("send",draft),"send",policy,()=>({...backend(),
    async submit(){return {id:key,state:"sent"};},async wake(){assert.fail();},
  }),release);
  assert.equal(replay.status,200);
});
