import { describe, expect, it } from "vitest";
import type { Generation, RuntimeInfo } from "../src/inference/host.ts";
import type { ModelRequest } from "../src/inference/request.ts";
import { scriptedDelivery } from "../src/lessons/first-room.ts";
import { suites, summarize } from "../scripts/eval-suite.ts";
import { evaluateCase } from "../scripts/evaluate-case.ts";
import { runSuite } from "../scripts/web-eval/run-suite.ts";
import type { Run } from "../scripts/web-eval/run-suite.ts";

// A scripted host: no model, GPU or browser. Only the runner is under test.
const reply = (content: string, status: Generation["status"] = "ok", error: string | null = null): Generation => ({ status, content, error, ms: 5, firstTokenMs: 1, promptTokens: 1, completionTokens: 1 });
const deliver = JSON.stringify({ kind: "plan", interpretation: "Scripted.", actions: scriptedDelivery("cube-a") });
const cases = suites.main.filter(c => ["clear-delivery", "ev-casual"].includes(c.id));
function setup(generate: (request: ModelRequest, n: number) => Generation | Promise<Generation>, load?: () => Promise<RuntimeInfo>) {
  const info: RuntimeInfo = { modelId: "m", sessionId: "s", backend: "webgpu", loadMs: 1, fallbackReason: null };
  const h = { runtime: null as RuntimeInfo | null, unloads: 0, cancelled: [] as string[], saves: [] as Run["ended"][], n: 0, abort: new AbortController() };
  const run = (repeats = 1, save?: () => Promise<void>) => runSuite({ modelId: "m", cases, play: (c, id, seed, send) => evaluateCase(c, id, seed, send), measure: a => summarize(cases, a), repeats, signal: h.abort.signal, log: () => {}, save: save ?? (async r => { h.saves.push(r.ended); }), host: {
    load: load ?? (async () => (h.runtime = info)), unload: async () => { h.unloads++; h.runtime = null; }, cancelLoad: async () => {}, cancelGeneration: async id => { h.cancelled.push(id); },
    generate: async (_s, request) => request.protocol === "stop-probe" ? reply("", "cancelled") : generate(request, h.n++), state: async () => ({ catalog: [], installed: [], runtime: h.runtime, runtimeBuild: "" }) } });
  return { h, run };
}

describe("browser evaluation runner", () => {
  it("checkpoints every attempt, repeats whole passes, probes Stop and unloads", async () => {
    const { h, run } = setup(() => reply(deliver)), result = await run(2);
    expect(result).toMatchObject({ ended: "finished", runtime: { backend: "webgpu" }, measures: { clear: { value: 1, of: 4, met: true } }, stopProbe: { status: "cancelled" } });
    expect(result.attempts.map(a => `${a.seed} ${a.caseId}`)).toEqual(["1 clear-delivery", "1 ev-casual", "2 clear-delivery", "2 ev-casual"]);
    expect(h.saves).toEqual(["running", "running", "running", "running", "running", "finished"]); expect(h.unloads).toBe(1);
  });
  it("records timeouts and errors as failures and keeps going while the model is up", async () => {
    const { run } = setup((_r, n) => n === 0 ? reply("", "timeout") : reply("", "error", "refused")), result = await run();
    expect(result.ended).toBe("finished");
    expect(result.attempts.map(a => [a.score.pass, a.outcome?.kind])).toEqual([[false, "stopped"], [false, "runtime_error"]]);
    expect(result.measures.validReplies).toMatchObject({ value: 0, of: 2 });
  });
  it("ends rather than reloading when the runtime is lost, keeping the failed attempt", async () => {
    const { h, run } = setup(() => { h.runtime = null; return reply("", "error", "device lost"); }), result = await run(3);
    expect(result).toMatchObject({ ended: "runtime lost", error: "device lost" }); expect(result.attempts).toHaveLength(1);
  });
  it("discards the attempt that was interrupted by Stop", async () => {
    const { h, run } = setup((_r, n) => { if (n === 1) h.abort.abort(); return reply(deliver); }), result = await run();
    expect(result.ended).toBe("stopped"); expect(result.attempts).toHaveLength(1); expect(h.cancelled).toEqual(["eval-1"]);
  });
  it("reports a failed load, and never loads when the report cannot be saved", async () => {
    expect(await setup(() => reply(deliver), async () => { throw new Error("No WebGPU."); }).run()).toMatchObject({ ended: "load failed", error: "No WebGPU.", attempts: [] });
    const { h, run } = setup(() => reply(deliver));
    await expect(run(1, async () => { throw new Error("disk full"); })).rejects.toThrow("disk full"); expect(h.runtime).toBeNull();
  });
});
