import { afterEach, describe, expect, it, vi } from "vitest";
import { checkDevice } from "../src/web/device.ts";

const adapter = (isFallbackAdapter = false) => ({ info: { vendor: "nvidia", architecture: "blackwell", isFallbackAdapter }, features: new Set(["shader-f16"]) });
const browser = (o: { secure?: boolean; gpu?: unknown; jspi?: boolean; storage?: boolean }) => {
  vi.stubGlobal("isSecureContext", o.secure ?? true);
  vi.stubGlobal("navigator", { storage: o.storage === false ? undefined : { getDirectory: () => {} }, gpu: "gpu" in o ? o.gpu : { requestAdapter: async () => adapter() } });
  vi.stubGlobal("WebAssembly", o.jspi === false ? {} : { Suspending: class {} });
};
afterEach(() => { vi.unstubAllGlobals(); });

describe("device check", () => {
  it("accepts a hardware adapter and names it", async () => {
    browser({}); expect(await checkDevice()).toEqual({ ok: true, gpu: "nvidia blackwell", shaderF16: true });
  });
  it.each([
    ["an insecure page", { secure: false }, "https"], ["no private storage", { storage: false }, "store"], ["no WebGPU", { gpu: undefined }, "WebGPU"],
    ["no promise integration", { jspi: false }, "WebAssembly"], ["no adapter", { gpu: { requestAdapter: async () => null } }, "graphics card"],
    ["a failing adapter request", { gpu: { requestAdapter: async () => { throw Error("blocked"); } } }, "graphics card"],
    ["software rendering", { gpu: { requestAdapter: async () => adapter(true) } }, "software"],
  ])("explains %s", async (_name, setup, text) => {
    browser(setup); expect(await checkDevice()).toMatchObject({ ok: false, reason: expect.stringContaining(text) });
  });
});
