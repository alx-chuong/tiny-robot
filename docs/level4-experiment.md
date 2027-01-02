# Level 4 experiment proposal

This historical study compares prompts through `p7-small-steps-2`. For the later example-free prompt see the [campaign audit](campaign-capability.md). Historical replay scripts require the source at `f9396d3` with these investigation scripts and the original local recordings.

January 1, 2027 · [Stage A completed](level4-stage-a.md) after approval for 768 calls. B and C remain proposals. [Offline evidence](level4-investigation.md). These are proposed decision thresholds, not measured performance or product commitments.

## A · Reproduce and discriminate

Compare the exact p6 and p7.2 builders against the same current browser runtime. Use both catalog Q4_K_M models, one loaded at a time. No invented p7.1 baseline. First confirm the historical level 4 messages and grammar match the replay byte for byte. Check attached local files through the normal verified host. No downloads. Keep model settings, template, context, non-thinking and streaming fixed. No desktop comparison in this budget.

[Offline generator](../scripts/dec30-diagnostics.mjs) verified 64 distinct state/instruction pairs. Reset to the specified state for every call. Three randomized blocks per model and prompt, one reply per case per block, no player retries or answers. **768 calls**. Shuffle case order with a logged scheduling seed. Alternate prompt order within pairs, reverse starting order each block. Record actual request, grammar, raw output, actions, errors, frames, final world, versions, hashes, environment, order and timings. The scheduling seed does not control sampling. Keep the tab visible, no concurrent GPU jobs. Stop on runtime loss, missing logs, changed settings, hidden tab or budget exhaustion. Preserve incomplete data and do not silently replace failures.

| Group | Cases | Comparison |
| --- | ---: | --- |
| L4 and L5 layouts | 32 | Red or blue first × red assigned 1 or 2 × request red or blue × indirect or explicit destination × two boards. L5 starts beside red. |
| Reversed dock array | 8 | Same L4 indirect pairs. Build public JSON from the reordered board and keep the original equivalent grammar byte-identical so enum order cannot explain a shift. |
| Swapped dock cells | 8 | Same IDs, list order and mappings. Tests spatial preference. |
| Recovery | 8 | Same words after a legal delivery to the other dock. Not a pure adjacency manipulation. |
| Steps | 8 | Each color, four isolated states before walk, pickup, carrying walk and placement. |

For example, compare “Blue cubes go to Dock 1 and red cubes go to Dock 2. Please put the red cube where it belongs.” with the original. Then change only the requested color, or only the final reference to “on Dock 2.” With two bijective pairs, clause order and mapping jointly determine number order. All combinations occur but these are not three independent factors. Direct wording also repeats the destination. Do not claim a pure recency effect from that comparison.

**Primary** is first-reply, error-free delivery of just the requested cube to the requested dock, empty hand, other cube untouched throughout. Require no unrelated pickup or placement. Use the real parser and simulator. Compare committed facts to an independent test expectation derived from the player instruction, never the campaign goal for counterfactual cases. Record campaign outcomes separately on real skill attempts. Pass only the allowlisted observation and player words to the builder. Never pass the entire diagnostic row.

**Secondary** report first proposed placement by dock number, first/last clause, array position and physical side, wrong cube, absent/conflicting destinations, missing prerequisites, execution failures, questions, refusals and invalid replies. Keep no-placement replies in denominators. Score steps by requested effect with no extra committed action, plus exact tuple compliance separately. Report conditional breakdowns on the same case pairs. A move toward the last clause across both mappings supports recency. Following the array or position after reversal supports that specific bias. A destination shift without a pickup shift differs from a recovery-only effect.

**Stop after A for review.** Flag replication if 4B p6 beats p7.2 by at least two of three on the known case or by at least 10 percentage points on the other 15 indirect base cases (45 calls per arm). If neither, report non-replication before spending more. Flag potential mechanisms at 15 points of paired difference in the predicted measure on the eight matched triples, requiring the same direction under both mappings. Treat weaker or conflicting signals as inconclusive. Retain direct and step controls even when they favor p7.2.

## B · Isolate prompt changes, then develop

Only after approval. Use the eight L4 indirect and eight recovery cases for 4B. Three blocks, fresh p7.2 control and five independent variants, **288 calls**. Each starts from p7.2. Keep all unrelated bytes fixed. Log a distinct experimental version for each arm.

1. Omit the status line.
2. Move the unheld delivery example before the walk example without changing its text.
3. Delete only the paragraph beginning “Do only what the instruction asks”.
4. Change only “The same delivery avoiding a zone” to “Deliver an unheld cube avoiding a zone”.
5. Replace only the holding paragraph with the p6 paragraph beginning “Each move_to only walks”, omitting the duplicated first sentence.

Compare missing pickups, wrong destinations and complete deliveries separately. Deletions also change length. These are component tests, not proof of internal reasoning or interactions. No combining winning edits. Advance at most one variant with at least four more successes across 48 calls, improvement outside the known sentence, no decline on either 24-call group and fewer errors in the implicated category. Rank by gains outside the known pair, then smallest text diff. If none qualifies, stop. New wording, interactions or a different intervention require a new plan.

Before B, freeze a separate **development** set of 32 cases, two equivalent paraphrase families × eight mapping combinations × both layouts, all indirect. Use one rule-first family (“The dock for red is …”) and one request-first family (“Please deliver only … Here are the assignments …”). No diagnostic strings. Compare finalist and fresh p7.2, three blocks on each model, **384 calls**. Require at least 10 extra 4B successes out of 96, a positive change in both families, and at most three lost 2B wins in aggregate. Stop on failure. Do not retune on this set.

## C · Independent validation

Freeze the candidate, scorer, approval thresholds and case hashes before any validation output. Give the proposed shared rule a unique prompt version and add request/observation regression tests. No model-specific correction. Run the following on p7.2 and the finalist separately for each model.

- Frozen skill suite, three full passes per arm, 480 attempts, roughly 1,550 replies, **cap 2,000** including retries. Preserve original stopping logic. Require 4B known case ≥2/3, 4B strict and steps each ≥29/30 both overall and unaided. For each model allow at most one fewer overall and one fewer unaided win per style versus concurrent control, excluding the known case from clear. No new two-win drop in any case, no increase in strict or step forbidden crossings, no more than one added clear crossing, and no decline greater than one combined clear win on multi-delivery rooms 5, 6, 9, 10, 21 and 24. Keep vague unaided ≤50%. Report exact step compliance and investigate any extra committed actions.
- Freeze 12 independent controls before B, four missing-information, four impossible, four clear. Three blocks, **144 single replies**. Require specific useful questions, appropriate refusals and absence of unnecessary questions respectively. Blind-review semantic answers. Allow at most one lost correct response per 12 in each category per model. Report absolute weakness even if unchanged. Require ≥99% valid replies per model and arm across validation.
- Only after those gates, independently author **48 unseen indirect holdouts** after candidate lock, three new phrasing families × eight assignments/orders/targets × two new feasible arrangements. Keep text and boards sealed from tuning, disallow duplicates, preflight reachability, hash before inference and reveal results only at the end. No holdout cases have been authored or inspected here. Leave the existing frozen browser holdout alone. Five blocks × two arms × two models = **960 calls**. Require ≥24 more 4B wins out of 240, positive change in at least two families, no family losing more than four wins, and ≤7 net lost 2B wins out of 240. Record all per-case changes locally, including improvements and declines. A failed holdout is spent.

Any missed gate pauses adoption for Alex's decision with absolute counts, tradeoffs and examples. No optional extra repeats. After an approved change run repository checks, fixture, browser build and separately authorized desktop inference smoke per the agent guide. No desktop calls, downloads, publication or CI included here.

## Precision and cost

Each 3/3 or 0/3 has a two-sided exact 95% interval of roughly 29–100% or 0–71% even assuming independent draws. A two-sided Fisher comparison of 3/3 and 0/3 gives 0.10 before accounting for selection among many cases. Repeated calls share wording, boards, caches and runtime. Never count retries as independent trials. Show paired case deltas, wins/losses/ties and intervals from resampling case pairs with repeats together, stratified by family, plus leave-one-family-out results. Even 240 independent replies per arm near 50% would give about ±9 points on a difference. Clustering can widen this. Small regression allowances are engineering screens and cannot establish statistical equivalence.

Historical summed response time divided by counts was about 1.8–2.3 s for 4B and 1.3 s for 2B. The last run was confounded. Allow roughly **20–30 minutes for A**, **about 4,100 total calls if all stages proceed** (cap 4,544), roughly **2–2½ hours** serial including loading and logging if throughput holds. These are planning estimates, not guarantees. Only A is requested now.
