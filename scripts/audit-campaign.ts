// Offline witnesses only. Never imported by the application or sent to a host.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createAttempt, pendingRequest, reduce } from "../src/application/attempt.ts";
import { turnScore } from "../src/application/score.ts";
import { sameCell } from "../src/domain/world.ts";
import type { Action, World } from "../src/domain/world.ts";
import { LIMITS } from "../src/inference/contract.ts";
import { PROMPT_VERSION, rulesFor, statusLine } from "../src/inference/request.ts";
import { authoredDelivery, pairedDelivery } from "../src/lessons/advanced.ts";
import { deliveryFixture } from "../src/lessons/first-room.ts";
import { cubeOn } from "../src/lessons/lesson.ts";
import type { Lesson } from "../src/lessons/lesson.ts";
import { stripDelivery } from "../src/lessons/marked-strip.ts";
import { observe } from "../src/lessons/observation.ts";
import type { Observation } from "../src/lessons/observation.ts";
import { LESSONS } from "../src/lessons/registry.ts";
import { cardDelivery } from "../src/lessons/task-card.ts";
import { curriculumFixtures } from "./curriculum-fixtures.ts";
import { grammarRegex } from "./grammar-regex.ts";
import { mechanicsFixtures } from "./mechanics-fixtures.ts";
import { puzzleFixtures } from "./puzzle-fixtures.ts";

const pair = (avoid: boolean) => [pairedDelivery(avoid).slice(0, 4), pairedDelivery(avoid).slice(4)];
const early = [[deliveryFixture], [stripDelivery(true)], [cardDelivery("dock-2")],
  [authoredDelivery("cube-a", "dock-2")], pair(false), pair(true)];
const fixtures = [...early.map((stages, i) => ({ lesson: LESSONS[i]!, stages })),
  ...curriculumFixtures, ...mechanicsFixtures, ...puzzleFixtures];

function tuple(a: Action) {
  if (a.kind === "move_to") return [a.kind, a.targetId, a.avoidZoneIds];
  return [a.kind, a.kind === "pick_up" ? a.objectId : a.destinationId];
}

function words(a: Action) {
  if (a.kind === "pick_up") return "Pick up " + a.objectId;
  if (a.kind === "place") return "Place on " + a.destinationId;
  return "Walk to " + a.targetId + (a.avoidZoneIds.length ? " avoiding " + a.avoidZoneIds.join(" and ") : "");
}

// Inverse check, never an alternative world-to-model serializer. Strip only
// derived fields, then require the public observation to account for all physics.
function checkState(o: Observation, w: World) {
  const { gridSize, robot, zones, docks, gates, ...rest } = o;
  const occupied = (id: string) => o.cubes.some(c => c.cell && sameCell(c.cell, docks.find(d => d.id === id)!.cell));
  const restored = {
    ...rest, size: gridSize, robot: robot.cell, held: robot.holding,
    zones: Object.fromEntries(zones.map(z => [z.id, z.cells])),
    docks: docks.map(({ empty, ...d }) => {
      assert.equal(empty, !occupied(d.id));
      return d;
    }),
    ...(gates && { gates: gates.map(({ open, ...g }) => {
      assert.equal(open, !!(g.latch && g.latched) || [g.plateId, ...(g.requires ?? [])].every(occupied));
      return g;
    }) }),
  };
  assert.deepEqual(restored, w);
  assert.deepEqual(o.cubes.filter(c => !c.cell).map(c => c.id), robot.holding ? [robot.holding] : []);
}

const grammars = new Map<string, RegExp>();
function checkWire(grammar: string, raw: string) {
  if (!grammars.has(grammar)) grammars.set(grammar, grammarRegex(grammar));
  assert(grammars.get(grammar)!.test(raw), "Outside compact grammar: " + raw);
  assert(Buffer.byteLength(grammar) <= 65536);
  assert(Buffer.byteLength(raw) <= LIMITS.replyBytes);
}

type RecordInput = (level: number, split: boolean, messages: readonly { content: string }[]) => void;
function audit({ lesson, stages }: typeof fixtures[number], split: boolean, record?: RecordInput) {
  const { info, evaluator } = lesson;
  let s = createAttempt(info.create(), info.zoneDescriptions, "scripted");
  const evaluation = () => evaluator.evaluate(s.world, s.facts);
  const examples: Record<string, unknown> = {};
  const trace = [];
  const turns = split ? stages.flatMap(stage => stage.map(a => [a])) : stages;
  for (const actions of turns) {
    assert(!evaluation().met, "Attempt already complete");
    assert(actions.length > 0 && actions.length <= LIMITS.actions);
    const instruction = actions.map(words).join(". ") + ". Then stop.";
    assert(instruction.length <= LIMITS.instruction);
    s = reduce(s, { type: "run", instruction, requestId: "turn-" + s.turns });
    const pending = pendingRequest(s);
    assert(pending, s.notice ?? "Missing request");
    const { request, ticket } = pending;
    const o = observe(s.world, info.zoneDescriptions);
    const user = request.messages[1]!.content;
    const wireState = JSON.parse(user.split("\n")[1]!);
    assert.deepEqual(wireState, o);
    checkState(wireState, s.world);
    assert.deepEqual(request.messages, [
      { role: "system", content: rulesFor(o) },
      { role: "user", content: "Room state:\n" + JSON.stringify(o) + "\n\n" + statusLine(o) + "\n\nInstruction: " + instruction },
    ]);
    const messageBytes = request.messages.reduce((n, m) => n + Buffer.byteLength(m.content), 0);
    record?.(info.number, split, request.messages);
    assert(messageBytes <= 65536 && request.maxOutputTokens === LIMITS.outputTokens);
    const raw = JSON.stringify({ kind: "plan", interpretation: "Follow the listed actions.", actions: actions.map(tuple) });
    checkWire(request.grammar, raw);
    s = reduce(s, { type: "reply", ticket, raw });
    assert.deepEqual(s.plan?.reply.actions, actions);
    let steps = 0;
    while (s.phase === "executing") {
      s = reduce(s, { type: "advance" });
      steps++;
      for (const gate of s.world.gates ?? []) {
        const primary = s.world.cubes.some(c => cubeOn(s.world, c.id, gate.plateId));
        const visible = observe(s.world, info.zoneDescriptions).gates!.find(g => g.id === gate.id)!;
        if (primary !== visible.open) {
          const key = primary ? "primaryInsufficient" : "primaryUnnecessary";
          examples[key] ??= { turn: s.turns, step: steps, gate: visible, primary };
        }
      }
    }
    assert.deepEqual(s.outcome, { kind: "executed", error: null });
    trace.push({ instruction, raw, steps, energy: s.world.energy, messageBytes,
      grammarBytes: Buffer.byteLength(request.grammar), replyBytes: Buffer.byteLength(raw) });
  }
  checkState(observe(s.world, info.zoneDescriptions), s.world);
  assert(evaluation().met);
  assert(!s.facts.asked && !s.facts.enteredZoneIds.length);
  return { world: s.world, facts: s.facts, score: turnScore(s.turns, 1), examples, trace };
}

// These are synthetic evaluator controls, never inputs to a request or
// substitutions for the legal replay. Vary one requirement at a time.
function checkFinish({ info, evaluator }: Lesson, { world, facts }: ReturnType<typeof audit>) {
  const met = (patch: Partial<World>) => evaluator.evaluate({ ...world, ...patch }, facts).met;
  // The early goals and private manifests have no public delivery diagram.
  const destinations = info.number <= 2 ? [1] : info.number === 3 ? [Number(evaluator.card!.dockId.slice(5))]
    : info.number === 4 ? [2] : [12, 19, 20].includes(info.number) ? [3, 1, 2] : [];
  const targets = info.goalDeliveries ?? destinations.map((dock, i) => ({
    cubeId: "cube-" + "abc"[i], dockId: "dock-" + dock,
  }));
  assert(targets.length);
  for (const t of targets) {
    assert(cubeOn(world, t.cubeId, t.dockId));
    assert(!met({ held: t.cubeId, cubes: world.cubes.map(c => c.id === t.cubeId ? { ...c, cell: null } : c) }));
  }
  for (const id of Object.keys(world.zones)) {
    assert(!evaluator.evaluate(world, { ...facts, enteredZoneIds: [id] }).met, "Zone control: " + id);
  }
  for (const d of world.docks.filter(d => d.charge)) {
    assert.equal(d.charge!.uses, 0);
    assert(!met({ docks: world.docks.map(x => x === d ? { ...d, charge: { ...d.charge!, uses: 1 } } : x) }));
  }
  for (const g of world.gates?.filter(g => g.latch) ?? []) {
    assert(g.latched);
    assert(!met({ gates: world.gates!.map(x => x === g ? { ...g, latched: false } : x) }));
  }
  const reserve = Number(/(?:at least|keep) (\d+)(?: of \d+)? energy/i.exec(info.goal)?.[1] ?? 0);
  assert(met({ energy: reserve }), "Advertised reserve is insufficient");
  if (reserve) assert(!met({ energy: reserve - 1 }), "Reserve ignored");
  // One place has one landing, even on a transfer. Count each required
  // landing dock once. Ignore all walking and any repeated use of a dock.
  const start = info.create();
  const landings = new Set(targets.filter(t => !cubeOn(start, t.cubeId, t.dockId)).map(t => t.dockId));
  for (const d of start.docks) if (d.charge?.uses) landings.add(d.id);
  for (const g of start.gates ?? []) if (g.latch && !g.latched) {
    for (const id of [g.plateId, ...(g.requires ?? [])]) {
      if (!start.cubes.some(c => cubeOn(start, c.id, id))) landings.add(id);
    }
  }
  const minActions = Math.max(0, 2 * landings.size - Number(start.held !== null));
  return { reserve, minActions, targets: targets.length, chargers: world.docks.filter(d => d.charge).length,
    memoryGates: world.gates?.filter(g => g.latch).length ?? 0 };
}

export function auditCampaign(record?: RecordInput) {
  assert.equal(LESSONS.length, 100);
  assert.equal(fixtures.length, LESSONS.length);
  return fixtures.map((fixture, i) => {
    const { info } = fixture.lesson;
    assert.equal(fixture.lesson, LESSONS[i]);
    assert.equal(info.number, i + 1);
    try {
      const staged = audit(fixture, false, record), single = audit(fixture, true, record);
      assert.deepEqual(single.world, staged.world);
      assert.deepEqual(single.facts, staged.facts);
      const w = info.create();
      return { level: info.number, id: info.id, goal: info.goal, controls: checkFinish(fixture.lesson, staged), gates: w.gates?.length ?? 0,
        latch: !!w.gates?.some(g => g.latch), conjunction: !!w.gates?.some(g => g.requires),
        heavy: w.cubes.some(c => c.moveCost), zones: Object.keys(w.zones).length,
        startEnergy: w.energy, finalEnergy: staged.world.energy, examples: staged.examples,
        staged: staged.trace, single: single.trace, stagedScore: staged.score, singleScore: single.score };
    } catch (error) {
      throw new Error("Level " + info.number + " " + info.id, { cause: error });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const inputs: string[] = [];
  const levels = auditCampaign((level, split, messages) => {
    inputs.push(JSON.stringify({ level, split, contents: messages.map(m => m.content) }));
  });
  mkdirSync("output/capability", { recursive: true });
  writeFileSync("output/capability/inputs.jsonl", inputs.join("\n") + "\n");
  const rows = levels.map(l => [l.level, l.id, l.staged.length, l.single.length, l.startEnergy, l.finalEnergy,
    l.controls.reserve, l.controls.minActions, !!l.examples.primaryInsufficient, !!l.examples.primaryUnnecessary].join(","));
  writeFileSync("output/capability/levels.csv",
    "level,id,deliveryTurns,actionTurns,initialEnergy,finalEnergy,requiredReserve,actionLowerBound,primaryInsufficient,primaryUnnecessary\n" +
    rows.join("\n") + "\n");
  writeFileSync("output/capability/campaign.json", JSON.stringify({ mode: "scripted", prompt: PROMPT_VERSION, levels }, null, 2));
  console.log(levels.length, "levels passed both scripted paths");
}
