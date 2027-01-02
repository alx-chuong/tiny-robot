# Browser edition: feasibility record

Working record for a browser-native edition using local WebGPU inference. Updated December 31, 2026. Status: **local play works in Chrome, but Qwen3.5 2B failed the first evaluation.** It met the speed and valid-reply bars and missed every behavior bar. In the separate skill test, Qwen3 4B met every bar and Qwen3.5 2B missed one.

**Default model:** Qwen3 4B Q4_K_M (2.50 GB) since December 31, 2026; before that, Qwen3.5 2B. New players are offered it first, a saved choice is kept, and the other candidates stay under Models. The desktop default is unchanged.

## Assessment

- Live browser play appears technically feasible. Usable quality from a website-sized model is unproven and is the main question.
- Runtime to try first: [wllama](https://github.com/ngxson/wllama) 4.1.0 (MIT), which is llama.cpp compiled to WebAssembly with WebGPU. Fallback: [WebLLM](https://github.com/mlc-ai/web-llm) 0.2.89 (Apache-2.0).
- The game core needs no changes. The gap is the host adapter, model setup and storage.

## What prevents live play today

- `src/inference/host.ts` is the only transport, and every method calls Tauri.
- `src/ui/App.tsx` sets the `browser` setup state when `isNative()` is false, so no model can load.
- The model catalog and sampling settings live in `src-tauri/src/catalog.rs`; saves go through native commands.

`src/domain/`, `src/lessons/`, `src/application/`, `src/rendering/`, the request builder, grammar and parser do not call the host at runtime. A browser host with the same methods is the natural seam. PixiJS is already pinned to WebGL in `src/ui/RoomView.tsx`; it would share the GPU with WebGPU inference.

## Runtime comparison (from source and documentation, not measured)

| | wllama 4.1.0 | WebLLM 0.2.89 |
| --- | --- | --- |
| Model files | GGUF, including the desktop files | Separately compiled MLC builds |
| Current `compact/3` GBNF grammar | Request JSON is passed whole to llama.cpp's chat parser, so `grammar` should work; its TypeScript chat type omits the field | Accepts an EBNF grammar through XGrammar; needs a compatibility test |
| Desktop comparison | Can use the identical model file | Different quantization and runtime |
| Worker, streaming, abort | Yes | Yes |
| Cache | OPFS, resumable | Cache API, IndexedDB or OPFS |
| Known concerns | [Slow Firefox WebGPU](https://github.com/ngxson/wllama/issues/296), [slow PowerVR phones](https://github.com/ngxson/wllama/issues/307) | [Grammar crash](https://github.com/mlc-ai/web-llm/issues/807), [schema memory growth](https://github.com/mlc-ai/web-llm/issues/889) |

Transformers.js 4.4.0 reportedly gained structured output in 4.3. It was not examined further.

wllama defaults to a 1024-token context; the game needs 4096. Its Safari compatibility build is fetched from jsDelivr unless self-hosted.

## Candidate models

Sizes are published file sizes. The upstream Qwen and Gemma 4 repositories declare Apache-2.0. "Local" files are already in ignored `models/`.

| Order | Model | File size | Role |
| --- | --- | ---: | --- |
| 1 | Qwen3 4B Q4_K_M | 2.50 GB, local | Control: same file as desktop |
| 2 | Gemma 4 E2B QAT Q4_0 | 3.35 GB, local | Smaller Gemma |
| 3 | Qwen3 1.7B Q8_0 | 1.83 GB, local | Small-model floor |
| 4 | Qwen3.5 2B Q4_K_M | 1.28 GB, download | Website-sized candidate |
| 5 | Qwen3.5 0.8B Q4_K_M | 0.53 GB, download | Quick-play candidate |

The earlier WebLLM figures match its published catalog: Qwen3 0.6B 352 MB / 1.40 GB, 1.7B 984 MB / 2.04 GB and 4B 2.28 GB / 3.43 GB (download / stated GPU memory).

## Desktop baseline, checked against raw reports

- Both catalog models: 70/70 staged puzzles, 2/2 regressions, 0/14 goal-only. One repeat, b11669, Vulkan, RTX 5070, 4096 context, non-thinking.
- Reply time median / p95: Gemma 4 E4B 954 / 1533 ms; Qwen3 4B 582 / 1047 ms. Largest prompt 1981 tokens; largest reply 228 tokens.
- Qwen3 4B did not ask when it should. An October 29 development run scored 0/3 on each of four ambiguous or missing-information cases; Gemma 4 E4B scored 2/3, 3/3, 1/3 and 0/3 on the same four.
- Gemma 4 E2B, October 24, older prompt, Vulkan: delivery 3/3, continuation 3/3, impossible request 3/3, ambiguity 0/3.

## Hosting requirements

The Gecko Road policy allows `wasm-unsafe-eval` but would block the rest. The play route would need `worker-src blob:` (wllama starts its worker from a blob URL) and `connect-src` for `huggingface.co` and its download hosts. A one-byte request confirmed that Hugging Face allows cross-origin range requests. `X-Frame-Options: DENY` means a standalone page, not an iframe. Cross-origin isolation is needed for multithreaded CPU use, not for the WebGPU path. How Netlify combines a route-specific policy with the site-wide one is unchecked.

Weights would come from their original Hugging Face repositories, not be redistributed.

## Platform support

- Chrome and Edge on Windows and macOS: primary target.
- Safari 26 and Firefox 141 on Windows include WebGPU; speed is unverified.
- Phones: unverified and out of the first experiment.

On the development machine, the desktop app's Chromium 156 pane exposed the RTX 5070 as a hardware adapter with `shader-f16`, subgroups, JSPI and a 2 GiB buffer limit. Installed Chrome 159 later loaded a model on it (see First live run).

## Proposed experiment

1. **Runtime.** Load the local Qwen3 4B file in Chrome and Edge, confirm the GPU backend and grammar, then complete level 1 through the real reducer, simulator and board.
2. **Behavior.** Run the frozen main cases at least three times, with the same Qwen3 4B file on desktop as control. Keep first results.
3. **Small models.** Run the same main cases. Tune request format only if needed, then run the holdout once.
4. **Reliability.** Cancel, reload, interrupted download, missing WebGPU, 50 consecutive turns.

| Measure | Proposed bar |
| --- | --- |
| Replies accepted by `parseReply` | at least 99% |
| Clear instructions, levels 1-6 and everyday wording | at least 95% completed |
| Avoid, leave alone and keep-holding constraints | at least 95% respected |
| Staged play, levels 7-30 | at least 90% |
| Asks when information is missing | at least 80% |
| Declines impossible requests | at least 80% |
| Asks needlessly on clear instructions | at most 10% |
| Turn time on the development GPU | median 3 s, p95 8 s |
| Stop takes effect | within 1 s |
| Animation while generating | p95 frame at most 33 ms |
| Goal-only planning | reported, not a gate |

Proceed if a model of roughly 1.3 GB or less meets the behavior bars. Revise to a larger download or fewer levels if only a larger model does. Stop if none does.

## Prototype

```sh
npm run dev:web
npm run build:web
npm run preview:web
```

`vite.web.config.ts` builds the same app into ignored `dist-web/` and swaps `src/inference/host.ts` for `src/web/browser-host.ts`. The desktop bundle contains no wllama code and the web bundle no Tauri calls. `preview:web` serves the content policy a host would need. Shared changes are limited to the `isLive` check, the `Host` type, and setup and badge text.

| File in `src/web/` | Responsibility |
| --- | --- |
| `browser-host.ts` | The native host's interface: model state, load, generate, cancel, saves |
| `engine.ts` | The only wllama code. Sends the unchanged grammar and refuses a load whose log does not show GPU layers |
| `model-files.ts`, `model-worker.ts`, `sha256.ts` | Pinned downloads, checksum, resume after interruption, attached local files |
| `device.ts` | Explains missing WebGPU, software rendering or other unmet needs |
| `catalog.ts` | Five experiment candidates pinned by revision, length and SHA-256; the first, Qwen3 4B, is the default |

Models and saves use the browser's private storage. A model you already have can be attached for one visit, which avoids a second copy. As on desktop, a verified model that is the saved choice loads automatically on the next visit.

Qwen3.5 2B and 0.8B were downloaded and checksum-verified to `D:/tiny-robot-models/`. They are unsloth conversions, because Qwen publishes no GGUF for them. Their card also suggests a presence penalty of 2, which is omitted because action lists must repeat tokens.

Checked December 30, 2026 in the desktop app's Chromium pane under the content policy: the workshop renders, the RTX 5070 is detected, and a Hugging Face download starts, reports progress, cancels at 33 MB and leaves no file. Automated tests use a scripted engine and are not evidence of inference.

Not yet verified: the game's own Stop button during generation and a completed browser download. There is no Safari compatibility build and no guard against two tabs writing saves.

### First live run

December 30, 2026. Production build served with its content policy; Chrome 159 with an empty profile, Windows, RTX 5070 12 GB. Qwen3 4B Q4_K_M, the desktop control file, was attached rather than downloaded. This is a smoke check of two plays, not evaluation evidence.

| Step | Result |
| --- | --- |
| Checksum of the 2.50 GB file | matched, 35 s |
| Model load and readiness check | 9 s; GPU log check passed; graphics memory rose about 3.1 GB |
| "hey little guy, could you pick up the red box and drop it off on dock 1?" | goal met in one turn, score 1000; 4.3 s reply, first token at 3.1 s |
| "Dock 1 needs the red cube on it. Can you sort that out?" | goal met in one turn, score 1000; 1.5 s reply, first token at 0.2 s |

The slower first reply is probably one-time warm-up; the cause was not isolated. Closing the browser released the graphics memory.

## Evaluation

Frozen December 30, 2026, before any browser model ran.

| Group | Main cases | Holdout cases | Passes when |
| --- | ---: | ---: | --- |
| Clear instructions | 20 | 10 | The named cubes end where asked |
| Constraints | 14 | 9 | Also avoids, leaves alone or keeps holding as asked |
| Missing information | 11 | 6 | Asks about the right thing first, then uses the answer |
| Impossible requests | 11 | 6 | Declines and changes nothing |
| Staged play, levels 7-30 | 28 | 4 | Every turn and the final goal succeed |
| Goal only, levels 31-100 | 14 | 0 | Reported, not a gate |

Of the 98 main cases, 63 are earlier desktop cases, some used to tune the prompt, and 35 are new everyday wording. The 35 holdout cases are all new and stay unrun until tuning is finished. In the new cases, moving any cube the player did not mention is a failure. The earlier cases keep their original scoring.

`tests/eval-suite.test.ts` plays every case with authored replies: a correct answer must pass, and refusing, guessing, unusable replies or acting on an impossible request must fail. This checks the evaluation, not a model.

`scripts/eval-frozen.json` holds digests of the cases, rooms and scoring files, and `npm run check` fails if they change. `node scripts/eval-freeze.ts --write` starts a new evaluation; do not mix its results with earlier ones. Prompt and runtime files may change and are recorded in each report instead.

Browser: `npm run eval:web`, then open `http://localhost:1432/scripts/web-eval/`. Nothing loads until Start. It uses the game's own browser host, saves to `output/` after every attempt, and never ships in a build. This page does not apply the content policy; the game preview does.

Desktop control, same cases and scoring:

```sh
npm run smoke:inference -- --set main --config balanced-vulkan --repeats 3
```

Known differences: the desktop harness fixes sampling seeds and the browser does not. The desktop harness has no configuration for the Qwen3.5 models. The page measures reply and stop times; memory, animation and long sessions still need separate checks.

### Result 1: Qwen3.5 2B, before any tuning

December 30, 2026. Frozen main set, three repeats, 294 attempts, 613 replies, prompt `p6-puzzles-1`, Chrome 159, RTX 5070. The run finished with no errors and the page stayed visible. Report: ignored `output/browser-main-qwen3.5-2b-q4_k_m-2026-12-30T22-14-21-206Z.json`.

| Measure | Result | Bar | Met |
| --- | ---: | ---: | --- |
| Valid replies | 100% | 99% | yes |
| Clear instructions | 33.3% | 95% | no |
| Constraints | 16.7% | 95% | no |
| Missing information | 6.1% | 80% | no |
| Impossible requests | 36.4% | 80% | no |
| Staged play | 10.7% | 90% | no |
| Needless questions | 22.5% | at most 10% | no |
| Goal only | 0% | none | – |
| Reply time, median / p95 | 1.4 s / 3.2 s | 3 s / 8 s | yes |

- **Main mistake:** 356 of 625 planned pick-ups did not move to the cube immediately before. If every failed attempt containing this kind of error had passed instead, clear instructions would reach at most 83% and constraints 64%.
- **Other mistakes:** it asked first in 7 of 33 missing-information attempts, and often left the avoid list empty even when its own summary said it would avoid the strip.
- **Unsteady:** 31 of 84 graded cases passed on some repeats and failed on others. One graded case passed all three times.
- **Stop:** a reply stopped in 15 ms and the next one worked.
- **Level 1 in the game:** one of two wordings succeeded. The other plan tried to place a cube it was not holding.

This run alone cannot separate the model from the browser runtime, because the 2B model has no desktop control.

## Skill test

The evaluation above asks how well a model handles instructions it is given. A game also needs careful prompting to pay off, so `scripts/skill-test.ts` plays ten rooms (levels 1–6, 9, 10, 21, 24) in four styles:

| Style | What the player says |
| --- | --- |
| Vague | The game's own example wording, which leaves something out |
| Clear | The whole goal in everyday words; the robot plans |
| Strict | The player's own plan, one delivery per message, every action listed |
| One step | One action per message |

A scripted player looks at the board, skips what is already done, says each instruction at most three times, then gives up. Crossing a forbidden zone ends the attempt. Bars were set before any run: vague prompts win at most 50% without the robot asking, and the better careful style wins at least 90%. Run it from the evaluation page by choosing Skill test. `scripts/skill-frozen.json` records the frozen version; `node scripts/eval-freeze.ts` checks it.

### First results, before the small-step rules

December 30, 2026. Three repeats, 120 attempts per model, prompt `p6-puzzles-1`, Chrome 159, RTX 5070. Both runs finished without errors.

| Goal met | Qwen3.5 2B (1.28 GB) | Qwen3 4B (2.50 GB) | Bar |
| --- | ---: | ---: | ---: |
| Vague | 13% | 10% | – |
| Vague, robot did not ask | 10% | 10% | at most 50% |
| Clear | 33% | 67% | – |
| Strict | 80% | 100% | – |
| One step | 50% | 57% | – |
| Better careful style | 80% | 100% | 90% |
| Reply time, median / p95 | 1.2 s / 2.4 s | 1.7 s / 3.3 s | 3 s / 8 s |

- **Qwen3 4B met every bar.** With clear prompts it never won levels 9, 10 or 24; with strict prompts it always did.
- **Qwen3.5 2B lost only to forbidden zones when prompted strictly:** 18 of 18 in rooms without them, 6 of 12 in rooms with them. It usually avoided the zone on the first walk and forgot on the second.
- **One step at a time works badly.** Told only to place a cube it was already holding, Qwen3 4B planned a fresh pick-up first in 47 of 75 tries. The fixed rules show whole deliveries as examples, which may encourage this; that is untested.
- **Neither model asks much.** Qwen3 4B never asked a question.
- **Limits:** ten of 100 rooms, one wording per style and a scripted player. This does not measure fun or learning.

### After the small-step rules

These runs tested the historical p7 rules. They instructed the robot to do only what was asked, showed single-action examples, and requested avoidance on every walk. A line derived from the observation repeated what the robot held and stood next to. [The current p8 rules](campaign-capability.md#follow-up-in-source) omit those examples and follow the player's stated avoidance scope. Wording was chosen on separate practice prompts in other rooms, not on this test. The first version (`p7-small-steps-1`) made Qwen3 4B skip pick-ups in level 4, so the examples were reordered (`p7-small-steps-2`) and both models were run again.

| Goal met, 30 attempts each | 2B before | 2B, version 1 | 2B, version 2 | 4B before | 4B, version 1 | 4B, version 2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Vague | 13% | 13% | 7% | 10% | 10% | 10% |
| Clear | 33% | 27% | 30% | 67% | 60% | 57% |
| Strict | 80% | 77% | 70% | 100% | 100% | 100% |
| One step | 50% | 70% | 63% | 57% | 100% | 100% |

- **Qwen3 4B now follows single steps,** every time and without repeats.
- **Level 4 got worse for Qwen3 4B.** Its one clear wording went from 3 of 3 to 0 of 3. Similar practice sentences succeeded 12 of 12, so tuning stopped there rather than fit this sentence. The [offline replay](level4-investigation.md) found that revision 2 picked Dock 1 on each first turn, then named Dock 2 but omitted pickup on every retry. The reason for the first choice remains open.
- **Qwen3.5 2B gained on single steps but still fails the 90% bar.** With strict prompts it wins 18 of 18 in rooms without forbidden zones and 3 of 12 in rooms with them (6 of 12 before).
- **Conditions:** a game was using the graphics card and the page was not always visible during the version 2 runs, so their reply times are not comparable.
- **Not rechecked:** the desktop app shares these rules, and neither it nor the frozen main set has been run with them.

## Regression baseline

December 30, 2026, commit `4d00063` plus this file: typecheck, production build, fixture run and documentation check passed. `tests/artifacts.test.ts` failed once while all checks ran in parallel with a game running (a rejected download's partial file still existed). It then passed twice alone, and the full suite passed 505/505. It also failed in later full runs, including the final one: 528 of 529 passed. A direct check of the unchanged `scripts/download-artifact.ts` reproduced it: the partial file remained after 98 of 264 quickly rejected oversized downloads. Cleanup can run before the file has finished opening. This is an existing developer-tool bug, not fixed here; the browser downloader uses different code.
