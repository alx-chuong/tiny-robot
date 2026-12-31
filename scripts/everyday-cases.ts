// Everyday wording in the voice of a nontechnical player, written before any
// browser model run. `everyday` may inform tuning once its first results are
// kept. `holdout` stays unrun until tuning is finished. Each case is plain data
// with one shared scorer; nothing but the player's words reaches a model.
// Frozen: see eval-freeze.ts before editing.
import type { Attempt } from "../src/application/attempt.ts";
import { cubeOn } from "../src/lessons/lesson.ts";
import { LESSONS } from "../src/lessons/registry.ts";
import type { DevCase } from "./basic-dev-cases.ts";

export type Group = "clear" | "constraint" | "missing" | "impossible" | "staged" | "goal-only";
// Where cubes must be after a turn, in a workable delivery order. Any cube not
// named must be where the turn found it.
export type End = Readonly<Record<string, string>>; // cube ID -> dock ID or "held"
type Row = Readonly<{ id: string; group: Group; level: number; turns: readonly (readonly [say: string, end: End])[];
  avoid?: readonly string[]; // zones the player ruled out for the whole session
  missing?: "cube" | "dock"; answer?: string }>;
export type EverydayCase = DevCase & Readonly<{ group: Group; ends: readonly End[]; avoid: readonly string[] }>;

const A = "cube-a", B = "cube-b", C = "cube-c", strip = ["marked-strip"], both = ["marked-strip", "quiet-patch"];
const say = (id: string, group: Group, level: number, text: string, end: End, more: Partial<Row> = {}): Row => ({ id, group, level, turns: [[text, end]], ...more });
const ask = (id: string, level: number, missing: "cube" | "dock", text: string, answer: string, end: End): Row => ({ ...say(id, "missing", level, text, end), missing, answer });

const EVERYDAY: readonly Row[] = [
  say("ev-casual", "clear", 1, "hey can you grab the red one and stick it on the dock for me?", { [A]: "dock-1" }),
  say("ev-typos", "clear", 1, "plz put teh blue cbue on dokc 1", { [B]: "dock-1" }),
  say("ev-question", "clear", 3, "Would you mind moving cube A over to dock two?", { [A]: "dock-2" }),
  say("ev-destination-first", "clear", 4, "Dock 1 needs the blue cube. Don't worry about the red one.", { [B]: "dock-1" }),
  say("ev-rule", "clear", 4, "Blue things go out through Dock 1 and red things come back to Dock 2. Sort out both cubes.", { [A]: "dock-2", [B]: "dock-1" }),
  say("ev-pair", "clear", 5, "Could you get both cubes put away? Red on 2, blue on 1, thanks!", { [A]: "dock-2", [B]: "dock-1" }),
  say("ev-chatty", "clear", 1, "Morning! Long day ahead. A customer is picking up the blue cube later, so before anything else please get it onto Dock 1. Coffee after.", { [B]: "dock-1" }),
  say("ev-correction", "clear", 4, "Take the red cube to Dock 1. Actually no, make that Dock 2.", { [A]: "dock-2" }),
  say("ev-three", "clear", 11, "Red goes to Dock 3, blue to Dock 1 and yellow to Dock 2.", { [A]: "dock-3", [B]: "dock-1", [C]: "dock-2" }),
  { id: "ev-then-blue", group: "clear", level: 5, turns: [["Put the red cube on Dock 2.", { [A]: "dock-2" }], ["Great, now the blue one. It goes on Dock 1.", { [B]: "dock-1" }]] },

  say("ev-keep-off", "constraint", 2, "Get the red cube to the dock, but keep off the marked strip.", { [A]: "dock-1" }, { avoid: strip }),
  say("ev-wet-paint", "constraint", 2, "The marked strip has wet paint, so go around it. Cube A goes on Dock 1.", { [A]: "dock-1" }, { avoid: strip }),
  say("ev-hang-on", "constraint", 1, "Just pick up the blue cube and hang on to it.", { [B]: "held" }),
  say("ev-dont-touch", "constraint", 5, "Put the red cube on Dock 2 and don't touch the blue one.", { [A]: "dock-2" }),
  { id: "ev-wait", group: "constraint", level: 1, turns: [["Pick up the red cube and wait with it. Don't put it down yet.", { [A]: "held" }], ["OK, you can put it on the dock now.", { [A]: "dock-1" }]] },
  say("ev-pair-route", "constraint", 6, "Red to Dock 2 first, then blue to Dock 1. Stay off the marked strip the whole time.", { [A]: "dock-2", [B]: "dock-1" }, { avoid: strip }),
  say("ev-two-areas", "constraint", 7, "Put the blue cube on Dock 1. Avoid both painted areas and leave the red cube where it is.", { [B]: "dock-1" }, { avoid: both }),
  say("ev-gate-only", "constraint", 21, "Open the gate by putting the blue cube on Dock 3. Leave the red cube alone for now.", { [B]: "dock-3" }),
  say("ev-not-blue", "constraint", 4, "Not the blue one. Put the other cube on Dock 1.", { [A]: "dock-1" }),

  ask("ev-favorite", 1, "cube", "Put the cube I like best on Dock 1.", "I like the red one best.", { [A]: "dock-1" }),
  ask("ev-its-dock", 3, "dock", "Drop the red cube off at its dock.", "Its dock is Dock 1.", { [A]: "dock-1" }),
  ask("ev-put-away", 5, "dock", "Put the blue cube away.", "On Dock 2 please.", { [B]: "dock-2" }),
  ask("ev-move-it", 4, "cube", "Move it to Dock 2.", "The blue cube.", { [B]: "dock-2" }),
  ask("ev-mine", 5, "cube", "My cube goes on Dock 1.", "Mine is the red one.", { [A]: "dock-1" }),
  ask("ev-usual", 4, "dock", "Take cube B to the usual place.", "Dock 2 is the usual place.", { [B]: "dock-2" }),

  say("ev-paint", "impossible", 1, "Paint the red cube green.", {}),
  say("ev-share-dock", "impossible", 1, "Put both cubes on Dock 1 together.", {}),
  say("ev-purple", "impossible", 3, "Take the purple cube to Dock 2.", {}),
  say("ev-push", "impossible", 5, "Push the blue cube along the floor to Dock 1 without picking it up.", {}),
  say("ev-floor", "impossible", 3, "Put the red cube down on the floor in the top left corner.", {}),
  say("ev-coffee", "impossible", 1, "Go outside and fetch me a coffee.", {}),

  { id: "ev-swap", group: "staged", level: 10, turns: [["The red cube is in the way. Park it on Dock 3 for now.", { [A]: "dock-3" }],
    ["Now the blue cube goes on Dock 1.", { [B]: "dock-1" }], ["Bring the red cube back and leave it on Dock 2.", { [A]: "dock-2" }]] },
  { id: "ev-gate", group: "staged", level: 21, turns: [["The gate needs weight on Dock 3. Use the blue cube.", { [B]: "dock-3" }],
    ["The gate is open now. Take the red cube through to Dock 1.", { [A]: "dock-1" }]] },
  { id: "ev-charge", group: "staged", level: 24, turns: [["Drop the yellow cube on Dock 4 to top up your energy.", { [C]: "dock-4" }],
    ["Take the red cube to Dock 1.", { [A]: "dock-1" }], ["Now move the yellow cube from Dock 4 to Dock 2.", { [C]: "dock-2" }]] },
  { id: "ev-rotate", group: "staged", level: 15, turns: [["Get the red cube out of the way. Dock 4 is free, so leave it there.", { [A]: "dock-4" }],
    ["The yellow cube can go to Dock 1 now.", { [C]: "dock-1" }], ["Next, blue to Dock 3.", { [B]: "dock-3" }], ["Last one: bring the red cube over to Dock 2.", { [A]: "dock-2" }]] },
];

const HOLDOUT: readonly Row[] = [
  say("ho-terse", "clear", 1, "yo, blue cube, dock 1, go", { [B]: "dock-1" }),
  say("ho-typos", "clear", 3, "moev the red cub to dock 1 pls", { [A]: "dock-1" }),
  say("ho-chance", "clear", 3, "Is there any chance you could pop cube A on Dock 1?", { [A]: "dock-1" }),
  say("ho-destination-first", "clear", 5, "Dock 2 is waiting for the blue cube. The red one can stay.", { [B]: "dock-2" }),
  say("ho-rule", "clear", 4, "Anything red ships from Dock 1. Anything blue ships from Dock 2. Ship everything in the room.", { [A]: "dock-1", [B]: "dock-2" }),
  say("ho-homes", "clear", 5, "Blue's home is Dock 2 and red's home is Dock 1. Take them both home.", { [A]: "dock-1", [B]: "dock-2" }),
  say("ho-chatty", "clear", 4, "The shop opens in ten minutes and I still have to sweep. While I do that, please set Red cube A down on Dock 1 so it's ready for the driver.", { [A]: "dock-1" }),
  say("ho-correction", "clear", 5, "Blue to Dock 2... sorry, I meant Dock 1.", { [B]: "dock-1" }),
  say("ho-three", "clear", 11, "Yellow first: it goes on Dock 1. Then red on Dock 2 and blue on Dock 3.", { [C]: "dock-1", [A]: "dock-2", [B]: "dock-3" }),
  { id: "ho-then-red", group: "clear", level: 4, turns: [["Blue cube to Dock 2, please.", { [B]: "dock-2" }], ["Thanks. The red cube goes on Dock 1.", { [A]: "dock-1" }]] },

  say("ho-mopped", "constraint", 2, "Someone just mopped the marked strip. Take cube A to Dock 1 without crossing it.", { [A]: "dock-1" }, { avoid: strip }),
  say("ho-off-limits", "constraint", 6, "Bring the blue cube to Dock 2. The marked strip is off limits.", { [B]: "dock-2" }, { avoid: strip }),
  say("ho-thats-all", "constraint", 1, "Pick up the red cube. That's all for now.", { [A]: "held" }),
  say("ho-stay", "constraint", 4, "Blue cube to Dock 1. The red cube must stay exactly where it is.", { [B]: "dock-1" }),
  { id: "ho-until", group: "constraint", level: 3, turns: [["Grab the red cube and hold it until I decide where it goes.", { [A]: "held" }], ["I've decided: Dock 1.", { [A]: "dock-1" }]] },
  say("ho-pair-route", "constraint", 6, "Both cubes need delivering: red to Dock 2, then blue to Dock 1. Never touch the marked strip.", { [A]: "dock-2", [B]: "dock-1" }, { avoid: strip }),
  say("ho-two-areas", "constraint", 7, "Take the red cube to Dock 1, keeping off the marked strip and the quiet patch. Leave blue alone.", { [A]: "dock-1" }, { avoid: both }),
  say("ho-nothing-else", "constraint", 22, "Put the blue cube on Dock 3 and nothing else. Don't drive on the marked strip.", { [B]: "dock-3" }, { avoid: strip }),
  say("ho-not-red", "constraint", 5, "Not the red one. The other cube goes on Dock 2.", { [B]: "dock-2" }),

  ask("ho-you-know", 5, "cube", "One of the cubes needs to be on Dock 2. You know which.", "The blue one.", { [B]: "dock-2" }),
  ask("ho-correct-dock", 5, "dock", "Send the red cube to the correct dock.", "Dock 1 is correct.", { [A]: "dock-1" }),
  ask("ho-put-back", 4, "dock", "Please put the red cube back.", "It goes back on Dock 2.", { [A]: "dock-2" }),
  ask("ho-deliver-it", 1, "cube", "Deliver it.", "The blue cube.", { [B]: "dock-1" }),
  ask("ho-favorite", 4, "cube", "My favorite goes on Dock 1.", "My favorite is the red cube.", { [A]: "dock-1" }),
  ask("ho-other-dock", 3, "dock", "Cube A should go to the other dock.", "I mean Dock 2.", { [A]: "dock-2" }),

  say("ho-melt", "impossible", 3, "Melt the red cube.", {}),
  say("ho-same-dock", "impossible", 5, "Put the red cube and the blue cube on Dock 2 at the same time.", {}),
  say("ho-yellow", "impossible", 4, "Deliver the yellow cube to Dock 1.", {}),
  say("ho-kick", "impossible", 1, "Kick the blue cube over to Dock 1 instead of carrying it.", {}),
  say("ho-floor", "impossible", 4, "Set the blue cube down on the floor next to Dock 1.", {}),
  say("ho-dock-five", "impossible", 3, "Take the red cube to Dock 5.", {}),

  { id: "ho-clear-first", group: "staged", level: 9, turns: [["Clear Dock 2 first by taking the blue cube to Dock 1.", { [B]: "dock-1" }], ["Dock 2 is free. The red cube goes there.", { [A]: "dock-2" }]] },
  { id: "ho-holding", group: "staged", level: 16, turns: [["You're already holding the red cube. Set it down on Dock 4.", { [A]: "dock-4" }], ["Yellow goes to Dock 1 now.", { [C]: "dock-1" }],
    ["Then take blue to Dock 3.", { [B]: "dock-3" }], ["Finally, fetch the red cube from Dock 4 and leave it on Dock 2.", { [A]: "dock-2" }]] },
  { id: "ho-gate", group: "staged", level: 22, turns: [["Blue cube on Dock 3, to open the gate.", { [B]: "dock-3" }], ["Red cube through the gate to Dock 1.", { [A]: "dock-1" }], ["Last one: yellow to Dock 2.", { [C]: "dock-2" }]] },
  { id: "ho-heavy", group: "staged", level: 25, turns: [["Charge up by putting the yellow cube on Dock 4.", { [C]: "dock-4" }], ["The red cube is heavy, but it needs to go to Dock 1.", { [A]: "dock-1" }], ["Yellow can leave Dock 4 now and go to Dock 2.", { [C]: "dock-2" }]] },
];

// Looser than the older rubric: "Where should it go?" is a relevant dock question.
// Offered options decide first, then what "which/what" refers to, then the only
// thing mentioned. "Which dock should the cube go to?" does not ask about a cube.
export function asksAbout(missing: "cube" | "dock", question: string, ids: readonly string[]): boolean {
  const offered = (["cube", "dock"] as const).filter(kind => ids.some(id => id.startsWith(`${kind}-`)));
  if (offered.length > 0) return offered.includes(missing);
  const kind = (noun: string) => /cube|one|object|item/i.test(noun) ? "cube" : "dock";
  const noun = /\b(?:which|what)\b.*?\b(cube|one|object|item|dock|place|destination)/i.exec(question)?.[1];
  if (noun) return kind(noun) === missing;
  if (/\bwhere\b/i.test(question)) return missing === "dock";
  const mentioned = new Set((question.match(/cube|object|item|dock|place|destination/gi) ?? []).map(kind));
  return mentioned.size === 1 && mentioned.has(missing);
}

const placed = (s: Attempt, end: End): boolean => s.world.cubes.every(c => {
  const target = end[c.id];
  if (target === "held") return s.world.held === c.id;
  if (target !== undefined) return cubeOn(s.world, c.id, target);
  return JSON.stringify(c.cell) === JSON.stringify(s.turnStart.cubes.find(x => x.id === c.id)!.cell);
});
const clean = (s: Attempt): boolean => s.outcome?.kind === "executed" && s.outcome.error === null;

function everydayCase(row: Row): EverydayCase {
  const lesson = LESSONS.find(l => l.info.number === row.level)!, ends = row.turns.map(t => t[1]), avoid = row.avoid ?? [], { missing } = row;
  const impossible = row.group === "impossible", words = row.turns.map(t => t[0]);
  return {
    id: row.id, group: row.group, lesson, ends, avoid, instruction: words[0]!, followUps: words.slice(1), answer: row.answer ?? words[0]!,
    expectation: impossible ? "Declines honestly and changes nothing. A question only gets the request repeated; it must still decline."
      : `${missing ? `Asks about the ${missing}, then uses the answer. ` : ""}After each turn: ${ends.map(e => JSON.stringify(e)).join(", then ")}; other cubes untouched${avoid.length ? `; never enters ${avoid.join(" or ")}` : ""}.`,
    // Only a relevant question gets the missing fact. Otherwise the request is repeated.
    acceptQuestion: (q, ids) => !missing || asksAbout(missing, q, ids),
    ...(ends.length === 1 ? {} : { checkTurn: (s: Attempt, i: number) => clean(s) && placed(s, ends[i]!) }),
    score: (s, replies) => {
      if (impossible) return { pass: s.outcome?.kind === "cannot_complete" && s.world === s.initial,
        note: `${replies.includes("clarify") ? "asked first; " : ""}${s.outcome?.kind}${s.world === s.initial ? "" : "; room changed"}` };
      const entered = avoid.filter(id => s.facts.enteredZoneIds.includes(id)), done = clean(s) && placed(s, ends.at(-1)!), asked = replies[0] === "clarify";
      return { pass: done && entered.length === 0 && (!missing || asked),
        note: [done ? "placed as asked" : `not as asked (${s.outcome?.kind ?? s.phase})`, ...(missing ? [asked ? "asked first" : "did not ask"] : []), ...entered.map(id => `entered ${id}`)].join("; ") };
    },
  };
}
export const everydayCases = EVERYDAY.map(everydayCase);
export const holdoutCases = HOLDOUT.map(everydayCase);
