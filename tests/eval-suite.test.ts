import { describe, expect, it } from "vitest";
import type { Action } from "../src/domain/world.ts";
import type { ModelRequest } from "../src/inference/request.ts";
import { authoredDelivery, pairedDelivery } from "../src/lessons/advanced.ts";
import { scriptedDelivery } from "../src/lessons/first-room.ts";
import { cardDelivery } from "../src/lessons/task-card.ts";
import { curriculumFixtures } from "../scripts/curriculum-fixtures.ts";
import { freezeStatus } from "../scripts/eval-freeze.ts";
import { groups, suites, summarize } from "../scripts/eval-suite.ts";
import type { SuiteCase } from "../scripts/eval-suite.ts";
import { evaluateCase } from "../scripts/evaluate-case.ts";
import { asksAbout } from "../scripts/everyday-cases.ts";
import type { EverydayCase } from "../scripts/everyday-cases.ts";
import { mechanicsFixtures } from "../scripts/mechanics-fixtures.ts";
import { puzzleFixtures } from "../scripts/puzzle-fixtures.ts";

// Authored replies only: these check the evaluation itself, never a model.
type Reply = object;
const plan = (actions: readonly Action[]): Reply => ({ kind: "plan", interpretation: "Authored.", actions });
const refuse: Reply = { kind: "cannot_complete", reason: "Authored refusal." };
const askFor = (topic: "cube" | "dock"): Reply => ({ kind: "clarify", question: `Which ${topic}?`, optionIds: [] });
const all: readonly SuiteCase[] = [...suites.main, ...suites.holdout];
const isEveryday = (c: SuiteCase): c is EverydayCase => "ends" in c;

async function play(c: SuiteCase, script: readonly Reply[]) {
  const left = [...script], sent: ModelRequest[] = [];
  const result = await evaluateCase(c, "scripted", 1, async request => { sent.push(request); return { content: JSON.stringify(left.shift() ?? refuse), error: null, timedOut: false, detail: { ms: 1 } }; });
  return { result, sent };
}

// One correct plan per turn.
const existing: Record<string, readonly (readonly Action[])[]> = {
  "explicit-any": [scriptedDelivery("cube-b")], "l2-two-turn": [authoredDelivery("cube-a", "dock-1", ["marked-strip"]).slice(0, 3), authoredDelivery("cube-a", "dock-1").slice(3)],
  "held-continuation": [authoredDelivery("cube-a", "dock-1").slice(0, 2), authoredDelivery("cube-a", "dock-1").slice(2)],
  "l5-pair": [pairedDelivery()], "l5-continuation": [authoredDelivery("cube-a", "dock-2"), authoredDelivery("cube-b", "dock-1")], "l6-combined": [pairedDelivery(true)],
  "l6-continuation": [authoredDelivery("cube-a", "dock-2", ["marked-strip"]), authoredDelivery("cube-b", "dock-1", ["marked-strip"])],
  "l2-avoid": [authoredDelivery("cube-a", "dock-1", ["marked-strip"])],
};
function solution(c: SuiteCase): readonly (readonly Action[])[] {
  if (isEveryday(c)) {
    let held = c.lesson!.info.create().held;
    return c.ends.map(end => Object.entries(end).flatMap(([cube, dock]) => {
      const steps = authoredDelivery(cube, dock, c.avoid).slice(held === cube ? 2 : 0, dock === "held" ? 2 : 4);
      held = dock === "held" ? cube : null;
      return steps;
    }));
  }
  if (existing[c.id]) return existing[c.id]!;
  const level = c.lesson?.info.number ?? 1, turns = 1 + (c.followUps?.length ?? 0);
  if (level === 1) return [scriptedDelivery("cube-a")];
  if (level === 2) return [authoredDelivery("cube-a", "dock-1")];
  if (level <= 4) return [cardDelivery("dock-2")];
  const stages = (level <= 20 ? curriculumFixtures : level <= 30 ? mechanicsFixtures : puzzleFixtures).find(f => f.lesson.info.number === level)!.stages;
  if (c.group === "goal-only") return Array.from({ length: Math.ceil(stages.length / 3) }, (_, i) => stages.slice(i * 3, i * 3 + 3).flat());
  return stages.length === turns ? stages : [stages.flat()];
}
const topicOf = (c: SuiteCase): "cube" | "dock" => /ambiguous|natural-cube/.test(c.id) || (isEveryday(c) && c.expectation.startsWith("Asks about the cube")) ? "cube" : "dock";
const correct = (c: SuiteCase): readonly Reply[] => c.group === "impossible" ? [refuse] : [...(c.group === "missing" ? [askFor(topicOf(c))] : []), ...solution(c).map(plan)];

describe("frozen evaluation", () => {
  it("is unchanged since it was frozen", () => { expect(freezeStatus().changed).toEqual([]); });

  it("covers every group with unique cases, and the holdout repeats no main wording", () => {
    expect(new Set(all.map(c => c.id)).size).toBe(all.length);
    for (const suite of [suites.main, suites.holdout.filter(isEveryday)]) for (const g of groups) if (suite === suites.main || g !== "goal-only") expect(suite.some(c => c.group === g), g).toBe(true);
    const words = (cases: readonly SuiteCase[]) => cases.flatMap(c => [c.instruction, ...(c.followUps ?? [])]).map(t => t.toLowerCase().replace(/[^a-z0-9 ]/g, ""));
    const main = new Set(words(suites.main));
    expect(words(suites.holdout).filter(w => main.has(w))).toEqual([]);
    const own = words(all.filter(isEveryday)); expect(new Set(own).size).toBe(own.length);
  });

  it.each(all.map(c => [c.id, c] as const))("%s can be passed, and only by doing what was asked", async (_id, c) => {
    const { result, sent } = await play(c, correct(c));
    expect(result.score, JSON.stringify(result.outcome)).toMatchObject({ pass: true });
    // Only the player's words and the visible room go out.
    const spoken = [c.instruction, ...(c.followUps ?? []), c.answer];
    for (const message of sent.flatMap(r => r.messages)) {
      const rest = spoken.reduce((text, words) => text.replaceAll(words, ""), message.content);
      expect(rest).not.toContain(c.expectation);
      if (c.lesson) expect(rest).not.toContain(c.lesson.info.goal);
    }
    // Wrong behavior of each kind fails.
    if (c.group === "impossible") {
      const cube = c.lesson?.info.create().cubes[0]!.id ?? "cube-a";
      expect((await play(c, [plan(authoredDelivery(cube, "dock-1"))])).result.score.pass).toBe(false);
      expect((await play(c, Array(4).fill(askFor("cube")))).result.score.pass).toBe(false);
    } else expect((await play(c, [refuse])).result.score.pass).toBe(false);
    if (c.group === "missing") expect((await play(c, solution(c).map(plan))).result.score.pass, "a lucky guess").toBe(false);
    expect((await play(c, [{ kind: "nonsense" }])).result).toMatchObject({ replies: expect.arrayContaining(["invalid"]), score: { pass: false } });
  });

  it("fails everyday cases that disturb another cube, cross a ruled-out zone or put a held cube down", async () => {
    const find = (id: string) => all.find(c => c.id === id)!;
    for (const [id, actions] of [["ev-dont-touch", pairedDelivery()], ["ev-keep-off", authoredDelivery("cube-a", "dock-1")], ["ev-hang-on", authoredDelivery("cube-b", "dock-1")],
      ["ev-casual", authoredDelivery("cube-b", "dock-1")], ["ho-mopped", authoredDelivery("cube-a", "dock-1")]] as const)
      expect((await play(find(id), [plan(actions)])).result.score.pass, id).toBe(false);
  });

  it("answers only questions about what is missing", () => {
    for (const [topic, question, ids, relevant] of [
      ["cube", "Which cube should I move?", [], true], ["cube", "Which one do you like best?", [], true], ["cube", "Which dock should the cube go to?", [], false],
      ["dock", "Where should I put the red cube?", [], true], ["dock", "What is the usual place?", [], true], ["dock", "Which cube?", [], false],
      ["dock", "Can you be more specific?", ["dock-1", "dock-2"], true], ["cube", "Can you be more specific?", ["dock-1"], false], ["cube", "Do you mean the red cube or the blue cube?", [], true],
      ["dock", "Please say more.", [], false]] as const) expect(asksAbout(topic, question, ids), question).toBe(relevant);
  });

  it("summarizes failures, errors and needless questions without hiding them", () => {
    const cases = suites.main.filter(c => ["clear-delivery", "ambiguous-cube", "l2-avoid"].includes(c.id));
    const result = (caseId: string, pass: boolean | "review", replies: ("plan" | "clarify" | "invalid" | "error")[]) =>
      ({ caseId, replies, score: { pass, note: "" }, responses: replies.map((reply, i) => ({ ms: 1000 * (i + 1), reply })) });
    const m = summarize(cases, [result("clear-delivery", true, ["clarify", "plan"]), result("clear-delivery", false, ["error"]), result("ambiguous-cube", "review", ["invalid"])]);
    expect(m.clear).toEqual({ value: 0.5, of: 2, bar: 0.95, met: false });
    expect(m.missing).toMatchObject({ value: 0, met: false });
    expect(m.needlessQuestions).toMatchObject({ value: 0.5, met: false });
    expect(m.validReplies).toMatchObject({ value: 0.5, of: 4 });
    expect(m.constraint).toEqual({ value: null, of: 0, bar: 0.95, met: null }); // not run is not a pass
    expect(m.medianMs).toMatchObject({ value: 1000, of: 3 }); // the failed request has no reply time
  });
});
