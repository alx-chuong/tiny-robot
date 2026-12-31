import { describe, expect, it, vi } from "vitest";
vi.mock("@wllama/wllama/esm/wasm/wllama.wasm?url", () => ({ default: "wllama.wasm" }));
import { CATALOG } from "../src/web/catalog.ts";
import { gpuLayers } from "../src/web/engine.ts";
import { validSettings } from "../src/inference/settings.ts";

describe("browser runtime evidence", () => {
  it("counts GPU layers only when the load log names the WebGPU device", () => {
    const device = "llama_model_loader: using device WebGPU (nvidia) (id) - 8000 MiB free";
    expect(gpuLayers([device, "load_tensors: offloaded 25/25 layers to GPU"])).toBe(25);
    expect(gpuLayers([device, "load_tensors: offloaded 0/25 layers to GPU"])).toBe(0);
    expect(gpuLayers(["load_tensors: offloaded 25/25 layers to GPU"])).toBe(0);
    expect(gpuLayers([])).toBe(0);
  });
  it("pins every candidate to an immutable file with recordable settings", () => {
    expect(new Set(CATALOG.map(m => m.bytes)).size).toBe(CATALOG.length); // attached files are matched by length
    for (const m of CATALOG) {
      expect(m.url).toMatch(/^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\/[^/]+\.gguf$/);
      expect(m.sha256).toMatch(/^[0-9a-f]{64}$/); expect(validSettings(m.settings)).toBe(true);
    }
  });
});
