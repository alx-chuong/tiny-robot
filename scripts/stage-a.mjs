import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { build } from "vite";
import { observe } from "../src/lessons/observation.ts";
import { buildRequest } from "../src/inference/request.ts";
import { CATALOG } from "../src/web/catalog.ts";
import { provenance } from "./eval-freeze.ts";
import { score } from "./stage-a-score.mjs";

const [model, pw, file, mode] = process.argv.slice(2);
assert(["4b","2b"].includes(model));
const spec = CATALOG.find(m => m.id === (model==="4b" ? "qwen3-4b-q4_k_m" : "qwen3.5-2b-q4_k_m"));
const dir="output/stage-a", base=dir+"/"+model;
mkdirSync(dir,{recursive:true});
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const sha=p=>createHash("sha256").update(readFileSync(p,"utf8").replaceAll("\r\n","\n")).digest("hex");
const path="src/inference/request.ts", diagnostics="output/dec30-replay/diagnostics.json";
const cases=read(diagnostics), historic=read("output/dec30-replay/level4.json");
const known=read("output/dec30-replay/runs.json");
assert.equal(cases.length,64);
const old=execFileSync("git",["show","5a653ac:"+path],{encoding:"utf8"});
const p6=dir+"/p6.ts";
writeFileSync(p6,old.replaceAll('"./contract.ts"','"../../src/inference/contract.ts"').replaceAll('"../lessons/observation.ts"','"../../src/lessons/observation.ts"'));
assert.equal(createHash("sha256").update(old).digest("hex"),known[0].tunable[path]);
assert.equal(sha(path),known[2].tunable[path]);
const builders=[(await import(pathToFileURL(resolve(p6)))).buildRequest,buildRequest];
const make=(c,v)=>{
  const input={observation:observe(c.world,{}),instruction:c.instruction,transcript:[]};
  const result=builders[v](input);
  assert(result.ok);
  if(c.group==="list"){
    const normal=builders[v]({...input, observation:{...input.observation,docks:input.observation.docks.toReversed()}});
    result.request.grammar=normal.request.grammar;
    result.request.schema=normal.request.schema;
  }
  return result.request;
};
const seed=20261230;
let s=seed;
const random=()=> (s=(Math.imul(1664525,s)+1013904223)>>>0)/4294967296;
const schedule=[];
for(let block=0;block<3;block++){
  const order=cases.slice();
  for(let i=63;i>0;i--){const j=Math.floor(random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
  for(const [i,c] of order.entries()) for(const v of (i+block)%2 ? [1,0]:[0,1]){
    const request=make(c,v);
    if(c.id==="L4-indirect-red-2-red"){
      const ref=historic[v*6].turns[0].calls[0];
      assert.deepEqual(request.messages,ref.messages);
      assert.equal(request.grammar,ref.grammar);
    }
    schedule.push({block:block+1,id:c.id,v,request});
  }
}
assert.equal(schedule.length,384);
const recorded=read(known[model==="4b"?2:5].file);
assert.deepEqual(spec.settings,recorded.model.settings);
assert.equal(spec.sha256,recorded.model.sha256);
const files=[diagnostics,"scripts/stage-a.mjs","scripts/stage-a-score.mjs","src/web/catalog.ts","src/web/browser-host.ts","src/web/engine.ts",path,"src/inference/contract.ts","src/lessons/observation.ts","src/domain/world.ts"];
const hashes=()=>Object.fromEntries(files.map(f=>[f,sha(f)]));
const initial=hashes();
for (const f of files.slice(4,9)) assert.equal(initial[f],known[2].tunable[f]);
console.log("Historical messages, grammar, settings, sources verified",spec.id);
const {chromium}=await import(pathToFileURL(resolve(pw)));
// Evaluation-only adaptation. Use scheduled request zero in place of the extra
// readiness generation. Keep verified attachment, load, run, limits and unload.
const entry=dir+"/entry.ts";
writeFileSync(entry, 'import {host,attachModelFile} from "../../src/web/browser-host.ts";import {checkDevice} from "../../src/web/device.ts";Object.assign(globalThis,{stage:host,attachModelFile,checkDevice});');
const {output}=await build({configFile:false,logLevel:"error",worker:{format:"es"},build:{write:false,target:"es2023",assetsInlineLimit:0,rolldownOptions:{input:entry}},plugins:[{
  name:"stage-a-first",enforce:"pre",transform(code,id){
    if(!id.endsWith("/src/web/browser-host.ts")) return;
    const changed=code.replace(/const probe = await run\(engine,[\s\S]*?const info: RuntimeInfo/, `
      const first = globalThis.firstRequest;
      if (!first || document.hidden) throw Error("Missing first request or hidden");
      globalThis.firstReply = await run(engine,id,first.messages,first.grammar,first.maxOutputTokens,op.abort);
      const info: RuntimeInfo`);
    assert.notEqual(code,changed);
    return changed;
  }
}]});
let browser;
try {
  const main=output.find(x=>x.isEntry).fileName;
  browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-gpu","--disable-background-networking"]});
  const page=await browser.newPage(); console.log("Chrome ready");
  const origin="http://127.0.0.1:1441";
  await page.route("**/*",r=>{
    const url=new URL(r.request().url());
    if(url.origin!==origin)return r.abort();
    if(url.pathname==="/")return r.fulfill({contentType:"text/html",body:'<input type="file" id="file"><script type="module" src="/'+main+'"></script>'});
    const asset=output.find(x=>"/"+x.fileName===url.pathname);
    if(!asset)return r.abort();
    return r.fulfill({contentType:url.pathname.endsWith(".wasm")?"application/wasm":"text/javascript",body:asset.code??Buffer.from(asset.source)});
  });
  page.on("pageerror",e=>console.error(e.message));
  await page.goto(origin+"/");
  console.log("Page loaded");
  const env=await page.evaluate(async()=>{
    const host=globalThis.stage;
    globalThis.hidden=document.hidden;
    document.addEventListener("visibilitychange",()=>globalThis.hidden ||= document.hidden);
    return {device:await Promise.race([checkDevice(),new Promise((_,reject)=>setTimeout(()=>reject(Error("Adapter timeout")),15000))]),state:await host.state(),ua:navigator.userAgent,hidden:globalThis.hidden};
  });
  console.log(env.device,env.ua,env.state.runtimeBuild);
  assert(env.device.ok && !env.hidden);
  assert.equal(env.state.runtimeBuild,recorded.runtimeBuild);
  assert.deepEqual(env.state.catalog.find(x=>x.id===spec.id),spec);
  if(mode==="run"){
    assert(!existsSync(base+".jsonl"));
    await page.locator("#file").setInputFiles(resolve(file));
    await page.evaluate(()=>attachModelFile(document.querySelector("#file").files[0]));
    assert((await page.evaluate(async id=>(await stage.state()).installed.includes(id),spec.id)));
    const metadata={env,spec,seed,initial,schedule,started:new Date(),provenance:provenance()};
    writeFileSync(base+".json",JSON.stringify(metadata),{flag:"wx"});
    for(const [i,row] of schedule.entries()){
      assert.deepEqual(hashes(),initial);
      const started=new Date();
      appendFileSync(base+".started",i+" "+started.toISOString()+"\n");
      const data=await page.evaluate(async ({i,request,id})=>{
        if(globalThis.hidden||document.hidden) throw Error("Hidden");
        let response;
        if(!i){
          globalThis.firstRequest=request;
          globalThis.runtime=await stage.load(id,"stage-a");
          response=globalThis.firstReply;
        }else response=await stage.generate(runtime.sessionId,request,request.maxOutputTokens,"trial-"+i);
        return {response,runtime,hidden:globalThis.hidden||document.hidden};
      },{i,request:row.request,id:spec.id});
      const c=cases.find(c=>c.id===row.id);
      const result=score(c,data.response.content);
      appendFileSync(base+".jsonl",JSON.stringify({i,started,...row,...data,result})+"\n");
      assert(!data.hidden && data.response.status==="ok" && data.runtime.backend==="webgpu");
      if(i%64===63||!i)console.log(new Date().toISOString(),i+1,"of",schedule.length);
    }
    await page.evaluate(()=>stage.unload());
    writeFileSync(base+".end.json",JSON.stringify({ended:new Date(),hashes:hashes(),provenance:provenance()}));
  }
}finally{await browser?.close();}
