import { DECODING } from "../inference/contract.ts";
import type { CatalogModel } from "../inference/host.ts";

// Browser experiment candidates, pinned by immutable URL, byte length and
// SHA-256. Being listed is not a claim of quality or compatibility.
type Entry = Readonly<{ id: string; name: string; tier: string; repo: string; revision: string; file: string; bytes: number; sha256: string;
  temperature: number; topP: number; topK: number; minP: number; note?: string }>;
const model = (e: Entry): CatalogModel => ({
  id: e.id, name: e.name, tier: e.tier, bytes: e.bytes, sha256: e.sha256, file: e.file,
  url: `https://huggingface.co/${e.repo}/resolve/${e.revision}/${e.file}`, source: `${e.repo} revision ${e.revision}`,
  license: "Apache-2.0", licenseUrl: `https://huggingface.co/${e.repo}`, multiplier: 1,
  note: e.note ?? "Browser experiment candidate. Not yet evaluated in a browser.",
  settings: { temperature: e.temperature, topP: e.topP, topK: e.topK, minP: e.minP, contextTokens: 4096, maxOutputTokens: 768, thinking: false, decoding: DECODING },
});
// Qwen3.5's card also suggests presence_penalty 2. It is left out: action
// lists must repeat tokens, and saved settings have no field to record it.
const qwen35 = { temperature: 1, topP: 1, topK: 20, minP: 0 }, qwen3 = { temperature: 0.7, topP: 0.8, topK: 20, minP: 0 };

// The first entry is the one a new player is offered.
export const CATALOG: readonly CatalogModel[] = [
  model({ id: "qwen3-4b-q4_k_m", name: "Qwen3 4B", tier: "Recommended", repo: "Qwen/Qwen3-4B-GGUF", revision: "bc640142c66e1fdd12af0bd68f40445458f3869b",
    file: "Qwen3-4B-Q4_K_M.gguf", bytes: 2_497_280_256, sha256: "7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5", ...qwen3,
    note: "Works best when you give it every step. In browser tests on one computer it finished every test room that way, but only about half the time when told just the goal." }),
  model({ id: "qwen3.5-2b-q4_k_m", name: "Qwen3.5 2B", tier: "Website-sized candidate", repo: "unsloth/Qwen3.5-2B-GGUF", revision: "f6d5376be1edb4d416d56da11e5397a961aca8ae",
    file: "Qwen3.5-2B-Q4_K_M.gguf", bytes: 1_280_835_840, sha256: "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223", ...qwen35 }),
  model({ id: "qwen3.5-0.8b-q4_k_m", name: "Qwen3.5 0.8B", tier: "Quick-play candidate", repo: "unsloth/Qwen3.5-0.8B-GGUF", revision: "6ab461498e2023f6e3c1baea90a8f0fe38ab64d0",
    file: "Qwen3.5-0.8B-Q4_K_M.gguf", bytes: 532_517_120, sha256: "bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517", ...qwen35 }),
  model({ id: "qwen3-1.7b-q8_0", name: "Qwen3 1.7B", tier: "Comparison candidate", repo: "Qwen/Qwen3-1.7B-GGUF", revision: "90862c4b9d2787eaed51d12237eafdfe7c5f6077",
    file: "Qwen3-1.7B-Q8_0.gguf", bytes: 1_834_426_016, sha256: "061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a", ...qwen3 }),
  model({ id: "gemma-4-e2b-it-qat-q4_0", name: "Gemma 4 E2B", tier: "Comparison candidate", repo: "google/gemma-4-E2B-it-qat-q4_0-gguf", revision: "675cff42a74c774d6cb76f76d8eacb49b48c9b93",
    file: "gemma-4-E2B_q4_0-it.gguf", bytes: 3_349_516_256, sha256: "fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634", temperature: 1, topP: 0.95, topK: 64, minP: 0.05 }),
];
