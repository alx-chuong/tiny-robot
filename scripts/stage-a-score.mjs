import { isDeepStrictEqual as equal } from "node:util";
import { observe } from "../src/lessons/observation.ts";
import { parseReply } from "../src/inference/contract.ts";
import { applyAction,runPlan } from "../src/domain/world.ts";
import { cubeOn } from "../src/lessons/lesson.ts";

export function score({world,expected},raw){
  const parsed=parseReply(raw,observe(world,{}));
  const reply=parsed.ok?parsed.reply:null;
  const actions=reply?.actions??[];
  const execution=runPlan(world,actions);
  const placements=actions.filter(a=>a.kind==="place").map(a=>a.destinationId);
  const picks=actions.filter(a=>a.kind==="pick_up").map(a=>a.objectId);
  const common={parsed,execution,kind:reply?.kind??"invalid",placements,picks};
  if(expected.action){
    const goal=applyAction(world,expected.action);
    return {...common,pass:!execution.error&&equal(execution.frames,goal.frames),exact:equal(actions,[expected.action])};
  }
  const {cube,dock}=expected;
  const pass=!execution.error && cubeOn(execution.world,cube,dock) && execution.world.held===null &&
    equal(picks,[cube]) && equal(placements,[dock]);
  return {...common,pass};
}
