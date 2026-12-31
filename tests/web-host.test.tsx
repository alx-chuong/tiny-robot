// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { World } from "../src/domain/world.ts";
import type { ModelRequest } from "../src/inference/request.ts";
import { scriptedDelivery } from "../src/lessons/first-room.ts";
import type { Completion } from "../src/web/engine.ts";

// The browser host over a scripted engine; no model, GPU or WebAssembly runs.
const fake = vi.hoisted(() => ({ complete: null as unknown as (c: Completion) => Promise<void>, exits: 0, requests: [] as Completion[], device: { ok: true } as object,
  start: null as (() => void) | null, pending: [] as (() => void)[] }));
vi.mock("../src/web/catalog.ts", () => ({ CATALOG: [{ id: "tiny", name: "Tiny", tier: "Test", url: "https://huggingface.co/x", bytes: 4, sha256: "abc", file: "tiny.gguf", source: "Test",
  license: "Apache-2.0", licenseUrl: "https://huggingface.co/x", multiplier: 1, note: "Test.",
  settings: { temperature: 1, topP: 1, topK: 20, minP: 0, contextTokens: 4096, maxOutputTokens: 768, thinking: false, decoding: "compact/3" } }] }));
vi.mock("../src/web/device.ts", () => ({ checkDevice: async () => fake.device }));
vi.mock("../src/web/engine.ts", () => ({ RUNTIME_BUILD: "test", startEngine: async () => ({
  complete: async (c: Completion) => {
    if (c.maxTokens === 16) c.onText('{"ok":true}'); else { fake.requests.push(c); await fake.complete(c); }
    return { promptTokens: 1, completionTokens: 1 };
  }, exit: async () => { fake.exits++; } }) }));
vi.mock("../src/inference/host.ts", () => import("../src/web/browser-host.ts"));
vi.mock("pixi.js", () => ({ Application: class {
  canvas = document.createElement("canvas"); renderer = { resize: vi.fn() };
  destroy() { this.canvas.remove(); }
  init() { return new Promise<void>(resolve => { fake.start = resolve; }); }
} }));
vi.mock("../src/rendering/scene.ts", () => ({ RoomScene: class {
  destroy() {} setOptions() {} setMood() {} layout() {} snap() {}
  present(_world: World, _animate: boolean, done: () => void) { fake.pending.push(done); }
  headPoint() { return { x: 0, y: 0 }; }
} }));
const { host } = await import("../src/web/browser-host.ts");
const { App } = await import("../src/ui/App.tsx");

// Just enough of the browser's private file system.
type Dir = Map<string, Dir | string>;
const missing = () => new DOMException("Not found", "NotFoundError");
const handle = (dir: Dir): object => ({
  getDirectoryHandle: async (name: string) => { if (!dir.has(name)) dir.set(name, new Map()); return handle(dir.get(name) as Dir); },
  getFileHandle: async (name: string, o?: { create?: boolean }) => {
    if (!dir.has(name)) { if (!o?.create) throw missing(); dir.set(name, ""); }
    return { getFile: async () => new File([dir.get(name) as string], name),
      createWritable: async () => { let next = ""; return { write: async (s: string) => { next += s; }, close: async () => { dir.set(name, next); } }; } };
  },
  removeEntry: async (name: string) => { if (!dir.delete(name)) throw missing(); },
});
let disk: Dir;
const files = (name: string) => disk.get(name) as Dir;
const abortable = (c: Completion) => new Promise<void>((_, reject) => c.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
const request = { messages: [{ role: "user", content: "hi" }], grammar: "root ::= \"x\"", maxOutputTokens: 768 } as unknown as ModelRequest;

beforeEach(() => {
  disk = new Map<string, Dir | string>([["models", new Map([["tiny.gguf", "GGUF"], ["tiny.gguf.verified", "abc"]])]]);
  Object.defineProperty(navigator, "storage", { configurable: true, value: { getDirectory: async () => handle(disk), estimate: async () => ({ quota: 1e9, usage: 0 }) } });
  fake.exits = 0; fake.requests.length = 0; fake.pending.length = 0; fake.device = { ok: true };
  fake.complete = async c => { c.onText("reply"); };
});
afterEach(async () => { await host.unload(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("browser model host", () => {
  it("offers only a complete file whose checksum was recorded", async () => {
    expect((await host.state()).installed).toEqual(["tiny"]);
    files("models").set("tiny.gguf.verified", "other");
    expect((await host.state()).installed).toEqual([]);
    files("models").set("tiny.gguf.verified", "abc"); files("models").set("tiny.gguf", "GG");
    expect((await host.state()).installed).toEqual([]);
    await expect(host.load("tiny")).rejects.toThrow("not downloaded and verified");
  });

  it("explains an unsupported device instead of loading", async () => {
    fake.device = { ok: false, reason: "No WebGPU." };
    await expect(host.load("tiny")).rejects.toThrow("No WebGPU.");
    await expect(host.download("tiny")).rejects.toThrow("No WebGPU.");
  });

  it("passes the game's messages, grammar and pinned settings to the engine", async () => {
    const info = await host.load("tiny");
    expect(info).toMatchObject({ modelId: "tiny", backend: "webgpu" });
    expect(await host.generate(info.sessionId, request)).toMatchObject({ status: "ok", content: "reply", completionTokens: 1 });
    expect(fake.requests[0]).toMatchObject({ messages: request.messages, grammar: request.grammar, maxTokens: 768, settings: { topK: 20 } });
    await expect(host.generate("older-session", request)).rejects.toThrow("no longer loaded");
  });

  it("cancels only the named request, then accepts another", async () => {
    const info = await host.load("tiny"); fake.complete = abortable;
    const reply = host.generate(info.sessionId, request, 768, "first");
    await host.cancelGeneration("someone-else");
    await expect(host.generate(info.sessionId, request)).rejects.toThrow("busy");
    await host.cancelGeneration("first");
    expect(await reply).toMatchObject({ status: "cancelled" });
    fake.complete = async c => { c.onText("again"); };
    expect(await host.generate(info.sessionId, request)).toMatchObject({ status: "ok", content: "again" });
  });

  it("times out, bounds replies, and unloads after a runtime crash but not a refused request", async () => {
    const info = await host.load("tiny");
    vi.useFakeTimers(); fake.complete = abortable;
    const slow = host.generate(info.sessionId, request); await vi.advanceTimersByTimeAsync(60_000);
    expect(await slow).toMatchObject({ status: "timeout" });
    vi.useRealTimers();
    fake.complete = c => { const end = abortable(c); c.onText("x".repeat(17 * 1024)); return end; };
    expect(await host.generate(info.sessionId, request)).toMatchObject({ status: "error", error: "Reply is oversized." });
    fake.complete = async () => { throw Object.assign(new Error("too long"), { type: "inference_error" }); };
    expect(await host.generate(info.sessionId, request)).toMatchObject({ status: "error", error: "too long" });
    expect((await host.state()).runtime).not.toBeNull();
    fake.complete = async () => { throw Object.assign(new Error("device lost"), { name: "RuntimeError" }); };
    expect(await host.generate(info.sessionId, request)).toMatchObject({ status: "error", error: "device lost" });
    expect((await host.state()).runtime).toBeNull(); expect(fake.exits).toBe(1);
  });

  it("keeps records across visits and sets a damaged one aside", async () => {
    expect(await host.readStore("progress")).toEqual({ json: null, notice: null });
    await host.writeStore("progress", '{"version":1}');
    expect(await host.readStore("progress")).toEqual({ json: '{"version":1}', notice: null });
    files("saves").set("progress.json", "{oops");
    expect(await host.readStore("progress")).toMatchObject({ json: null, notice: expect.stringContaining("set aside") });
    expect(files("saves").get("progress.damaged.json")).toBe("{oops");
  });
});

describe("the real game over the browser host", () => {
  let container: HTMLDivElement, root: Root;
  const settle = async () => { for (let i = 0; i < 200 && fake.pending.length > 0; i++) await act(async () => { fake.pending.shift()!(); }); };
  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div"); document.body.append(container); root = createRoot(container);
    await act(async () => { root.render(<App />); });
    await act(() => fake.start!());
    await vi.waitFor(async () => { await act(async () => {}); expect(container.querySelector(".badge")!.textContent).toContain("Graphics card"); });
    await settle();
  });
  afterEach(async () => { await act(() => root.unmount()); container.remove(); });
  const submit = async (text: string, button: string) => {
    const box = container.querySelector<HTMLInputElement>('.command input[type="text"]')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, text); box.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { [...container.querySelectorAll("button")].find(b => b.textContent === button)!.click(); });
    await settle();
  };

  it("asks, takes an answer, executes the plan, scores and saves the turn", async () => {
    const replies = [{ kind: "clarify", question: "Which cube?", optionIds: ["cube-a"] }, { kind: "plan", interpretation: "Deliver A.", actions: scriptedDelivery("cube-a") }];
    fake.complete = async c => { c.onText(JSON.stringify(replies.shift())); };
    await submit("Take a cube to the dock", "Run");
    expect(container.querySelector(".question")?.textContent).toBe("Which cube?");
    await submit("The red one", "Reply");
    expect(container.querySelector(".score")?.textContent).toContain("1000");
    const sent = JSON.stringify(fake.requests.map(r => r.messages));
    expect(sent).toContain("Take a cube to the dock"); expect(sent).toContain("Answer: The red one");
    const goal = container.querySelector(".goal-text")!.textContent!.replace(/\u00a0/g, " ");
    expect(goal.length).toBeGreaterThan(10); expect(sent).not.toContain(goal);
    await vi.waitFor(() => { const saved = JSON.parse(files("saves").get("sessions.json") as string); expect(saved.turns[0]).toMatchObject({ met: true, model: { backend: "webgpu" } }); });
  });
});
