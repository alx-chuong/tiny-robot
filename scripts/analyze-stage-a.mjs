import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createAttempt, pendingRequest, reduce } from "../src/application/attempt.ts";
import { score } from "./stage-a-score.mjs";

const read = file => JSON.parse(readFileSync(file, "utf8"));
const fileHash = file => createHash("sha256").update(readFileSync(file)).digest("hex");
const cases = read("output/dec30-replay/diagnostics.json");
const known = "L4-indirect-red-2-red";
const base = c => ["L4-indirect", "L5-indirect"].includes(c.group);
const sum = a => a.reduce((n,x) => n + Number(x), 0);
const count = (a, f) => a.filter(f).length;
const by = (a, f) => Object.entries(Object.groupBy(a, f));
const pct = x => Number((x * 100).toFixed(1));

function measures(rows) {
  if (rows[0].group === "step") return {
    n:rows.length, wins:count(rows,r=>r.pass), exact:count(rows,r=>r.exact),
    error:count(rows,r=>!!r.execution.error),
    kinds:Object.fromEntries(by(rows,r=>r.kind).map(([k,v])=>[k,v.length])),
  };
  return {
    n: rows.length, wins: count(rows, r => r.pass),
    dock1: count(rows, r => r.first === "dock-1"),
    last: count(rows, r => r.last), correctDock: count(rows, r => r.correct),
    noPlace: count(rows, r => !r.first),
    conflicting: count(rows, r => new Set(r.placements).size > 1),
    noPickupPlan: count(rows, r => r.kind === "plan" && !r.picks.length),
    wrongPickup: count(rows, r => r.picks.some(x => x !== r.expected.cube)),
    error: count(rows, r => !!r.execution.error),
    kinds: Object.fromEntries(by(rows, r => r.kind).map(([k,v]) => [k,v.length])),
  };
}

// Resample paired case IDs with replacement within each group. Keep the
// three stochastic replies for each ID together. Descriptive intervals only.
function compare(rows) {
  const groups = by(rows, r => r.group).map(([,rs]) => by(rs, r => r.id).map(([,a]) => {
    assert.equal(a.length,6);
    return sum(a.map(r => r.pass ? (r.v ? 1 : -1) : 0));
  }));
  let seed = 270101;
  const draw = n => Math.floor(((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296) * n);
  const deltas = groups.flat();
  const sample = Array.from({length:10000}, () => sum(groups.map(g => sum(g.map(() => g[draw(g.length)])))));
  sample.sort((a,b) => a-b);
  const points = x => pct(x / (deltas.length * 3));
  return { arms: [0,1].map(v => measures(rows.filter(r => r.v === v))),
    gain:points(sum(deltas)), interval:[points(sample[249]),points(sample[9749])],
    better:count(deltas,d=>d>0), tied:count(deltas,d=>!d), worse:count(deltas,d=>d<0) };
}

for (const model of process.argv.slice(2)) {
  assert(["2b","4b"].includes(model));
  const stem="output/stage-a/"+model;
  const {schedule,initial,spec,provenance}=read(stem+".json");
  const end=read(stem+".end.json");
  assert.deepEqual(end.hashes, initial);
  assert.deepEqual(end.provenance.tunable,provenance.tunable);
  assert(end.provenance.skill.frozen && provenance.skill.frozen);
  const starts=readFileSync(stem+".started","utf8").trim().split("\n");
  assert.equal(starts.length,384);
  const rows=readFileSync(stem+".jsonl","utf8").trim().split("\n").map((line,i)=>{
    const {id,block,v,request,response,hidden,runtime,result,started,i:index}=JSON.parse(line);
    assert.equal(index,i);
    assert.equal(starts[i],i+" "+started);
    assert.deepEqual({id,block,v,request},schedule[i]);
    assert.equal(runtime.modelId,spec.id);
    assert(!hidden && runtime.backend==="webgpu" && response.status==="ok");
    const c=cases.find(c=>c.id===id);
    assert.deepEqual(score(c,response.content),result);
    let state=createAttempt(c.world,{},"offline");
    state=reduce(state,{type:"run",instruction:c.instruction,requestId:"analysis"});
    state=reduce(state,{type:"reply",ticket:pendingRequest(state).ticket,raw:response.content});
    if(result.kind==="plan"){
      assert.deepEqual(state.plan.reply,result.parsed.reply);
      assert.deepEqual(state.plan.frames,result.execution.frames);
      assert.equal(state.plan.error,result.execution.error);
    } else {
      assert.equal(state.phase==="clarifying"?"clarify":state.outcome.kind,
        result.kind==="invalid"?"invalid_reply":result.kind);
    }
    while(state.phase==="executing") state=reduce(state,{type:"advance"});
    assert.deepEqual(state.world,result.execution.world);
    const first=result.placements[0];
    const lastDock=c.factors.first==="red"?3-c.factors.red:c.factors.red;
    return {...c,...result,v,block,first,last:first==="dock-"+lastDock,correct:!!first && first===c.expected.dock,ms:response.ms};
  });
  assert.equal(rows.length,384);
  assert.equal(new Set(rows.map(r=>[r.id,r.v,r.block].join(":"))).size,384);
  const summary={rawSha256:fileHash(stem+".jsonl"),seconds:sum(rows.map(r=>r.ms))/1000,
    known:compare(rows.filter(r=>r.id===known)),other:compare(rows.filter(r=>base(r)&&r.id!==known)),
    indirect:compare(rows.filter(base)),direct:compare(rows.filter(r=>r.group.endsWith("-direct"))),
    groups:{},factors:{},mapping:{},steps:[0,1].map(v=>count(rows,r=>r.v===v&&r.exact))};
  for(const [group,rs] of by(rows,r=>r.group))summary.groups[group]=compare(rs);
  for(const [key,rs] of by(rows.filter(r=>r.group!=="step"),r=>r.group+"-red"+r.factors.red))
    summary.mapping[key]=[0,1].map(v=>measures(rs.filter(r=>r.v===v)));
  for(const [key,f] of Object.entries({
    targetFirst:r=>r.factors.first===r.factors.target,
    color:r=>r.factors.target, firstColor:r=>r.factors.first, red:r=>r.factors.red, dock:r=>r.expected.dock
  }))for(const [value,rs] of by(rows.filter(base),f))summary.factors[key+"="+value]=compare(rs);
  const csv=["case,p6Wins,p7Wins,p6FirstPlacements,p7FirstPlacements,p6Errors,p7Errors"];
  for(const c of cases){
    const arms=[0,1].map(v=>rows.filter(r=>r.id===c.id&&r.v===v));
    csv.push([c.id,...arms.map(a=>count(a,r=>r.pass)),
      ...arms.map(a=>a.map(r=>r.first?.at(-1)??"-").join("")),...arms.map(a=>count(a,r=>!!r.execution.error))].join(","));
  }
  writeFileSync(stem+"-cases.csv",csv.join("\n")+"\n");
  writeFileSync(stem+"-summary.json",JSON.stringify(summary,null,2)+"\n");
  console.log(model,summary.seconds,summary.rawSha256);
  for(const [key,x] of Object.entries({known:summary.known,other:summary.other,indirect:summary.indirect,...summary.groups,...summary.factors})){
    console.log(key,x.arms.map(a=>[a.wins,a.n,a.correctDock,a.last,a.dock1,a.noPlace,a.noPickupPlan,a.error].join("/")).join("  "),x.gain,x.interval);
  }
}
