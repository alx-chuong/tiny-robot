// Proves the evaluation did not change between runs. eval-frozen.json records a
// digest of every case as resolved (words, answers, rooms, evaluator versions)
// and of each file that scores them. Tests and reports compare against it.
//   node scripts/eval-freeze.ts           check
//   node scripts/eval-freeze.ts --write   refreeze: a new evaluation whose
//     results must not be mixed with earlier ones
//   node scripts/eval-freeze.ts --write-skill   the same for the skill test
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { firstRoom } from "../src/lessons/first-room.ts";
import { suites } from "./eval-suite.ts";
import type { SuiteCase } from "./eval-suite.ts";
import { skillCases } from "./skill-test.ts";

const root = dirname(dirname(fileURLToPath(import.meta.url))), manifest = join(root, "scripts/eval-frozen.json");
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const fileSha = (path: string) => sha(readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n"));
const SCORING = ["evaluate-case", "eval-suite", "everyday-cases", "basic-dev-cases", "clarification-dev-cases", "instruction-dev-cases", "advanced-dev-cases",
  "curriculum-dev-cases", "mechanics-dev-cases", "puzzle-dev-cases"].map(name => `scripts/${name}.ts`).concat("src/domain/world.ts", "src/application/facts.ts");
// Allowed to change between runs, so recorded rather than frozen.
const TUNABLE = ["src/inference/request.ts", "src/inference/contract.ts", "src/lessons/observation.ts", "src/web/catalog.ts", "src/web/engine.ts", "src/web/browser-host.ts"];

const resolved = (cases: readonly SuiteCase[]) => sha(JSON.stringify(cases.map(c => {
  const { info, evaluator } = c.lesson ?? firstRoom;
  return [c.id, c.group, c.instruction, c.followUps ?? [], c.answer, c.authoredQuestion ?? null, c.expectation, info.id, info.create(), info.zoneDescriptions, evaluator.id, evaluator.version];
})));
export const digests = () => ({ main: resolved(suites.main), holdout: resolved(suites.holdout), scoring: Object.fromEntries(SCORING.map(p => [p, fileSha(p)])) });

export function freezeStatus() {
  const now = digests(), saved = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")) as { frozenOn: string } & typeof now : null;
  const changed = saved === null ? ["eval-frozen.json is missing"] : [...(["main", "holdout"] as const).filter(k => saved[k] !== now[k]).map(k => `${k} cases`),
    ...SCORING.filter(p => saved.scoring[p] !== now.scoring[p])];
  return { frozen: changed.length === 0, frozenOn: saved?.frozenOn ?? null, changed, cases: { main: now.main, holdout: now.holdout } };
}
// The skill test is a separate evaluation with its own record.
const skillManifest = join(root, "scripts/skill-frozen.json");
const skillDigests = () => ({ cases: sha(JSON.stringify(skillCases.map(c => { const w = c.lesson.info.create(); return [c.id, c.says.map(s => s.words(w)), c.answer, w, c.lesson.info.zoneDescriptions, c.lesson.evaluator.id, c.lesson.evaluator.version]; }))),
  scoring: Object.fromEntries(["scripts/skill-test.ts", "src/domain/world.ts", "src/application/facts.ts"].map(p => [p, fileSha(p)])) });
export function skillStatus() {
  const now = skillDigests(), saved = existsSync(skillManifest) ? JSON.parse(readFileSync(skillManifest, "utf8")) as { frozenOn: string } & typeof now : null;
  const changed = saved === null ? ["skill-frozen.json is missing"] : [...(saved.cases === now.cases ? [] : ["skill cases"]), ...Object.keys(now.scoring).filter(p => saved.scoring[p] !== now.scoring[p])];
  return { frozen: changed.length === 0, frozenOn: saved?.frozenOn ?? null, changed, cases: now.cases };
}
// Stamped on every report by the process that writes it.
export function provenance() {
  const run = (command: string, ...args: string[]) => { const r = spawnSync(command, args, { cwd: root, encoding: "utf8", windowsHide: true }); return r.status === 0 ? r.stdout.trim() : null; };
  return { ...freezeStatus(), skill: skillStatus(), commit: run("git", "rev-parse", "HEAD"), dirtyWorkingTree: run("git", "status", "--porcelain") !== "",
    tunable: Object.fromEntries(TUNABLE.map(p => [p, fileSha(p)])),
    gpu: { memoryUsedMiB: run("nvidia-smi", "--query-gpu=memory.used,name,driver_version", "--format=csv,noheader"), note: "whole GPU, includes other programs" } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes("--write-skill")) writeFileSync(skillManifest, `${JSON.stringify({ frozenOn: new Date().toISOString().slice(0, 10), ...skillDigests() }, null, 2)}\n`);
  if (process.argv.includes("--write")) writeFileSync(manifest, `${JSON.stringify({ frozenOn: new Date().toISOString().slice(0, 10), ...digests() }, null, 2)}\n`);
  const status = freezeStatus();
  console.log(status.frozen ? `Frozen ${status.frozenOn}: ${suites.main.length} main and ${suites.holdout.length} holdout cases unchanged.` : `Not the frozen evaluation. Changed: ${status.changed.join(", ")}`);
  const skill = skillStatus();
  console.log(skill.frozen ? `Frozen ${skill.frozenOn}: ${skillCases.length} skill cases unchanged.` : `Not the frozen skill test. Changed: ${skill.changed.join(", ")}`);
  process.exitCode = status.frozen && skill.frozen ? 0 : 1;
}
