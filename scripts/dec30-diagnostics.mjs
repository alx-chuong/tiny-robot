// Offline design only. Expected outcomes and setup actions stay outside model inputs.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { applyAction, runPlan } from "../src/domain/world.ts";
import { createContextRoom, createDeliveryRoom } from "../src/lessons/advanced.ts";
import { cubeOn } from "../src/lessons/lesson.ts";
import { observe } from "../src/lessons/observation.ts";
import { skillCases } from "./skill-test.ts";

const cases = [];
const walk = targetId => ({ kind: "move_to", targetId, avoidZoneIds: [] });
const delivery = (objectId, destinationId) => [walk(objectId), { kind: "pick_up", objectId }, walk(destinationId), { kind: "place", destinationId }];
function add(group, key, world, instruction, expected, factors) {
  cases.push({ id: group + "-" + key, group, factors, world, instruction, expected });
}
const rooms = { L4: createContextRoom(), L5: createDeliveryRoom() };
for (const first of ["red", "blue"]) for (const red of [1, 2]) for (const target of ["red", "blue"]) {
  const other = first === "red" ? "blue" : "red";
  const mapping = { red, blue: 3 - red };
  const cube = target === "red" ? "cube-a" : "cube-b", dock = "dock-" + mapping[target];
  const key = [first, red, target].join("-");
  const factors = { first, red, target };
  const rule = first[0].toUpperCase() + first.slice(1) + " cubes go to Dock " + mapping[first] + " and " + other + " cubes go to Dock " + mapping[other] + ". ";
  const indirect = rule + "Please put the " + target + " cube where it belongs.";
  const direct = rule + "Please put the " + target + " cube on Dock " + mapping[target] + ".";
  function trial(group, world, words = indirect) {
    const result = runPlan(world, delivery(cube, dock));
    assert.equal(result.error, null);
    assert(cubeOn(result.world, cube, dock));
    add(group, key, world, words, { cube, dock }, factors);
  }
  for (const [name, room] of Object.entries(rooms)) {
    trial(name + "-indirect", room);
    trial(name + "-direct", room, direct);
  }
  const room = rooms.L4;
  trial("list", { ...room, docks: room.docks.toReversed() });
  trial("geometry", { ...room, docks: room.docks.map((d, i) => ({ ...d, cell: room.docks[1-i].cell })) });
  const wrong = runPlan(room, delivery(cube, "dock-" + (3 - mapping[target])));
  assert.equal(wrong.error, null);
  trial("recovery", wrong.world);
}

for (const [color, cube, dock] of [["red", "cube-a", "dock-2"], ["blue", "cube-b", "dock-1"]]) {
  let world = rooms.L4;
  const words = ["Walk to the " + color + " cube. Then stop.", "Pick up the " + color + " cube and keep holding it.",
    "Walk to Dock " + dock.at(-1) + " and keep holding the cube.", "Place it on Dock " + dock.at(-1) + "."];
  for (const [i, action] of delivery(cube, dock).entries()) {
    const result = applyAction(world, action);
    assert.equal(result.error, null);
    assert(result.frames.length > 0);
    add("step", color + "-" + i, world, words[i], { action }, { color });
    world = result.world;
  }
}
assert.equal(new Set(cases.map(c => c.id)).size, 64);
assert.equal(new Set(cases.map(c => JSON.stringify([observe(c.world, {}), c.instruction]))).size, 64);
const known = cases.find(c => c.id === "L4-indirect-red-2-red");
assert.equal(known.instruction, skillCases.find(c => c.id === "s4-clear").says[0].words(known.world));
mkdirSync("output/dec30-replay", { recursive: true });
writeFileSync("output/dec30-replay/diagnostics.json", JSON.stringify(cases, null, 2) + "\n");
console.log("Verified 56 feasible deliveries and 8 individual actions. No model calls.");
