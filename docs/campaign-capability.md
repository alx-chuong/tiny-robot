# Can the robot complete every level?

January 1, 2027 · Offline audit of `f9396d3`, prompt `p7-small-steps-2`, decoding `compact/3`. [Related level 4 model study](level4-stage-a.md).

**All 100 levels have a legal, expressible solution from Reset.** The audit found conflicting instructions about gate behavior in 53 levels and several places where the fixed prompt goes beyond explaining the interface. No new model behavior was measured. The audit itself changed no production rules, scoring, levels or model inputs.

## Follow-up in source

**Decision after the desktop smoke run.** Keep the fixed prompt example-free. Describe the action signatures, reply formats and physical rules. Leave out worked examples, including single-action demonstrations. Players decide how to express their instructions, and the model chooses the actions.

Qwen3 4B passed 2 of 11 selected desktop cases with p8. All 22 replies were valid. In four failed cases the robot tried to pick up a cube beyond its reach. The run used different level 4 wording from December and had no matched p7 desktop baseline. It cannot establish whether removing examples caused these failures or whether the original regression persists. The local trace is in `output/main-smoke-2027-01-02T02-08-33-343Z.json`.

Prompt `p8-room-rules-1` describes gate activation once, separates socket placement from pickup, and explains movement costs, adjacency, route selection and the 12-action limit. The status reports public facts. Delivery sequences and strategy advice were removed. Avoidance follows the scope of the player's instruction. Clarification and inability remain distinct. All 59 goals with positive energy reserves now specify the minimum required at the finish. Scoring and save formats are unchanged.

The prompt also describes the existing compact grammar's ordering constraint. Generated `avoidZoneIds` follow the room's zones array even when the player names zones in reverse. Generated `optionIds` follow cubes, docks, zones, then gates, preserving array order within each group.

The findings, byte counts and token estimates below describe p7. The current audit exercises p8. Copy `output/capability/` elsewhere before rerunning the audit to preserve the p7 reports it would overwrite. Scripted replies bypass model generation and cannot establish any change in model performance.

## What was tested

[The audit](../scripts/audit-campaign.ts) starts with each registered room and plays developer-authored solutions twice. A scripted player types the intended public actions and zone restrictions. A scripted responder encodes those same actions as compact JSON tuples. The test checks that the real pending request exists, the generated grammar admits the reply, the parser preserves each action, and the reducer commits it without an error. The simulator chooses paths. The real evaluator must reject each unfinished prefix and accept the finish. No world edits, evaluator hints, model calls or automatic repairs occur on either playthrough. The scripts live outside the game.

| Check | Observation |
| --- | ---: |
| One delivery per turn | 100/100, 501 turns |
| One action per turn | 100/100, 2,001 turns |
| Identical final world and accumulated facts across both paths | 100/100 |
| Committed microsteps per campaign pass | 6,394 |
| Longest authored play | 9 delivery turns or 36 individual turns |
| Largest instruction | 151 of 1,000 characters |
| Largest scripted reply | 4 of 12 actions, 217 of 8,192 bytes |
| Largest request content / grammar | 7,328 / 5,040 bytes, each below 65,536 |

The second path checks what survives a turn boundary, including a held cube, plate changes, charge use and avoidance history. These are two ways of splitting the same solution. They do not establish that every reasonable solution works, that every reachable mistake is recoverable, or that a model can infer the solution. Grammar acceptance uses the existing [test expansion](../scripts/grammar-regex.ts), not a live decoder. The audit stops at game state and scoring, without testing rendering, saving or hardware.

### Independent controls

After each successful replay, the test separately perturbs one final requirement at a time. These synthetic states are evaluator probes only.

- Removing each of 304 required placements, recording each of 39 forbidden zone entries, restoring each of 120 charger uses and clearing each of 70 required memory flags independently prevented success.
- The advertised finish reserve sufficed in all 100 rooms. One energy below the stated minimum failed in all 59 rooms with a positive reserve. For levels with a delivery diagram, targets come from player-facing metadata. The other seven use the task card or a separate transcription of the player goal. The audit is not an independent natural-language interpretation of all 100 goals.
- **Wording issue on 28 and 88.** The goals say to keep four energy. The accepted routes drop to one and three respectively before charging and finish with four and eight. “Finish with at least 4 energy” would match the actual check.

### Public information and privacy

The request starts each turn with the current [observation](../src/lessons/observation.ts) and player instruction. The audit parsed the actual serialized state, reversed its field representation and compared it to the full simulation state before every request and at the finish. Derived dock emptiness and gate openness were checked separately against occupancy, additional plates and memory. Room facts were sufficient along these paths, including a carried cube with no cell and the receiver after a transfer.

The campaign uses four color/letter cube labels, numbered docks and gates, and five descriptions of traversable markings. None states an assignment. Socket keys sometimes make a destination easy to infer. The simulator enforces those same keys and the player sees them. A physical constraint is legitimate information. The private goal, card, reserve, hints, scoring, solution and session route history stay outside the request. Prior-turn words are also absent. The player must restate continuing restrictions. The evaluator still remembers crossings.

### Token headroom

An optional offline sizing pass read tokenizer metadata only, without tensor data, model initialization or GPU use. The local ASCII byte-pair counter estimated the following maxima over 2,502 pairs of system and user messages, before chat framing.

| Tokenizer | Delivery | Single action |
| --- | ---: | ---: |
| Qwen3 4B | 2,016 | 1,994 |
| Qwen3.5 2B | 2,050 | 2,028 |
| Gemma 4 E4B | 2,090 | 2,070 |

For each Qwen tokenizer the model's recorded count minus the estimate was 17 on all 384 saved Stage A requests. Gemma matched one prior local 2,693-token text check including BOS. The largest estimates leave more than 1,200 tokens for framing after reserving 768 output tokens in a 4,096 context. These are estimates for the short scripted turns. Arbitrary long instructions and three rounds of clarification are not covered. App character and byte limits alone do not guarantee context fit.

## Neutrality findings

### 1. Generic gate rules contradict the room on real paths

The p7 equipment paragraph (line 40) says that occupying the primary plate opens a gate and removing its cube closes it. The later p7 rules (line 48) explain the exceptions. [The simulator](../src/domain/world.ts#L28) applies the conjunction of all required plates or a remembered activation. The observation reports the correct state.

| Actual committed state | First example | Levels observed |
| --- | --- | ---: |
| Primary plate occupied, gate closed | L42 turn 1, step 6. B is on 3, but 5 is empty. | 35 |
| Primary plate empty, gate open | L41 turn 3, step 7. B leaves 3 after activation. | 51 |

Thirty-three levels exhibit both, giving 53 distinct levels. Level 100 demonstrates both on Gate 1. The mismatch is in the explanation. Both later qualifications and current state are available, and no effect on model performance is established. **Level 4 has no gate and receives neither equipment paragraph.** This finding cannot explain its regression.

Recommended correction: state the single physical predicate once. A gate is open if it has latched or if its primary plate and every additional required plate are occupied. Explain when activation is remembered and the doorway pickup restriction. Avoid advice to keep a latched plate occupied.

### 2. Some fixed rules prescribe a strategy or overstate a requirement

| Prompt element | Assessment |
| --- | --- |
| Grid, adjacency, legal targets, one held cube, movement-only avoidance, response syntax | Retain. These define tool behavior. Spell out that walking from adjacency can cost zero and that picking up from the current adjacent cell is legal. |
| “Delivering a cube that is not held takes four actions” (line 18) | A common recipe, not a requirement. Level 2 starts beside A and succeeds in three. There were 94 zero-step walks in 61 rooms. State the action preconditions instead. |
| “Each movement step costs 1 energy” (line 17) | Later qualified for heavy cubes in 47 levels. State the default and exception together. |
| Examples and status (lines 26–34, 57–62) | The status repeats public facts and adds an imperative. The held example leads into “The same delivery” with a new pickup. Every illustrative delivery teaches a sequence. Consider retaining a syntax example only and making status factual. No evidence yet isolates which wording affects level 4. |
| Avoidance advice | Explaining that each walk has its own exclusions is necessary. Applying every avoidance instruction to every walk can override a player who limits avoidance to one leg. Preserve the player's stated scope. |
| Clarification and inability | Keep the distinction between missing information and an absent target. Asking instead of guessing is a product policy. Its presence affects what clarification benchmarks measure. |
| Action budget and navigation | The grammar caps a plan at 12, but the fixed text never states the limit. It also omits the simulator's tie-break for equally short approaches. Disclose the cap and deterministic routing behavior without suggesting a particular level strategy. |
| Socket pickup and transfer | In 27 rooms a cube starts on a dock that would reject it on placement. The player equipment notes explicitly allow pickup. Clarify that keys govern placement only. A transfer changes the cube's location, not the robot's. |

**Decision boundary at the time of the p7 audit.** Correct demonstrably false mechanics independently of model scores. Removing examples or changing the default clarification policy is a broader product decision. No evidence justifies inserting color mapping advice or changing dock order to rescue the level 4 sentence. Stage B remains paused.

### 3. Completion and scoring are different

At least 19 rooms cannot earn a one-turn 1,000 at multiplier 1.0. Each initially unsatisfied destination, required charger and initially empty plate needed for a required memory activation needs a placement. Count distinct landing docks once, including transfer receivers. Each placement needs one pickup except an initially held cube. Even ignoring all walking, these rooms require 16 or 18 actions, exceeding 12.

Levels 75, 76, 78, 80, 81, 84, 87, 89–100 meet that lower bound. Other levels may also require multiple turns. The [score formula](../src/application/score.ts) gives 100 points from turn six onward. Thirty-three delivery-by-delivery witnesses hit this floor. This is a reward-design question, not evidence of an impossible level or an instruction failure. No optimal paths were claimed.

## Run the offline checks on the checked-out source

```sh
node scripts/audit-campaign.ts
npm test -- tests/capability.test.ts
npm run check
npm run build
npm run fixture
node scripts/eval-freeze.ts
```

The [regression test](../tests/capability.test.ts) needs no model files. Ignored `output/capability/` holds `levels.csv` (one row per room), `campaign.json` (per-turn scripted words, compact replies, costs, controls and gate examples), and `inputs.jsonl` (message contents in replay order). The separate local sizing scripts `metadata.py`, `size.py` and three `*-sizes.json` files are retained alongside those outputs. The sizing pass also uses prior local recordings for calibration and is outside the automated test suite.
