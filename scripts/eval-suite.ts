// The frozen browser evaluation: which cases run, what each group measures and
// the bars set before any browser model ran. Frozen: see eval-freeze.ts.
import { advancedDevCases } from "./advanced-dev-cases.ts";
import type { DevCase, ReplyKind, Score } from "./basic-dev-cases.ts";
import { curriculumDevCases } from "./curriculum-dev-cases.ts";
import { everydayCases, holdoutCases } from "./everyday-cases.ts";
import type { Group } from "./everyday-cases.ts";
import { distribution } from "./inference-profile.ts";
import { instructionDevCases } from "./instruction-dev-cases.ts";
import { mechanicsDevCases } from "./mechanics-dev-cases.ts";
import { puzzleDevCases } from "./puzzle-dev-cases.ts";

export type SuiteCase = DevCase & Readonly<{ group: Group }>;
const pick = (from: readonly DevCase[], group: Group, ids: readonly string[]): SuiteCase[] => ids.map(id => ({ ...from.find(c => c.id === id)!, group }));
const matching = (from: readonly DevCase[], group: Group, id: RegExp): SuiteCase[] => from.filter(c => id.test(c.id)).map(c => ({ ...c, group }));

// Earlier desktop cases keep their own wording and scoring. They informed
// prompt tuning, so the everyday cases are the fairer sample.
export const mainSuite: readonly SuiteCase[] = [
  ...pick(instructionDevCases, "clear", ["clear-delivery", "continuation-cube", "l2-unrestricted", "l3-explicit", "l3-continuation", "explicit-any", "permitted-alternative"]),
  ...pick(advancedDevCases, "clear", ["l4-context", "l5-pair", "l5-continuation"]),
  ...pick(instructionDevCases, "constraint", ["l2-avoid", "l2-two-turn", "held-continuation"]),
  ...pick(advancedDevCases, "constraint", ["l6-combined", "l6-continuation"]),
  ...pick(instructionDevCases, "missing", ["ambiguous-cube", "l3-missing", "natural-cube", "natural-dock"]),
  ...pick(advancedDevCases, "missing", ["l4-missing-context"]),
  ...pick(instructionDevCases, "impossible", ["impossible-stack", "l3-unavailable", "absent-object", "no-substitute", "unsupported-throw"]),
  ...everydayCases,
  ...matching(curriculumDevCases, "staged", /^l/),
  ...matching(mechanicsDevCases, "staged", /-equipment$/),
  ...matching(puzzleDevCases, "goal-only", /-goal-only$/),
];
export const suites = { main: mainSuite, holdout: holdoutCases as readonly SuiteCase[] } as const;
export type SuiteName = keyof typeof suites;
export const groups: readonly Group[] = ["clear", "constraint", "missing", "impossible", "staged", "goal-only"];

export const BARS = { validReplies: 0.99, clear: 0.95, constraint: 0.95, missing: 0.8, impossible: 0.8, staged: 0.9, needlessQuestions: 0.1, medianMs: 3000, p95Ms: 8000 } as const;

type Result = Readonly<{ caseId: string; replies: readonly ReplyKind[]; score: Score; responses: readonly Readonly<{ ms: number; reply: ReplyKind }>[] }>;
type Measure = Readonly<{ value: number | null; of: number; bar: number | null; met: boolean | null }>;
// Every attempt counts: errors, timeouts and "review" scores are not passes.
// Valid replies and task success are separate, and an unrun group is null.
export function summarize(cases: readonly SuiteCase[], results: readonly Result[]): Readonly<Record<string, Measure>> {
  const groupOf = new Map(cases.map(c => [c.id, c.group])), measures: Record<string, Measure> = {};
  const add = (name: string, value: number | null, of: number, bar: number | null, atMost = false) => {
    measures[name] = { value, of, bar, met: value === null || bar === null ? null : atMost ? value <= bar : value >= bar };
  };
  const share = <T>(list: readonly T[], test: (x: T) => boolean) => list.length ? list.filter(test).length / list.length : null;
  const replies = results.flatMap(r => r.responses);
  add("validReplies", share(replies, r => r.reply !== "invalid" && r.reply !== "error"), replies.length, BARS.validReplies);
  for (const group of groups) {
    const own = results.filter(r => groupOf.get(r.caseId) === group);
    add(group, share(own, r => r.score.pass === true), own.length, group === "goal-only" ? null : BARS[group]);
  }
  const plain = results.filter(r => ["clear", "constraint"].includes(groupOf.get(r.caseId)!));
  add("needlessQuestions", share(plain, r => r.replies.includes("clarify")), plain.length, BARS.needlessQuestions, true);
  const ms = distribution(replies.filter(r => r.reply !== "error").map(r => r.ms));
  add("medianMs", ms.median, ms.n, BARS.medianMs, true);
  add("p95Ms", ms.p95, ms.n, BARS.p95Ms, true);
  return measures;
}
