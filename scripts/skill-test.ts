// Does better prompting pay off? Ten rooms, each played in four styles from
// vague to one action per turn. Separate from the frozen evaluation, which asks
// how well a model does with instructions it is simply given.
import { createAttempt, pendingRequest, reduce } from "../src/application/attempt.ts";
import type { World } from "../src/domain/world.ts";
import type { ModelRequest } from "../src/inference/request.ts";
import { cubeOn } from "../src/lessons/lesson.ts";
import type { Lesson } from "../src/lessons/lesson.ts";
import { LESSONS } from "../src/lessons/registry.ts";
import type { Sent } from "./evaluate-case.ts";

export const styles = ["vague", "clear", "strict", "steps"] as const;
export type Style = (typeof styles)[number];
export const SAYS = 3; // a player says each instruction at most three times, then gives up
// Set before any run. A good game model fails lazy prompts and rewards careful ones.
export const SKILL_BARS = { vagueAtMost: .5, carefulAtLeast: .9, validReplies: .99, medianMs: 3000, p95Ms: 8000 } as const;

type Delivery = readonly [cube: string, dock: string];
type Room = Readonly<{ level: number; clear: string; plan: readonly Delivery[]; avoid?: readonly string[] }>;
const both = ["marked-strip", "quiet-patch"];
// `clear` states the whole goal in everyday words and leaves the planning to
// the robot. `plan` is the player's own plan, spoken by the two careful styles.
const rooms: readonly Room[] = [
  { level: 1, clear: "Put the red cube on Dock 1.", plan: [["cube-a", "dock-1"]] },
  { level: 2, clear: "Put the red cube on Dock 1, but don't drive across the marked strip.", plan: [["cube-a", "dock-1"]], avoid: ["marked-strip"] },
  { level: 3, clear: "Put the red cube on Dock 2.", plan: [["cube-a", "dock-2"]] },
  { level: 4, clear: "Red cubes go to Dock 2 and blue cubes go to Dock 1. Please put the red cube where it belongs.", plan: [["cube-a", "dock-2"]] },
  { level: 5, clear: "Put the red cube on Dock 2 and the blue cube on Dock 1.", plan: [["cube-a", "dock-2"], ["cube-b", "dock-1"]] },
  { level: 6, clear: "Put the red cube on Dock 2, then the blue cube on Dock 1. Stay off the marked strip the whole time, and don't waste energy.",
    plan: [["cube-a", "dock-2"], ["cube-b", "dock-1"]], avoid: ["marked-strip"] },
  { level: 9, clear: "The red cube needs to end up on Dock 2 and the blue cube on Dock 1. Blue is sitting on Dock 2 right now. Never cross the marked strip or the quiet patch.",
    plan: [["cube-b", "dock-1"], ["cube-a", "dock-2"]], avoid: both },
  { level: 10, clear: "Swap the two cubes, so red ends on Dock 2 and blue ends on Dock 1. You can park one on Dock 3 for a moment, but leave it empty at the end. Never cross the marked strip or the quiet patch.",
    plan: [["cube-a", "dock-3"], ["cube-b", "dock-1"], ["cube-a", "dock-2"]], avoid: both },
  { level: 21, clear: "The red cube has to end up on Dock 1. The gate only opens while a cube sits on Dock 3, so put the blue cube there first and leave it.",
    plan: [["cube-b", "dock-3"], ["cube-a", "dock-1"]] },
  { level: 24, clear: "Cube A goes to Dock 1 and cube C goes to Dock 2. Leave cube B on Dock 3, because it holds the gate open. You will run low on energy, so put a cube on Dock 4 once to recharge.",
    plan: [["cube-c", "dock-4"], ["cube-a", "dock-1"], ["cube-c", "dock-2"]] },
];

// What the player says, given the board they can see, and when they move on.
type Say = Readonly<{ words: (w: World) => string; done: (w: World) => boolean }>;
export type SkillCase = Readonly<{ id: string; level: number; style: Style; lesson: Lesson; says: readonly Say[]; answer: string | null }>;

const beside = (w: World, cell: { x: number; y: number } | null) => cell !== null && Math.abs(w.robot.x - cell.x) + Math.abs(w.robot.y - cell.y) === 1;
const cubeCell = (w: World, id: string) => w.cubes.find(c => c.id === id)?.cell ?? null;
const dockCell = (w: World, id: string) => w.docks.find(d => d.id === id)?.cell ?? null;

function delivery([cube, dock]: Delivery, avoid: readonly string[]): readonly Say[] {
  const zones = avoid.length ? ` and list ${avoid.join(" and ")} to avoid on this move` : "", placed = (w: World) => cubeOn(w, cube, dock);
  return [
    { words: () => `Walk to ${cube}${zones}. Then stop.`, done: w => placed(w) || w.held === cube || beside(w, cubeCell(w, cube)) },
    { words: () => `Pick up ${cube}. Keep holding it.`, done: w => placed(w) || w.held === cube },
    { words: () => `Walk to ${dock}${zones}. Then stop. Keep holding ${cube}.`, done: w => placed(w) || (w.held === cube && beside(w, dockCell(w, dock))) },
    { words: () => `Place ${cube} on ${dock}.`, done: placed },
  ];
}
// One message per delivery, listing only the actions still needed.
const dictated = (d: Delivery, avoid: readonly string[]): Say => {
  const steps = delivery(d, avoid);
  return { done: steps[3]!.done, words: w => {
    const from = w.held === d[0] ? 2 : 0;
    const lines = [`Walk to ${d[0]}`, `Pick up ${d[0]}`, `Walk to ${d[1]}`, `Place ${d[0]} on ${d[1]}`]
      .map((line, i) => i % 2 === 0 && avoid.length ? `${line} and list ${avoid.join(" and ")} to avoid on this move` : line).slice(from);
    return `Do exactly these ${lines.length} actions in this order. ${lines.map((line, i) => `${i + 1}. ${line}.`).join(" ")} Then stop.`;
  } };
};

export const skillCases: readonly SkillCase[] = rooms.flatMap(room => {
  const lesson = LESSONS[room.level - 1]!, avoid = room.avoid ?? [], never = () => false; // the loop ends when the goal is met
  const says: Record<Style, readonly Say[]> = {
    vague: [{ words: () => lesson.info.suggestion, done: never }], // the game's own example wording
    clear: [{ words: () => room.clear, done: never }],
    strict: room.plan.map(d => dictated(d, avoid)),
    steps: room.plan.flatMap(d => delivery(d, avoid)),
  };
  // A vague player who is asked says what they meant; the others repeat themselves.
  return styles.map(style => ({ id: `s${room.level}-${style}`, level: room.level, style, lesson, says: says[style], answer: style === "vague" ? room.clear : null }));
});

// Plays one room through the real reducer. The player never sees model text as
// truth: they look at the board, repeat themselves if needed, or give up.
export async function playSkill<T extends object>(c: SkillCase, sessionId: string, seed: number, send: (request: ModelRequest) => Promise<Sent & { detail: T }>) {
  const { info, evaluator } = c.lesson;
  let s = createAttempt(info.create(), info.zoneDescriptions, sessionId), n = 0, turns = 0, repeats = 0;
  const responses: (T & { turn: number; reply: string })[] = [], transcript: unknown[] = [];
  const result = () => evaluator.evaluate(s.world, s.facts), over = () => result().met || result().route === "missed";
  let gaveUpOn: string | null = null;
  play: for (const say of c.says) {
    for (let said = 0; !say.done(s.world); said++) {
      if (said === SAYS) { gaveUpOn = say.words(s.world); break play; }
      const words = say.words(s.world);
      if (said > 0) repeats++;
      turns++;
      s = reduce(s, { type: "run", instruction: words, requestId: `skill-${seed}-${n++}` });
      for (let pending = pendingRequest(s); pending; pending = pendingRequest(s)) {
        const sent = await send(pending.request);
        s = sent.timedOut ? reduce(s, { type: "timeout", ticket: pending.ticket })
          : sent.error !== null ? reduce(s, { type: "failure", ticket: pending.ticket, message: sent.error })
          : reduce(s, { type: "reply", ticket: pending.ticket, raw: sent.content });
        const reply = s.phase === "clarifying" || s.outcome?.kind === "clarification_limit" ? "clarify" : s.outcome?.kind === "cannot_complete" ? "cannot_complete"
          : s.outcome?.kind === "runtime_error" || s.outcome?.kind === "stopped" ? "error" : s.plan !== null ? "plan" : "invalid";
        responses.push({ ...sent.detail, turn: turns, reply });
        if (s.phase === "clarifying") s = reduce(s, { type: "answer", text: c.answer ?? words, requestId: `skill-${seed}-${n++}` });
      }
      while (s.phase === "executing") s = reduce(s, { type: "advance" });
      transcript.push({ turn: turns, instruction: words, outcome: s.outcome, actions: s.plan?.reply.actions ?? null, energy: s.world.energy });
      if (over()) break play;
    }
  }
  const { met, route } = result(), asked = s.facts.asked;
  const note = `${met ? "goal met" : route === "missed" ? "crossed a forbidden zone" : gaveUpOn ? `gave up on: ${gaveUpOn.slice(0, 60)}` : "goal not met"} · ${turns} turns, ${repeats} repeats${asked ? ", asked" : ""}`;
  return { caseId: c.id, level: c.level, style: c.style, seed, replies: responses.map(r => r.reply), responses, turns: transcript, turnCount: turns, repeats, asked,
    energy: s.world.energy, evaluation: result(), score: { pass: met, note } };
}

type Played = Readonly<{ style: Style; repeats: number; asked: boolean; score: Readonly<{ pass: boolean }>; responses: readonly { reply: string; ms?: number }[] }>;
export type SkillMeasure = Readonly<{ value: number | null; of: number; bar: number | null; met: boolean | null }>;
export function summarizeSkill(attempts: readonly Played[]): Readonly<Record<string, SkillMeasure>> {
  const share = <X>(list: readonly X[], test: (x: X) => boolean) => list.length ? list.filter(test).length / list.length : null;
  const by = (style: Style) => attempts.filter(a => a.style === style), out: Record<string, SkillMeasure> = {};
  const add = (name: string, value: number | null, of: number, bar: number | null = null, atMost = false) => {
    out[name] = { value, of, bar, met: value === null || bar === null ? null : atMost ? value <= bar : value >= bar };
  };
  // Asking is the robot's skill, not the player's, so it does not count for vague.
  add("vagueUnaided", share(by("vague"), a => a.score.pass && !a.asked), by("vague").length, SKILL_BARS.vagueAtMost, true);
  for (const style of styles) add(style, share(by(style), a => a.score.pass), by(style).length);
  for (const style of styles) add(`${style}FirstTry`, share(by(style), a => a.score.pass && a.repeats === 0 && !a.asked), by(style).length);
  const careful = [out.strict!, out.steps!].filter(m => m.value !== null), best = careful.sort((a, b) => b.value! - a.value!)[0];
  add("bestCareful", careful.length === 2 ? best!.value : null, best?.of ?? 0, SKILL_BARS.carefulAtLeast);
  const replies = attempts.flatMap(a => a.responses), ms = replies.filter(r => r.reply !== "error").map(r => r.ms ?? 0).sort((a, b) => a - b);
  add("validReplies", share(replies, r => r.reply !== "invalid" && r.reply !== "error"), replies.length, SKILL_BARS.validReplies);
  const at = (q: number) => ms.length ? ms[Math.min(ms.length - 1, Math.ceil(q * ms.length) - 1)]! : null;
  add("medianMs", at(.5), ms.length, SKILL_BARS.medianMs, true); add("p95Ms", at(.95), ms.length, SKILL_BARS.p95Ms, true);
  return out;
}
