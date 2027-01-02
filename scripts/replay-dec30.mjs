// Offline only. Replay the six original skill reports without a browser or model.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { applyAction, runPlan } from "../src/domain/world.ts";
import { LIMITS } from "../src/inference/contract.ts";
import { observe } from "../src/lessons/observation.ts";
import { skillStatus } from "./eval-freeze.ts";
import { playSkill, skillCases, summarizeSkill } from "./skill-test.ts";

const sha = text => createHash("sha256").update(text).digest("hex");
const source = (rev, path) => execFileSync("git", ["show", rev + ":" + path], { encoding: "utf8" }).replaceAll("\r\n", "\n");
const path = "src/inference/request.ts";
const versions = ["p6-puzzles-1", "p7-small-steps-1", "p7-small-steps-2"];
// Undo the recorded "order" transformation in output/rules-lab/variants.ts.
// Validate the entire restored file against both historical start/end hashes.
const current = source("1128250", path);
const middle = current.replace(versions[2], versions[1])
  .replace(/^Only when robot\.holding already names the cube, put it down: (.*)\n/m, "")
  .replace("Put, place, bring or deliver a cube that is not held:",
    'Put down the cube already held: [["move_to","DOCK",[]],["place","DOCK"]].\nDeliver a cube that is not held:');
const sources = [source("5a653ac", path), middle, current];
const hashes = sources.map(sha);
assert.equal(hashes[1], "9d0279a0a72e113c75e9a8e09602d6885612a4b9f1a4850d1cf0c05f67c55182");
const frozen = skillStatus();
assert(frozen.frozen);
const folder = "output/dec30-replay";
mkdirSync(folder, { recursive: true });
const save = (name, data) => writeFileSync(folder + "/" + name, JSON.stringify(data, null, 2) + "\n");

// Level 4 uses only the base rules. Run at the p7 revision 2 checkout.
assert.equal(sha(readFileSync(path, "utf8").replaceAll("\r\n", "\n")), hashes[2]);
function messagesFor(version, before, instruction, request) {
  const file = sources[version];
  const system = file.split("export const RULES = `")[1].split("`;")[0].replace("${LIMITS.text}", String(LIMITS.text));
  const state = JSON.stringify(before);
  const user = version === 0 ? "Room state:\n" + state + "\n\nInstruction: " + instruction : request.messages[1].content;
  if (version === 2) {
    assert.equal(request.promptVersion, versions[2]);
    assert.equal(request.messages[0].content, system);
    assert(user.startsWith("Room state:\n" + state + "\n\n") && user.endsWith("Instruction: " + instruction));
  }
  return [{ role: "system", content: system }, { role: "user", content: user }, ...request.messages.slice(2)];
}

const runs = [], traces = [], rows = [];
for (const [model, stamps] of [
  ["qwen3-4b", ["30T22-56-49-982", "30T23-42-41-456", "31T00-10-40-397"]],
  ["qwen3.5-2b", ["30T22-48-21-157", "30T23-32-53-780", "31T00-25-56-747"]],
]) {
  for (const [v, stamp] of stamps.entries()) {
    const file = "output/browser-skill-" + model + "-q4_k_m-2026-12-" + stamp + "Z.json";
    const raw = readFileSync(file, "utf8"), r = JSON.parse(raw);
    assert.equal(r.prompt, versions[v]);
    assert.equal(r.ended, "finished");
    assert.equal(r.attempts.length, 120);
    assert.deepEqual(r.evaluation.tunable, r.evaluationAtEnd.tunable);
    for (const [p, hash] of Object.entries(r.evaluation.tunable)) {
      assert.equal(hash, p === path ? hashes[v] : sha(source("5a653ac", p)));
      if (p !== path && p !== "src/web/catalog.ts") assert.equal(hash, sha(readFileSync(p, "utf8").replaceAll("\r\n", "\n")));
    }
    for (const stamp of [r.evaluation, r.evaluationAtEnd]) assert.deepEqual(stamp.skill, frozen);
    assert.deepEqual(r.cases, skillCases.map(c => ({ id: c.id, level: c.level, style: c.style, answer: c.answer,
      says: c.says.map(s => s.words(c.lesson.info.create())) })));
    const steps = { turns: 0, single: 0, redundantApproach: 0 };
    for (const [i, a] of r.attempts.entries()) {
      const c = skillCases[i % skillCases.length], requests = [];
      assert.equal(a.seed, 1 + Math.floor(i / skillCases.length));
      const replay = await playSkill(c, "offline", a.seed, async request => {
        const detail = a.responses[requests.length];
        requests.push(request);
        assert.equal(detail.status, "ok");
        return { content: detail.content, error: null, timedOut: false, detail };
      });
      assert.deepEqual(replay, a);
      if (a.style === "steps") {
        let board = c.lesson.info.create();
        for (const t of a.turns) {
          const actions = t.actions ?? [];
          steps.turns++;
          if (actions.length === 1) steps.single++;
          if (actions.length === 2 && actions[0].kind === "move_to") {
            const approach = applyAction(board, actions[0]);
            if (!approach.error && !approach.frames.length) steps.redundantApproach++;
          }
          board = runPlan(board, actions).world;
        }
      }
      if (a.caseId !== "s4-clear") continue;
      const { create, zoneDescriptions } = c.lesson.info;
      let world = create();
      const turns = a.turns.map(turn => {
        const before = observe(world, zoneDescriptions);
        const calls = a.responses.flatMap((response, j) => response.turn !== turn.turn ? [] : [{
          messages: messagesFor(v, before, turn.instruction, requests[j]), grammar: requests[j].grammar, response
        }]);
        const result = runPlan(world, turn.actions ?? []);
        world = result.world;
        assert.equal(world.energy, turn.energy);
        if (turn.actions) assert.equal(result.error, turn.outcome.error);
        return { before, calls, ...turn, steps: result.frames.map(f => f.description), after: observe(world, zoneDescriptions) };
      });
      traces.push({ file, prompt: r.prompt, repeat: a.seed, turns, world, evaluation: a.evaluation });
    }
    assert.deepEqual(summarizeSkill(r.attempts), r.measures);
    const replies = r.attempts.flatMap(a => a.responses);
    runs.push({ file, sha256: sha(raw), prompt: r.prompt, tunable: r.evaluation.tunable, replies: replies.length, steps,
      ms: replies.reduce((sum, x) => sum + x.ms, 0), measures: r.measures });
    for (const c of skillCases) {
      const attempts = r.attempts.filter(a => a.caseId === c.id);
      const count = test => attempts.filter(test).length;
      rows.push([model, r.prompt, c.id, count(a => a.score.pass), count(a => a.score.pass && !a.asked && !a.repeats),
        count(a => a.asked), count(a => a.evaluation.route === "missed"), attempts.reduce((n, a) => n + a.repeats, 0)]);
    }
  }
}
save("runs.json", runs);
save("level4.json", traces);
writeFileSync(folder + "/p7-small-steps-1.ts", middle);
for (const t of [traces[0], traces[3], traces[6]]) {
  const messages = t.turns[0].calls[0].messages;
  writeFileSync(folder + "/" + t.prompt + ".txt", messages.map(m => "[" + m.role + "]\n" + m.content).join("\n\n") + "\n");
}
writeFileSync(folder + "/cases.csv", "model,prompt,case,wins,unaidedWins,askedAttempts,zoneFailures,repeats\n" + rows.map(r => r.join(",")).join("\n") + "\n");
console.log("Matched 720 attempts,", runs.reduce((n, r) => n + r.replies, 0), "responses. Results in", folder);
