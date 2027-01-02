import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { score } from "./stage-a-score.mjs";
const cases=JSON.parse(readFileSync("output/dec30-replay/diagnostics.json","utf8"));
const plan=actions=>JSON.stringify({kind:"plan",interpretation:"Test",actions});
const walk=id=>["move_to",id,[]];
const deliver=(c,d)=>[walk(c),["pick_up",c],walk(d),["place",d]];
for(const c of cases){
  assert.equal(score(c,"invalid").pass,false);
  assert.equal(score(c,'{"kind":"clarify","question":"Which?","optionIds":[]}').pass,false);
  const {cube,dock,action}=c.expected;
  if(action){
    const tuple=action.kind==="move_to"?walk(action.targetId):[action.kind,action.objectId??action.destinationId];
    const one=score(c,plan([tuple]));
    assert(one.pass&&one.exact);
    if(action.kind==="pick_up"||action.kind==="place"){
      const two=score(c,plan([walk(tuple[1]),tuple]));
      assert(two.pass&&!two.exact);
    }
  }else{
    const other=dock==="dock-1"?"dock-2":"dock-1";
    const opposite=cube==="cube-a"?"cube-b":"cube-a";
    assert(score(c,plan(deliver(cube,dock))).pass);
    assert(!score(c,plan(deliver(cube,other))).pass);
    assert(!score(c,plan([...deliver(cube,dock),...deliver(opposite,other)])).pass);
    assert(!score(c,plan([walk(cube),["place",dock]])).pass);
  }
}
console.log("64 scorer controls passed");
