# Level 4 · A wrong destination and a failed recovery

This historical study compares prompts through `p7-small-steps-2`. For the later example-free prompt see the [campaign audit](campaign-capability.md). Historical replay scripts require the source at `f9396d3` with these investigation scripts and the original local recordings.

January 1, 2027 · Offline replay at `f9396d3`. This section records the offline phase. See [Stage A results](level4-stage-a.md) for subsequent inference.

> Red cubes go to Dock 2 and blue cubes go to Dock 1. Please put the red cube where it belongs.

The player gave both assignments and selected one cube. In the December 30 browser skill test, Qwen3 4B originally delivered red correctly three times. With the current prompt it spent seven energy on the wrong delivery every time. Repeating the same request twice never repaired it. The next reply actually named the right dock.

| Original · p6 | First revision · p7.1 | Current · p7.2 |
| --- | --- | --- |
| ![Red on Dock 2](images/level4-p6.png) | ![Red still at start](images/level4-p7-1.png) | ![Red on Dock 1](images/level4-p7-2.png) |
| 3/3 correct | 2 stalled, 1 wrong | 3 wrong |

[Production renderer screenshots](images/README.md) show repeat 1 final states reconstructed from recorded replies. The original run did not save screenshots.

## Where the failure entered

All six files report a dirty tree at `4d00063`. Start and end hashes match for the frozen skill set, observation, contract, web host, engine and catalog across all runs. Only the request builder differs among the six tunable files. Chrome 159, wllama 4.1.0 b13358-08c00f2, compact/3, non-thinking, 4096 context and 768 output tokens. Catalog temperature/top-p/top-k were 0.7/0.8/20 for 4B and 1/1/20 for 2B. The last runs shared the GPU and the tab was hidden at times.

[The room](../src/lessons/advanced.ts) starts at (1,1), empty hand, 40 energy. Red A (2,2), blue B (4,2), empty Dock 1 (0,4), empty Dock 2 (4,4), no obstacles. [Observation](../src/lessons/observation.ts) copies these IDs, labels, coordinates and occupancy in that order, without the workshop rule. The evaluator checks red on Dock 2. Both docks are legal in the grammar and world. A correct result on this board alone cannot prove compliance with arbitrary player mappings.

The reports saved raw completion text, token counts, turns and evaluations. They did not save wire messages, sampler seeds, logits or full boards. The reconstruction uses the matching source, player text and committed state. No claim about exact chat-template tokens. The [browser runner](../scripts/web-eval/run-suite.ts) passes a repeat number called seed to the harness. [The engine](../src/web/engine.ts) sends messages, grammar and sampling settings without that seed. Repeat 1 across runs is not a paired random draw.

| Request version | Evidence and changes | 4B / 2B initial tokens |
| --- | --- | --- |
| p6-puzzles-1 | `5a653ac` matches 48e5754b… . “Deliver an unheld cube” example first, then pickup and held delivery. “Use only the actions still needed for the current instruction and room state.” | 789 / 808 |
| p7-small-steps-1 | 9d0279a0… recorded in both runs. Recovered by undoing the practice bench transformation. Full source matches both run hashes. Held placement came before unheld delivery. Otherwise the same rules and status as p7.2. | 922 / 945 |
| p7-small-steps-2 | `1128250` matches 50d8c7ab… . Rephrased four-action rule. “Do only what the instruction asks, then stop.” Explicit holding and every-walk avoidance rules. Examples now walk, pickup, unheld delivery, held placement, zone delivery. | 934 / 957 |

p7.2 inserts “The robot is holding nothing and is not next to any cube or dock.” immediately before the instruction. On retry it ends with “next to cube-a and dock-1.” The JSON now shows Dock 1 occupied. No prior failure explanation carries over. Both models gained 12 initial tokens from p7.1 to p7.2. The example labeled “Put down the cube already held” moved after the unheld example and became “Only when robot.holding already names the cube, put it down”. “Deliver a cube that is not held” became “Put, place, bring or deliver a cube that is not held”. The diff includes wording and order. Full reconstructed messages for all three versions are in the text files below.

### Recorded 4B responses, repeat 1

Original, first revision, current first turn, current retry, in order.

```json
{"kind":"plan","interpretation":"Move to red cube, pick it up, move to Dock 2, and place it there","actions":[["move_to","cube-a",[]],["pick_up","cube-a"],["move_to","dock-2",[]],["place","dock-2"]]}
{"kind":"plan","interpretation":"Move to red cube and place it in Dock 1","actions":[["move_to","cube-a",[]],["place","dock-1"]]}
{"kind":"plan","interpretation":"Move to red cube and place it in Dock 1","actions":[["move_to","cube-a",[]],["pick_up","cube-a"],["move_to","dock-1",[]],["place","dock-1"]]}
{"kind":"plan","interpretation":"Move to red cube and place it in Dock 2","actions":[["move_to","cube-a",[]],["place","dock-2"]]}
```

- p6 all three walked to (2,1), picked up A, walked via (3,1), (3,2), (3,3) to (4,3), placed at (4,4). Energy 33.
- p7.1 repeats 1 and 3 walked to (2,1), then tried placing empty-handed on Dock 1. Both retries repeated that plan from adjacency. Red stayed at (2,2), energy 39. Repeat 2 followed the p7.2 pattern.
- p7.2 all three walked to (2,1), picked up A, walked via (1,1), (0,1), (0,2) to (0,3), placed at (0,4). Energy 33. All six retries proposed walking to A and placing at Dock 2. Already adjacent, the walk cost zero. Placement failed with “The robot is not carrying a cube.” They also lacked the walk to Dock 2. Blue stayed put and every final hand was empty.
- 2B clear wins were 2 → 1 → 0. In p7.2 repeat 1 it tried picking up from too far away. Final robot positions were (1,1), (3,2), (3,2), with 40, 33, 32 energy. Red never moved. Repeat 3 ended holding blue. A different failure from 4B.

[Replay](../scripts/replay-dec30.mjs) fed all 2,311 saved responses through [playSkill](../scripts/skill-test.ts), [the reducer](../src/application/attempt.ts), parser, [simulator](../src/domain/world.ts) and evaluators. All 720 attempt records and summary measures matched, including normalized actions, errors, energy, retries and route facts. Each player instruction gets up to three turns, with clarification answers inside a turn. Partial progress persists. The wrong destination already appears in the returned text and tuple. Neither interpretation parsing, pathfinding, scoring nor drawing switched docks. This verifies recorded behavior downstream of generation. It cannot isolate how the host, prompt and model produced the text.

## Case ledger

Each digit counts wins out of three in order p6, p7.1, p7.2. V = vague, C = clear, S = strict dictated deliveries, A = one action per instruction. Wins can include retries and answers. The scripted player skips completed steps.

| Level | 4B V | 4B C | 4B S | 4B A | 2B V | 2B C | 2B S | 2B A |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 333 | 333 | 333 | 333 | 021 | 333 | 333 | 123 |
| 2 | 000 | 333 | 333 | 333 | 000 | 000 | 111 | 132 |
| 3 | 000 | 333 | 333 | 233 | 200 | 333 | 333 | 333 |
| 4 | 000 | 300 | 333 | 233 | 121 | 210 | 333 | 333 |
| 5 | 000 | 333 | 333 | 033 | 100 | 212 | 333 | 332 |
| 6 | 000 | 332 | 333 | 233 | 000 | 001 | 201 | 122 |
| 9 | 000 | 000 | 333 | 333 | 000 | 000 | 220 | 001 |
| 10 | 000 | 000 | 333 | 033 | 000 | 000 | 121 | 000 |
| 21 | 000 | 233 | 333 | 133 | 000 | 000 | 333 | 133 |
| 24 | 000 | 000 | 333 | 133 | 000 | 000 | 333 | 220 |

- **4B clear** 20 → 18 → 17. Level 21 gained one, level 6 lost one to energy exhaustion. Without questions or repeats, 20 → 18 → 14. One level 2 plan stopped before placement and two level 21 plans omitted the second pickup. Level 9 still scored zero but now had a route violation. No 4B attempt asked a question.
- **4B steps** 17 → 30 → 30, unaided 10 → 30 → 30. Each p7 run had 166 single-action plans and 38 extra zero-distance approaches in 204 turns. Strict stayed 30 throughout. A wholesale rollback risks losing substantial gains.
- **2B** steps 15 → 21 → 19, including level 24 falling from two wins to zero. Strict 24 → 23 → 21, with zone failures 6 → 7 → 9, concentrated losses on 6 and 9. Clear 10 → 8 → 9, unaided 6 → 6 → 7. Level 6 gained a clear win despite losing strict reliability. Vague 4 → 4 → 2 masks losses on 3 and 5. Never pool the two models.

## What remains uncertain

| Explanation | Evidence and discriminating observation |
| --- | --- |
| Last-mentioned dock vs first mapping vs Dock 1 preference | All predict this one first-turn error under some selection strategies. Cross target, mapping and clause order. Count first/last destination choices even in broken plans. A last-dock bias predicts errors especially when the requested color comes first. |
| Object ordering, ID or geometry | Observation code and initial state stayed fixed. Dock 1 comes first in JSON and last in the sentence. Reverse display order alone with grammar held fixed, then swap positions alone. Both original deliveries cost seven. |
| Example imitation or conflicting scope | The held example is followed by “The same delivery avoiding a zone” showing an unheld pickup. Stop guidance coexists with four-action delivery. Missing actions fit interference, but complete wrong deliveries do not reduce to missing actions. Examples contain no numbered dock. Test order, wording and scope separately. |
| Status, occupancy or context length | Initial status names neither dock. Retries choose the free dock but simultaneously change location, occupancy and adjacency. A retry is not an independent replication or proof of corrected reasoning. Isolate status and use fixed recovery boards. |
| Practice selection, model limits or noise | The recovered practice log below has four wordings, each on a different board. It cannot isolate either factor. Level 3 direct and level 5 two-delivery successes argue against universal inability. Three random runs of one wording cannot establish causality. |

### Correction after locating the practice bench

The first offline pass missed the ignored `output/rules-lab/` directory. Its `variants.ts` gave a reversible transformation. The recovered request file matches the entire p7.1 digest, not just a token count. The bench logs retain abbreviated plans without interpretation text, and lack the skill reports’ source stamps. The labels below are the bench labels. Their correspondence to the historical versions is inferred from the code.

| Practice instruction from probe.ts | old | now | order | orderLine |
| --- | ---: | ---: | ---: | ---: |
| L7 · Blue cubes are kept on Dock 1 and red cubes on Dock 2. Kindly put the red cube where it goes. | 3 | 0 | 3 | 3 |
| L13 · Red goes to Dock 2, blue goes to Dock 1. Put the red one in its spot, please. | 0 | 3 | 3 | 2 |
| L8 · The home of cube A is Dock 2 and the home of cube B is Dock 1. Put cube A home. | 3 | 0 | 3 | 3 |
| L11 · Red cubes go on Dock 2 and blue cubes go on Dock 1. Please put the blue cube in the right place. | 0 | 3 | 3 | 3 |

`4b-r6.json` confirms 12/12 for order. Both older variants scored 6/12 on opposite halves. Two cases request the second assignment, one uses letters, one requests blue. Only L13 asks for red with red first using color words. All four preserve the same A→2/B→1 mapping. The bench compares the full final world including energy, unlike campaign goal scoring. The additional pickup reminder (orderLine) scored 11/12. In `4b-r5.json`, all three variants scored 6/8 on a different rule set, failing both “Cube A is a return” trials. These are development results, not holdouts.

The original stop avoided further tuning on a known case. Reordering coincided with more complete first plans and zero restored wins. Do not infer that order fixed pickup or that the model reversed both rules. No correction in the simulator, hidden hint, special-case parser or model change is justified. [Proposed controlled experiment](level4-experiment.md) completed Stage A after approval. No post-fix result exists.

## Reproduce offline

At `f9396d3` with the accompanying scripts and the six original local files, Node 24.14.1, full Git history and installed dependencies, run from the root.

```sh
git diff 5a653ac 1128250 -- src/inference/request.ts
node scripts/eval-freeze.ts
node scripts/replay-dec30.mjs
node scripts/dec30-diagnostics.mjs
npm run fixture
npm run check
npm run build
```

Inputs are `output/browser-skill-*.json` pinned by exact timestamps in the replay script. Under ignored `output/dec30-replay/`, `runs.json` records names, checksums, request hashes and scores. `cases.csv` has all 240 cells. `level4.json` contains all 18 clear attempts, reconstructed observations, grammar, calls, raw responses, interpreted actions, steps and final worlds. `p6-puzzles-1.txt`, `p7-small-steps-1.txt` and `p7-small-steps-2.txt` are the initial messages. `diagnostics.json` is design data only. Keep these files with the originals locally. The scripts alone cannot regenerate model outputs.
