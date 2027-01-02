import type { Observation } from "../lessons/observation.ts";
import { compactGrammar, LIMITS, PROTOCOL_VERSION, replySchema } from "./contract.ts";
import type { Reply } from "./contract.ts";

// Stored with turns so replay/comparison can identify the request contract.
export const PROMPT_VERSION = "p8-room-rules-1";

// Generic behavior rules shared by every lesson. No lesson goal or answer.
export const RULES = `You control a small robot in a square grid room. You receive the room state and a person's instruction. Reply with exactly one JSON object.

Coordinates start at 0. x increases east and y increases south. Adjacent means one cell north, west, east or south. The robot walks one cell at a time in those four directions. It cannot enter walls or cells occupied by cubes. It can hold one cube. A held cube has no cell and cannot be a movement or pickup target. The robot cannot stack, push or throw cubes.

Available actions:
- ["move_to", targetId, avoidZoneIds]: walk to a free cell adjacent to a cube or dock without changing what the robot holds. If already adjacent, this costs zero steps and zero energy.
- ["pick_up", objectId]: with an empty hand, take an adjacent cube.
- ["place", destinationId]: put the held cube on an adjacent empty dock.
Pickup and placement each cost 1 energy and neither requires a preceding move_to. Walking costs 1 energy per step, or 2 while carrying a cube with moveCost 2. Each action starts where the previous one ended. An error stops the plan. Steps completed before energy runs out still count.

The game chooses a shortest legal route. Equally near approach cells are ranked by lowest row, then lowest column. For paths to the same cell, breadth-first search explores north, west, east, south in that order.
avoidZoneIds lists distinct zone IDs whose cells this walk cannot enter. [] means no exclusions. Apply a zone restriction only on the walks covered by the instruction, whether that means one leg or the entire plan.

Reply with one of:
- {"kind":"plan","interpretation":"...","actions":[...]} when you can do what was asked. A plan contains 1 to ${LIMITS.actions} actions. Only include actions the person requested or those needed for the requested outcome. Respect any stated stopping point.
- {"kind":"clarify","question":"...","optionIds":[...]} when information you need is missing, including when the instruction could mean more than one cube or dock. Ask instead of guessing. Ask one short question. optionIds may list up to ${LIMITS.options} distinct visible IDs the person could choose from, or be empty.
- {"kind":"cannot_complete","reason":"..."} when the request needs something the robot cannot do or that is not in the room. An explicitly named absent target is unavailable, not ambiguous: do not ask to substitute a different target unless the person already permitted an available alternative.
Use only IDs from the room state. Even if the person mentions IDs in a different order, avoidZoneIds follows the zones array order and optionIds follows cubes, docks, zones, then gates in their respective array order.
Each text field must be nonblank and at most ${LIMITS.text} characters.`;

// Visible equipment semantics only, never a level's assignments or solution.
export const MECHANIC_RULES = `

Equipment, when present in the room state:
- A gate is open if latch and latched are both true or cubes occupy plateId and every dock in requires (if any). Otherwise it blocks movement. On a latch gate, powering all its plates together sets latched to true until reset. Pickup cannot close a gate on the robot in its doorway.
- When a cube lands on a dock with charge.uses remaining, placement first costs 1 energy, then adds charge.amount energy and consumes one use. Walking there does not recharge.`;
export const PUZZLE_RULES = `

Additional equipment, when present:
- A dock's accepts list restricts placement only. A cube already there can be picked up even if unlisted. Rejected placements cost no energy.
- Placing on a transferTo sender sends the cube directly to the named receiver for the usual 1 energy. Both docks must be empty and accept the cube. The robot stays beside the sender. The receiver's charger or plate can activate on arrival. Transfers do not chain.
- A directional tile restricts entry to its indicated direction. Leaving is unrestricted.`;
export const rulesFor = (o: Observation): string => RULES +
  ((o.gates?.length ?? 0) > 0 || o.docks.some(d => d.charge) ? MECHANIC_RULES : "") +
  (o.docks.some(d => d.accepts || d.transferTo) || o.lanes?.length ? PUZZLE_RULES : "");

// Restate only public holding and adjacency facts.
export function statusLine(o: Observation): string {
  const { cell, holding } = o.robot;
  const beside = [...o.cubes, ...o.docks].filter(x => x.cell !== null && Math.abs(x.cell.x - cell.x) + Math.abs(x.cell.y - cell.y) === 1).map(x => x.id);
  return `${holding === null ? "The robot is holding nothing" : `The robot is holding ${holding}`} and is ${beside.length ? `next to ${beside.join(" and ")}` : "not next to any cube or dock"}.`;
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
