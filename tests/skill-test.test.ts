import { describe, expect, it } from "vitest";
import type { Action } from "../src/domain/world.ts";
import type { ModelRequest } from "../src/inference/request.ts";
import { skillStatus } from "../scripts/eval-freeze.ts";
import { suites } from "../scripts/eval-suite.ts";
import { playSkill, SAYS, skillCases, styles, summarizeSkill } from "../scripts/skill-test.ts";

// Authored replies only: these check the test, not a model.
const plan = (...actions: Action[]) => JSON.stringify({ kind: "plan", interpretation: "Scripted.", actions });
const words = (r: ModelRequest) => r.messages.filter(m => m.role === "user").map(m => m.content).filter(m => m.includes("Instruction: ")).at(-1)!.split("Instruction: ")[1]!;
const zones = (line: string) => /and list (.+) to avoid/.exec(line)?.[1]!.split(" and ") ?? [];
// Does literally what a careful instruction says.
const literal = (text: string): string => plan(...text.split(/(?<!-)\d\. |(?<=\.) /).flatMap((line): Action[] => {
  const walk = /^Walk to ([\w-]+)/.exec(line), pick = /^Pick up ([\w-]+)/.exec(line), place = /^Place [\w-]+ on ([\w-]+)/.exec(line);
  return walk ? [{ kind: "move_to", targetId: walk[1]!, avoidZoneIds: zones(line) }] : pick ? [{ kind: "pick_up", objectId: pick[1]! }] : place ? [{ kind: "place", destinationId: place[1]! }] : [];
}));
const sender = (reply: (r: ModelRequest, n: number) => string) => { let n = 0; return async (r: ModelRequest) => ({ content: reply(r, n++), error: null, timedOut: false, detail: { ms: 10 } }); };
const find = (id: string) => skillCases.find(c => c.id === id)!;

describe("skill test", () => {
  it("is unchanged since it was frozen", () => { expect(skillStatus().changed).toEqual([]); });
  it("plays every room in every style, and reuses no holdout wording", () => {
    expect(skillCases).toHaveLength(40); expect(new Set(skillCases.map(c => c.id)).size).toBe(40);
    for (const level of new Set(skillCases.map(c => c.level))) expect(skillCases.filter(c => c.level === level).map(c => c.style)).toEqual([...styles]);
    const holdout = new Set(suites.holdout.flatMap(c => [c.instruction, ...(c.followUps ?? [])]));
    expect(skillCases.flatMap(c => c.says.map(s => s.words(c.lesson.info.create()))).filter(w => holdout.has(w))).toEqual([]);
  });
  it.each(skillCases.filter(c => c.style === "strict" || c.style === "steps").map(c => [c.id, c] as const))("%s succeeds first time for a robot that does exactly what it is told", async (_id, c) => {
    const r = await playSkill(c, "s", 1, sender(q => literal(words(q))));
    expect(r.score).toMatchObject({ pass: true }); expect(r.repeats).toBe(0);
  });
  it.each(skillCases.map(c => [c.id, c] as const))("%s fails for a robot that does nothing, within the turn limit", async (_id, c) => {
    const r = await playSkill(c, "s", 1, sender(() => JSON.stringify({ kind: "cannot_complete", reason: "No." })));
    expect(r.score.pass).toBe(false); expect(r.turnCount).toBe(SAYS);
  });
  it("lets a clear goal be met by a good planner", async () => {
    const r = await playSkill(find("s21-clear"), "s", 1, sender(() => plan(...["cube-b dock-3", "cube-a dock-1"].flatMap((d): Action[] => { const [cube, dock] = d.split(" ") as [string, string]; return [
      { kind: "move_to", targetId: cube, avoidZoneIds: [] }, { kind: "pick_up", objectId: cube }, { kind: "move_to", targetId: dock, avoidZoneIds: [] }, { kind: "place", destinationId: dock }]; }))));
    expect(r.score.pass).toBe(true); expect(r.turnCount).toBe(1);
  });
  it("repeats a failed instruction, counts it, and skips what is already done", async () => {
    const r = await playSkill(find("s1-steps"), "s", 1, sender((q, n) => n === 0 ? plan({ kind: "place", destinationId: "dock-1" }) : literal(words(q))));
    expect(r.score.pass).toBe(true); expect([r.turnCount, r.repeats]).toEqual([5, 1]);
    const eager = await playSkill(find("s1-steps"), "s", 1, sender((_q, n) => n === 0 ? plan({ kind: "move_to", targetId: "cube-a", avoidZoneIds: [] }, { kind: "pick_up", objectId: "cube-a" }) : literal(words(_q))));
    expect(eager.turnCount).toBe(3);
  });
  it("shortens a dictated delivery when the cube is already held", async () => {
    const said: string[] = [];
    await playSkill(find("s1-strict"), "s", 1, sender((q, n) => { said.push(words(q)); return n === 0 ? plan({ kind: "move_to", targetId: "cube-a", avoidZoneIds: [] }, { kind: "pick_up", objectId: "cube-a" }) : literal(words(q)); }));
    expect(said[0]).toContain("these 4 actions"); expect(said[1]).toBe("Do exactly these 2 actions in this order. 1. Walk to dock-1. 2. Place cube-a on dock-1. Then stop.");
  });
  it("stops at once when a forbidden zone was crossed", async () => {
    const r = await playSkill(find("s2-strict"), "s", 1, sender(q => literal(words(q).replaceAll(" and list marked-strip to avoid on this move", ""))));
    expect(r.score).toEqual({ pass: false, note: "crossed a forbidden zone · 1 turns, 0 repeats" });
  });
  it("does not credit a vague prompt when the robot had to ask", async () => {
    const r = await playSkill(find("s3-vague"), "s", 1, sender((_q, n) => n === 0 ? JSON.stringify({ kind: "clarify", question: "Which dock?", optionIds: ["dock-1", "dock-2"] })
      : literal("1. Walk to cube-a. 2. Pick up cube-a. 3. Walk to dock-2. 4. Place cube-a on dock-2.")));
    expect(r.score.pass).toBe(true); expect(r.asked).toBe(true);
    const m = summarizeSkill([r]); expect(m.vague!.value).toBe(1); expect(m.vagueUnaided).toMatchObject({ value: 0, met: true }); expect(m.bestCareful!.value).toBeNull();
  });
});
