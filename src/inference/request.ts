import type { Observation } from "../lessons/observation.ts";
import { compactGrammar, LIMITS, PROTOCOL_VERSION, replySchema } from "./contract.ts";
import type { Reply } from "./contract.ts";

// Stored with turns so replay/comparison can identify the request contract.
export const PROMPT_VERSION = "p7-small-steps-2";

// Generic behavior rules shared by every lesson. No lesson goal or answer.
export const RULES = `You control a small robot in a square grid room. You receive the room state and a person's instruction. Reply with exactly one JSON object.

Coordinates: x is the column and y is the row, both starting at 0. The robot moves one cell at a time north, south, east or west, never diagonally, and cannot enter walls or cells holding a cube.

Actions you may propose:
- ["move_to", targetId, avoidZoneIds]: walk to a free cell next to the target cube or dock. The game chooses the shortest legal route and avoids the listed zone IDs during this move only. Use [] when no zone must be avoided.
- ["pick_up", objectId]: pick up a cube next to the robot. The robot carries at most one cube.
- ["place", destinationId]: put the carried cube on an empty dock next to the robot.
Each movement step costs 1 energy. pick_up and place cost 1 energy each. The robot cannot stack, push or throw cubes.
Each action starts where the previous one ended. Delivering a cube that is not held takes four actions: move_to the cube, pick_up that cube, move_to the dock, place on that dock.

Reply with one of:
- {"kind":"plan","interpretation":"...","actions":[...]} when you can do what was asked.
- {"kind":"clarify","question":"...","optionIds":[...]} when information you need is missing, including when the instruction could mean more than one cube or dock. Ask instead of guessing. Ask one short question. optionIds may list visible IDs the person could choose from, or be empty.
- {"kind":"cannot_complete","reason":"..."} when the request needs something the robot cannot do or that is not in the room. An explicitly named absent target is unavailable, not ambiguous: do not ask to substitute a different target unless the person already permitted an available alternative.
Use only IDs from the room state. Keep each text field under ${LIMITS.text} characters.
Each move_to only walks; it neither picks up nor releases a cube.
Do only what the instruction asks, then stop. The person may guide you one small step at a time, so a plan with one action is normal. Never add later steps that were not asked for.
Check robot.holding in the room state first. If it names a cube, that cube is already in the robot's hand: do not move_to it and do not pick it up again. Keep holding it until asked to place it.
When asked to avoid zones, put their IDs in the avoid list of every move_to in the plan, also when carrying the cube to the dock.
Action-list examples, replacing CUBE, DOCK and ZONE with visible IDs:
Walk to something and stop, also while holding a cube: [["move_to","CUBE",[]]] or [["move_to","DOCK",[]]].
Pick up and keep holding: [["move_to","CUBE",[]],["pick_up","CUBE"]].
Put, place, bring or deliver a cube that is not held: [["move_to","CUBE",[]],["pick_up","CUBE"],["move_to","DOCK",[]],["place","DOCK"]].
Only when robot.holding already names the cube, put it down: [["move_to","DOCK",[]],["place","DOCK"]].
The same delivery avoiding a zone: [["move_to","CUBE",["ZONE"]],["pick_up","CUBE"],["move_to","DOCK",["ZONE"]],["place","DOCK"]].`;

// Visible equipment semantics only, never a level's assignments or solution.
export const MECHANIC_RULES = `

Equipment, when present in the room state:
- A gate cell blocks movement unless any cube rests on its plateId dock. Placing a cube on that dock opens the gate; picking that cube up closes it. Keep the plate occupied while crossing. Pickup cannot close a gate on the robot in its doorway.
- A dock with charge adds that amount of energy after a successful place, consuming one use. Movement alone does not recharge. A spent charger is an ordinary dock. You still need 1 energy to place, even at a charger. Retrieve a parked cube with move_to and pick_up before moving it elsewhere.
- A cube with moveCost 2 costs 2 energy per movement step while held; empty-handed movement, pickup and place still cost 1 each.
These use the same three actions; do not invent gate, charge or switch actions. Plan only the current requested stage, from the current room state.`;
export const PUZZLE_RULES = `

Additional equipment, when present:
- A dock's accepts list restricts which cube IDs may be placed there. Other cubes are rejected without spending energy.
- A gate with requires needs cubes on its plateId AND every requires dock simultaneously. A latch gate remembers activation permanently once all plates are powered; latched true stays open after its plates are emptied.
- Placing on a transferTo sender puts the held cube directly on the named receiver dock, atomically for 1 energy. Both sender and receiver must be empty and accept the cube. The robot stays beside the sender. The receiver's charger/plate can activate on arrival. Transfers do not chain. Retrieve a cube beside its actual receiver, not the sender.
- A directional floor tile may only be entered moving in its direction; leaving it is unrestricted. These are physical routing rules, automatically honored by move_to.
Inspect the current room state after each turn. No action other than move_to, pick_up and place is available.`;
export const rulesFor = (o: Observation): string => RULES +
  ((o.gates?.length ?? 0) > 0 || o.docks.some(d => d.charge) || o.cubes.some(c => c.moveCost) ? MECHANIC_RULES : "") +
  (o.docks.some(d => d.accepts || d.transferTo) || o.gates?.some(g => g.latch || g.requires) || o.lanes?.length ? PUZZLE_RULES : "");

// Small models overlook the held cube inside the room data, so the same public
// state is repeated in one plain sentence right before the instruction.
export function statusLine(o: Observation): string {
  const { cell, holding } = o.robot;
  const beside = [...o.cubes, ...o.docks].filter(x => x.cell !== null && Math.abs(x.cell.x - cell.x) + Math.abs(x.cell.y - cell.y) === 1).map(x => x.id);
  return `${holding === null ? "The robot is holding nothing" : `The robot is already holding ${holding}`} and is ${beside.length ? `next to ${beside.join(" and ")}` : "not next to any cube or dock"}.` +
    (holding === null ? "" : ` Do not pick up ${holding} again.`);
}

export type Exchange = Readonly<{ question: string; optionIds: readonly string[]; answer: string }>;
export type Message = Readonly<{ role: "system" | "user" | "assistant"; content: string }>;
export type ModelRequest = Readonly<{
  protocol: string; promptVersion: string; messages: readonly Message[];
  schema: object; grammar: string; maxOutputTokens: number; // the runtime is constrained by grammar
}>;
export type RequestInput = Readonly<{ observation: Observation; instruction: string; transcript: readonly Exchange[] }>;

const length = (s: string): number => [...s].length;

// Builds the complete model input from an explicit allowlist: generic rules,
// the permitted observation, the player's words and the visible transcript.
export function buildRequest(input: RequestInput): Readonly<{ ok: true; request: ModelRequest }> | Readonly<{ ok: false; error: string }> {
  const instruction = input.instruction.trim();
  if (instruction.length === 0) return { ok: false, error: "Write an instruction first." };
  if (length(instruction) > LIMITS.instruction) return { ok: false, error: `Instructions are limited to ${LIMITS.instruction} characters.` };
  if (input.transcript.length > LIMITS.rounds) return { ok: false, error: `Only ${LIMITS.rounds} question rounds are allowed.` };
  const messages: Message[] = [
    { role: "system", content: rulesFor(input.observation) },
    { role: "user", content: `Room state:\n${JSON.stringify(input.observation)}\n\n${statusLine(input.observation)}\n\nInstruction: ${instruction}` },
  ];
  for (const exchange of input.transcript) {
    const answer = exchange.answer.trim();
    if (answer.length === 0 || length(answer) > LIMITS.instruction) return { ok: false, error: "Each reply must be 1-1000 characters." };
    const asked: Reply = { kind: "clarify", question: exchange.question, optionIds: exchange.optionIds };
    messages.push({ role: "assistant", content: JSON.stringify(asked) }, { role: "user", content: `Answer: ${answer}` });
  }
  const schema = replySchema(input.observation);
  return { ok: true, request: {
    protocol: PROTOCOL_VERSION, promptVersion: PROMPT_VERSION, messages,
    schema, grammar: compactGrammar(schema), maxOutputTokens: LIMITS.outputTokens,
  } };
}
