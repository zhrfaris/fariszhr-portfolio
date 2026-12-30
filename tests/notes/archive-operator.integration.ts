import { test } from "node:test";
import assert from "node:assert/strict";
import { classify } from "../../scripts/archive-preview/one/dispatch";
import { owner, pins } from "../../scripts/archive-preview/one/pins";
import { operate } from "../../scripts/archive-preview/one/operator";
import { read } from "../../scripts/archive-preview/one/reader";
import { preview } from "../combined-fixture";

test("delivery accepts only a definitive provider receipt and never redirects",()=>{
  const receipt=JSON.stringify({id:"12345678-1234-4000-8000-123456789abc"});
  assert.equal(classify(200,receipt),"accepted");
  for(const code of [302,307,408,409,425,429,500,503]) assert.equal(classify(code,receipt),"unknown");
  for(const code of [400,401,403,422]) assert.equal(classify(code,receipt),"rejected");
  for(const body of ["","{}","null","oops",'{"id":"ambiguous"}']) assert.equal(classify(200,body),"unknown");
});

test("ordinary mock, unapproved recipients and non-operator requests cannot dispatch",async t=>{
  const saved=process.env;
  t.after(()=>{process.env=saved;});
  process.env={...saved,...preview()};
  assert.throws(()=>pins());
  for(const value of ["","qa@example.invalid","other@example.org"]) assert.throws(()=>owner(value));
  for(const method of ["GET","HEAD","POST","OPTIONS"]) {
    const req=new Request("https://example.invalid/archive-preview/operator",{method});
    for(const handler of [operate,read]){
      const res=await handler(req);
      assert.equal(res.status,404);
      assert.equal(res.headers.get("cache-control"),"private, no-store");
      assert.equal(await res.text(),"");
    }
  }
});
