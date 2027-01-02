# Stage A · What the same words did on different boards

This historical study compares prompts through `p7-small-steps-2`. For the later example-free prompt see the [campaign audit](campaign-capability.md). Historical replay scripts require the source at `f9396d3` with these investigation scripts and the original local recordings.

January 1, 2027 Pacific · [Study design](level4-experiment.md) · [Original investigation](level4-investigation.md)

## Qwen3 4B

**Both replication criteria passed.** On the known instruction, the original prompt delivered red to Dock 2 three times. The current prompt delivered it to Dock 1 three times. On the other 15 indirect cases, performance fell from 45/45 to 39/45, down 13.3 percentage points against a 10-point threshold. All three cases with losses were on the level 5 layout. None of their plans named the wrong destination.

| Fixed wording, current prompt | First placement proposed | Delivered correctly |
| --- | --- | ---: |
| Original board | Dock 1 | 0/3 |
| Reverse dock array in JSON only, identical grammar | Dock 2 | 3/3 |
| Swap dock coordinates only | Dock 2 | 3/3 |
| Level 5 layout, robot beside red | Dock 2 | 0/3 |
| Original layout after wrong delivery | Dock 2 | 0/3 |

The first three variants all used 934 input tokens. The last two produced the same plan on all six calls.

```json
{"kind":"plan","interpretation":"Move to red cube and place it in Dock 2","actions":[["move_to","cube-a",[]],["place","dock-2"]]}
```

The robot is empty-handed and already beside red. The walk does nothing, then placement fails. Seeing the correct dock in the reply would have overstated the player's success.

### Every 4B loss against p6

Each row starts at 3/3. “First” is the first color in the player's rule. The other 57 cases retained 3/3 on the primary measure.

| Board and reference | First | Red assigned | Requested | p7.2 | Failure |
| --- | --- | --- | --- | ---: | --- |
| L4 indirect | red | 2 | red | 0 | Three complete deliveries to 1 |
| L5 indirect | red | 2 | red | 0 | Three empty-handed placements |
| L5 indirect | red | 1 | red | 1 | One empty-handed placement, one walk only |
| L5 indirect | blue | 2 | red | 2 | One pickup without delivery |
| L5 direct | red | 1 | red | 2 | One pickup without delivery |
| Recovery | red | 1 | red | 0 | Three empty-handed placements |
| Recovery | red | 2 | red | 0 | Three empty-handed placements |

### Which hypotheses survived?

- **List or position sensitivity on one case.** Each intervention gained 3/24 (12.5 points) against L4 indirect, all from one mapping. Neither reached the planned 15-point criterion across both mappings. Reversing fields is a poor candidate for a general fix.
- **Recency alone predicts too many mistakes.** When the requested color came first, only 3/24 indirect replies selected the last dock, all on the known case. Twenty chose the right dock and one omitted placement. When requested second, 23/24 chose the right dock and one omitted placement. The difference in completions (16/24 vs 23/24) combines planning with selection. Dock 1 and last-mentioned choices each rose from 24 to 26 out of 48. There is no broad reversal.
- **Incomplete plans replicate beyond the original.** In recovery the original prompt succeeded 24/24 and the revised one 18/24. All 24 revised replies named the correct dock. Pickup omissions rose by 25 points under each mapping. On L5 indirect they rose by 2/12 and 3/12 respectively. Both exceed the predeclared 15-point screen. On L5, direct references recovered five net wins out of 24 over indirect, with gains under both mappings.
- **Adjacency and identity remain entangled.** All nine indirect base losses requested red (15/24 versus blue 24/24). Red always means cube A, appears first in JSON and starts adjacent on L5. Recovery trials start adjacent for either color, yet only red-first requests for red failed. Adjacency alone is insufficient. The status sentence, scope language and examples still vary together across p6 and p7.2.
- **The simple steps do not overturn the skill benchmark.** On eight isolated steps both achieved 24/24 requested effects. Exact one-action tuples rose from 12 to 24. The longer skill suite tests more rooms and sequences. These results cannot justify reverting the full prompt.

### Uncertainty

Across 16 indirect base pairs the change was −18.8 points (four cases worse, twelve tied). Resampling case pairs within board 10,000 times gives a descriptive 95% range of −37.5 to −4.2 points. Excluding the known sentence gives −26.7 to 0. Taking out L4 leaves −25 points and taking out L5 leaves −12.5. These are related templates with three draws apiece. The intervals cannot cover unseen wording, and constant outcomes within a group give artificially narrow intervals. No claims of statistical equivalence.

## Both models, one reply per trial

| Measure | 4B p6 | 4B p7.2 | 2B p6 | 2B p7.2 |
| --- | ---: | ---: | ---: | ---: |
| L4 indirect, including known | 24/24 | 21/24 | 4/24 | 1/24 |
| L5 indirect | 24/24 | 18/24 | 2/24 | 5/24 |
| L4 direct | 24/24 | 24/24 | 8/24 | 5/24 |
| L5 direct | 24/24 | 23/24 | 5/24 | 1/24 |
| Reversed array | 24/24 | 24/24 | 4/24 | 3/24 |
| Swapped locations | 24/24 | 24/24 | 6/24 | 1/24 |
| Recovery | 24/24 | 18/24 | 3/24 | 5/24 |
| Step effect | 24/24 | 24/24 | 12/24 | 21/24 |
| Step exact tuples, same trials | 12/24 | 24/24 | 7/24 | 18/24 |

The known case went 1/3 → 0/3 for 2B. Its three revised replies all picked Dock 2 and skipped pickup. Two simply said `[["place","dock-2"]]`. The third walked to the dock before trying to place. Scoring only the destination would reverse the story.

The two layouts cancelled out for indirect 2B deliveries (6/48 in both arms, four cases improved, three worsened, nine tied). Direct delivery fell from 13/48 to 6/48 despite 33 correct first placement targets in each arm. Plans lacking pickup rose from 16 to 25 of those 48 trials. On swapped locations, 2B declined under both assignments with 5/24 net losses. This is a prompt difference within that layout. Comparing swapped vs original L4 within p7.2 gives 1/24 for each. There is no evidence here that changing the board representation would solve either model's difficulty.

All responses parsed. In 192 trials per arm, 4B only returned plans. 2B returned 49 → 56 questions and 6 → 2 refusals. These were feasible instructions, with no answers allowed. This study cannot assess asking when information is actually missing. It also did not test forbidden zones, compound deliveries or multi-turn play.

## Engineering decision

Keep p7.2 in place during investigation. A full rollback would give up nine 2B step successes here, halve 4B exact step compliance and risk the historical skill gains. A destination-only fix misses thirteen of the sixteen 4B failures. Prioritize separating the effect of status, example placement and stop/holding language on omitted actions from their effect on dock selection.

The proposed B screen still fits the observed two failure modes. Retain its 288-call 4B cap, with a fresh p7.2 control. Record gains on the three affected case IDs separately. Its original improvement threshold of four out of 48 is low relative to just nine recoverable losses at today's rate. Passing advances one variant to independent development testing only. Require that later validation also recheck the observed L5 losses and 2B direct deliveries before adopting anything. No new candidate was tested or selected here.

## Run record

- `f9396d3` plus local investigation files. RTX 5070, driver 621.40, HeadlessChrome 159, wllama 4.1.0 b13358-08c00f2, verified local Q4_K_M files, same catalog sampling as December. 4B 16:28:50–16:39:55, 2B 16:40:58–16:48:34 Pacific, excluding attachment and checksum. Both unloaded. No downloads.
- Three shuffled passes, scheduling seed 20261230. Same schedule across models. Alternating arm order within each pass. Sampling itself was unseeded. No hidden page flags, lost runtimes, extra calls or replacement trials. Workspace hashes for the run files matched at both ends. The scheduled request and exact reply are logged for every trial.
- Live Vite preflights hit page timeouts before loading any model. The final harness used a local in-memory Vite build in a fresh Chrome session, with Playwright serving assets and blocking external requests. A test-only transform runs the first scheduled generation in the normal host's load path instead of an extra readiness question. Its result counts. The remaining 383 calls per model use host.generate. No production source was changed. This differs from December's warm-up and foreground browser.
- Both original builders reproduced the saved reconstruction of the known messages and grammar byte for byte. First-turn token counts also matched December. Only the list intervention fixes grammar order to the original board while reversing the visible dock array.
- An offline replay independently passed all 768 replies through the game's reducer. Parsed plans, simulator frames, execution errors and final worlds matched. Counterfactual goals were evaluated against the player's requested delivery. No campaign goal was supplied to inference. The scorer also passed synthetic controls on all 64 cases. An initial analysis counted absent exact-step fields as numbers, producing null in a summary field. Recomputing from unchanged logs with a boolean count fixed the summary. No live calls were repeated.
- Per-model files in ignored `output/stage-a/` include metadata and schedule (`4b.json`, `2b.json`), raw replies and traces (`.jsonl`), started ledgers, end provenance, SHA-256 and grouped statistics (`-summary.json`), and all case changes (`-cases.csv`). CSV triplets show the first proposed dock in block order, with a dash for no placement. A single case's resampled interval has no inferential value.

### Offline checks

```sh
node scripts/check-stage-a.mjs
node scripts/analyze-stage-a.mjs 4b 2b
```

Use the saved local evidence and dependencies. The analyzer expects complete, unchanged reports. For reproducibility, the **historical live invocation** was `node scripts/stage-a.mjs <4b|2b> <Playwright index.mjs> <catalog GGUF path> run`, once per model after the offline preparation in the investigation report. The runner uses an existing local Playwright installation outside project dependencies. It refuses to replace the original results. Any further live runs require a separate decision.
