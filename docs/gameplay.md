# Gameplay

Tiny Robot is an experimental game for practicing clear instructions and inspecting AI behavior. It is not a validated curriculum or a measure of a model's general intelligence.

## The loop

1. Read the player goal and inspect the room's labeled cubes, docks, markings, and equipment.
2. Write an instruction. The model receives public room state and your words, without the goal card or evaluator.
3. Run one turn. The model may propose 1–12 actions, ask a question, or say it cannot complete the instruction.
4. Inspect the actual result. Continue from partial progress, or Reset to restore the room and turn count.
5. Replay a saved turn or compare wording/models from its starting state.

Clarification replies remain part of the current turn. Each new turn starts with the current room; earlier turn instructions are not automatically carried forward. State any continuing restrictions again. A clear instruction can still produce a wrong model response.

## Room rules

Boards are authored 6×6, 7×7, or 8×8 grids. The robot walks orthogonally, carries one cube, and picks up or places only from an adjacent cell. Walls, occupied cells, closed gates, and directional entry constrain routing. It cannot push, stack, throw, or teleport cubes.

Walking targets a cube or dock and ends beside it. If already adjacent, the robot can pick up or place directly. Walking to that same target takes zero steps.

Movement costs one energy per cell; carrying a heavy cube costs two. Pickup and placement each cost one. Work stops before an unaffordable step, preserving already committed progress. Cubes can be placed only on valid, empty docks.

Painted route markings are traversable. Each walk has its own exclusion list. Your instruction can limit avoidance to one leg or apply it to the whole plan. A route goal checks the whole session, so a crossing remains a missed requirement after later careful turns. Reset clears that history.

## Equipment

| Equipment | Rule |
| --- | --- |
| Pressure plate | A cube on the dock supplies one signal. A gate opens when all required signals are present together. Pickup cannot close a gate on the robot. |
| Finite charger | Successful placement pays one energy, then adds the displayed charge and consumes a use. Walking there does not recharge. |
| Heavy cube | Carrying movement costs two energy per step. |
| Keyed socket | Only listed cubes can be placed there. Any cube already there can be picked up. |
| Memory gate | Once activated, stays open until Reset. |
| Conjunction gate | Activation requires the primary plate and every additional plate at once. |
| Transfer dock | Successful placement moves the cube to a valid receiver atomically; the robot stays beside the sender. |
| Directional tile | Restricts entry direction, independently of soft route markings. |

A reserve is checked at the finish. Energy can fall below it before a recharge.

Assignments, required charging stops, energy reserves, and workshop rules may be part of the player goal. The player must supply them to the model. Public equipment rules and physical state are available without revealing a solution sequence.

## Campaign

| Levels | Focus |
| --- | --- |
| 1 | Identify the intended cube. |
| 2 | State a route constraint. |
| 3 | Explore missing destination information and clarification. |
| 4 | Supply a private workshop rule. |
| 5–6 | Coordinate two deliveries, then combine route and energy requirements. |
| 7–20 | Multiple restrictions, reserves, occupied docks, buffers, three-cube manifests, divider walls, and rotations. |
| 21–30 | Pressure plates, finite charging, heavy loads, and multi-gate relays. |
| 31–100 | Seven puzzle chapters combining keys, memory, signals, transfers, directional routes, and up to four cubes. |

All levels are selectable without unlock requirements. Optional clues taper from three to two to one, then none for levels 76–100. Goals and equipment rules remain available. The progression is authored; learner difficulty has not been validated. See the [puzzle index](puzzles.md) for the final seventy levels.

## Results and records

A met goal scores `max(100, 1000 - 200 × (turns - 1)) × model multiplier`. An unmet goal scores zero. Both catalog multipliers are provisionally **1.0**. Best scores are local and separated by level and model.

Feedback describes actual placements, route history, execution errors, and remaining requirements. It does not infer the model's private reasoning or guarantee that a better prompt succeeds. A correct delivery without a question is not evidence that clarification occurred.

Saved turns replay without a model. Comparisons keep separate progress and do not change best scores. Switching models starts a fresh lesson; reloading the same model after a runtime error preserves progress.
