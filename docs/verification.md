# Verification and limitations

Updated January 1, 2027. Tiny Robot is an experimental Windows desktop project. Deterministic checks, historical model observations, and product acceptance are separate evidence.

## Local checks

The [offline campaign capability audit](campaign-capability.md) checks that all 100 levels admit scripted solutions through the compact reply protocol and documents the discrepancies in the historical p7 rules. The current source uses `p8-room-rules-1`. Its regression tests cover factual status, action limits, route selection, avoidance scope, equipment and finish reserves. The p8 Windows Vulkan smoke run used the development harness with Qwen3 4B. All 22 responses parsed, but only held-cube continuation and declining a throw passed among 11 selected cases. Four attempts began with an out-of-reach pickup. The level 4 case used different wording from December and failed before moving. This run had no matched desktop baseline. Neither Gemma nor the Mac build was tested with p8 inference.

Run from the repository root; see [development](development.md) for prerequisites.

| Check | Latest result |
| --- | --- |
| `npm run check` | Passed with TypeScript, 754 tests across 25 files, documentation links and fences |
| `npm run build` | Passed: production browser bundle |
| `npm run fixture` | Passed: 104 deterministic scenarios plus retained cross-turn route history |
| `npm run test:native -- --locked` | Passed: 15 Rust tests on Windows x64 |
| `npm run build:desktop -- --ci -- --offline --locked` | 0.1.4 Windows executable built with the installed toolchain and pinned runtime artifacts |
| `npm run package:windows -- --ci -- --offline --locked` | Unsigned 0.1.4 Windows x64 NSIS preview built with both runtimes, app-local Microsoft C++ libraries, and dependency notices |
| `npm audit` | December 31: no known npm vulnerabilities reported |

The 0.1.4 Windows installer was unpacked and checked against the build inputs. Installation, upgrade and launch on Windows remain unverified. The browser check covered keyboard navigation and goal wording on eight levels at desktop and phone widths.

The 0.1.3 preview keeps the play screen still when a turn ends. This was measured in Chrome with scripted replies on levels 1, 2, 7 and 51, at window sizes from 390x844 to 1920x1080 and with 200% zoom emulated. It was not checked in the packaged desktop app. The 0.1.3 installer was unpacked and its contents checked, but it was not installed or launched.

The 0.1.2 preview changed the robot's fixed rules (prompt `p7-small-steps-2`). They were tested with real models only in the experimental [browser edition](browser-edition.md). The desktop app has not been run with them, on either catalog model. The 0.1.2 installer was unpacked and its contents checked, but it was not installed or launched.

GitHub Actions repeats the first three checks on Linux and the Rust tests on Windows for every pull request and every push to `main`. It downloads no model or llama.cpp runtime and builds no installer, so it does not cover real inference or packaging.

Coverage includes simulator rules, all puzzle witnesses, intermediate saves/replay, comparison reconstruction, observation privacy, response validation, lifecycle/cancellation, equipment effects, renderer microsteps, and React effects. Developer-download checks cover checksum/length rejection, interrupted transfers, HTTP errors, and failed file replacement. Fixtures and synthetic tests do not measure model capability.

The November 30 builds reused the development machine's Rust toolchain, Cargo cache, Windows prerequisites, and pinned runtime files. No models or AI runtimes were downloaded for them; Tauri fetched its pinned NSIS packaging tools. The December 24 Rust tests ran with the bundled runtimes left out of the build configuration, as on GitHub Actions. A previous separate-source install/build also passed on this machine; a clean-machine install remains unverified.

## Windows preview packaging

The preview includes the app, both pinned llama.cpp runtimes, Microsoft C++ redistributable DLLs beside each executable, and original/third-party dependency notices. Models remain separate explicit downloads. The installer is unsigned; see [installation](install.md) for access and requirements.

On December 29, the exact 0.1.1 installer opened the workshop from a fresh app profile on the development Windows desktop. The previous public installer then created two live sample turns. Upgrading to 0.1.1 preserved all four sample save files byte-for-byte. The upgraded app replayed a saved turn from its already-visible opening room. With a checksum-verified Gemma 4 E4B file reused on Vulkan, a new live turn delivered Red cube A with 33 energy and score 1000. All three turns were visible after restart, and closing the app stopped its runtime. The first model load after upgrade took about two minutes on this run.

For the November 30 preview, an installer with the same resources and application source used a separate review name and app-data identity. Both packaged runtimes started with `--version`. The installed review app used a verified Gemma 4 E4B file on Vulkan and completed the documented level 1 instruction with seven microsteps, 33 energy, and score 1000. It saved the turn and score and shut down its runtime on close.

Installation on a clean Windows machine, unsigned-installer acceptance on other systems, model-download delivery, and full-campaign behavior remain unverified.

## Native interaction

The October 30, 2026 Windows review used a separately identified source build with isolated saves. Existing Gemma 4 E4B and Qwen3 files were checked against their pinned SHA-256 values before reuse.

Actual Gemma Vulkan interaction verified level 1 delivery (seven committed microsteps, 33 energy), saved replay, and a saved wording comparison. B deliberately requested the other cube; the evaluator reported the original goal unmet and retained the live best score of 1000. A coached level 31 stage reached its temporary socket with 44 energy; that was partial progress.

A second review copy omitted the Vulkan runtime. The app reported the missing runtime, fell back to CPU, restored the selected model and saved pair after restart, and allowed Stop during generation. Stop retained the instruction and left the initial room and 40 energy unchanged. Resubmission completed the delivery with 33 energy. Both app exits left no Tiny Robot or llama-server process running. These observations belong to that build and bounded journey, not all models, levels, or failure modes. See the [native demonstration](demonstration.md).

Development environment: Windows 11 x64, Ryzen 7 7800X3D, approximately 63 GiB RAM, RTX 5070; Node 24.14.1, npm 11.11.0, Rust 1.99.1. This is one desktop, not representative low-end hardware. A bounded Vulkan smoke check on November 1 passed explicit delivery and held-cube continuation for both catalog models (four attempts, six replies), plus cancellation, restart, authorization, and cleanup probes. This was developer-harness execution, not full native interaction or model qualification.

## Historical model experiment

The run completed October 29, 2026, Pacific time, with llama.cpp **b11669**, prompt **p6-puzzles-1**, `compact/3`, 4096-token context, non-thinking generation, one repeat, and Windows Vulkan. Cases and settings were fixed before the run.

| Cases | Gemma 4 E4B | Qwen3 4B |
| --- | --- | --- |
| Explicitly staged puzzles, levels 31–100 | 70/70 | 70/70 |
| Earlier room/equipment regressions | 2/2 | 2/2 |
| Separate goal-only challenges, at most four turns | **0/14** | **0/14** |

Across 172 attempts and 940 replies, all replies parsed, with no reported transport failure or truncation. Staged cases checked intermediate placements, error-free execution, and the final objective; both models finished level 100 with six energy. Goal-only failures included occupied destinations, omitted pickups, and incorrect plate/receiver sequencing.

The models executed detailed player plans; autonomous puzzle planning remained unreliable. Parsing success is not task success. These mixed results do not establish a fully passed smoke run, model qualification, or educational effectiveness.

The [sanitized result summary](evaluation/puzzles.json) retains per-case failures, settings, executed-source digests, and the original report digest. Its source hashes describe the historical tree, including tools since retired. It omits local paths, logs, and transcripts; it is not a benchmark rerun of the current revision.

To repeat the puzzle experiment with separately fetched artifacts:

```sh
npm run smoke:inference -- --set puzzles --config gemma4-e4b-vulkan,balanced-vulkan --repeats 1
```

New stochastic results can differ. Reports preserve all attempted cases, failures, settings, and timings. `--profile` omits security, cancellation, and restart probes, so it cannot establish a full smoke pass. The historical run observed cancellation, loopback authorization, disabled web/tools, and process cleanup; those bounded probes are not a full security audit.

## Rendered evidence

Earlier production-browser inspection exercised all 100 level options, navigation, clue disclosure/reset, final-level clue absence, equipment rules, keyboard focus, and larger boards. Checks at 1440×900, 640×900, and 390×900 found no horizontal overflow or console/page errors. Scripted renderer checks covered conjunction/memory gates, transfers, and all 124 microsteps of the final vault.

The [README image](images/workshop.jpg) is a browser preview with no model loaded. The [completed vault image](images/vault-scripted.jpg) is explicitly labeled scripted renderer evidence. Native images show selected real inference. See [image provenance](images/README.md) for dates and context.

## Public source content

On November 1, the candidate files and 437 distinct historical blobs across 18 locally reachable commits were scanned for common credential formats, credential-bearing URLs, and personal Windows/Unix paths; no matches were found. That reachable history contained no model weights, executable runtimes, environment files, or private-key files. Commit identities used GitHub noreply addresses. This bounded historical scan does not establish the contents of later commits, unreachable objects, other clones, or remote-only references.

Original source and artwork remain all rights reserved. Dependencies, bundled runtime components, and separately downloaded models retain their own terms; see [LICENSE](../LICENSE) and [third-party notices](../src-tauri/notices/THIRD-PARTY-NOTICES.txt). Public source availability grants no open-source reuse license.

## Open coverage

- The Apple silicon macOS test target has a pinned runtime and a manual CI workflow. Interactive installation, Metal inference, and public-release signing and notarization remain unverified. Linux has no pinned runtime or packaging evidence.
- Low-end hardware and model qualification remain open. Qwen3 is a comparison candidate; both score multipliers are provisional 1.0.
- Newer levels lack complete CPU, installed-native, network-disabled, and intended-user difficulty coverage.
- Accessibility validation remains incomplete, including screen-reader behavior and broader native zoom/high-contrast coverage.
- Clean-machine installation, current full-campaign lifecycle testing, and educational effectiveness remain unverified.
