import assert from "node:assert/strict";
import { test } from "node:test";
import { postcardIssue } from "../components/archive/postcard-validation";
import { InvalidPostcard, parseDraft } from "../lib/archive/postcards/domain";

const draft = { email:"qa@example.invalid", name:"Faris", message:"so cool" };

test("fixed QA recipient is checked independently of From and Message", () => {
  for (const email of ["name@name.invalid","test@example.org","qa+tag@example.invalid"]) {
    assert.equal(postcardIssue({...draft,email},"fixed-qa")?.field, "email");
  }
  assert.equal(postcardIssue(draft,"fixed-qa"),undefined);
  assert.equal(postcardIssue({...draft,email:"name@name.invalid"},true),undefined);
  assert.equal(postcardIssue({...draft,email:"test@example.org"},true)?.field,"email");
  assert.equal(postcardIssue({...draft,email:"test@example.org"}),undefined);
});

test("field corrections match server constraints, including normalized at signs", () => {
  for (const [field,value] of [
    ["email","a..b@example.invalid"], ["email","name@host"], ["name","example＠name"],
    ["name","x".repeat(49)], ["name","bad\u202a"], ["message","@handle"],
    ["message","foo＠example.org"], ["message","x\n".repeat(24)+"x"],
    ["message","x".repeat(701)], ["message","one\ttwo"],
  ]) {
    const input = {...draft,[field]:value};
    assert.equal(postcardIssue(input)?.field,field);
    assert.throws(()=>parseDraft({...input,number:"015"}), InvalidPostcard);
  }
  const boundary = {...draft,name:"x".repeat(48),message:"a\n".repeat(23)+"b".repeat(654)};
  assert.equal(postcardIssue(boundary,"fixed-qa"),undefined);
  assert.doesNotThrow(()=>parseDraft({...boundary,number:"015"}));
});

test("address grammar and domain normalization agree with parseDraft and the fixed mock", () => {
  for (const email of [
    "qa@EXAMPLE.INVALID","QA@example.invalid"," qa@example.invalid","qa@example.invalid ",
    "a!b@example.org","a'b@example.org","qa@localhost","qa@example.c","qa@example.123",
    "a@foo-.invalid","a@b.invalid\n","a@b.invalid@x","x".repeat(65)+"@example.invalid",
    "qa@example.invalid","local+tag@sub.example.invalid","t@a.example",
  ]) {
    const input={...draft,email};
    let normalized:string | undefined;
    try { normalized=parseDraft({...input,number:"003"}).email; }
    catch (error) { assert.ok(error instanceof InvalidPostcard); }
    assert.equal(!postcardIssue(input),!!normalized);
    assert.equal(!postcardIssue(input,true),!!normalized?.endsWith(".invalid"));
    assert.equal(!postcardIssue(input,"fixed-qa"),normalized==="qa@example.invalid");
  }
});
