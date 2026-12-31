// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { runPlan } from "../src/domain/world.ts";
import type { World } from "../src/domain/world.ts";
import { DECODING } from "../src/inference/contract.ts";
import type { Generation, HostState, RuntimeInfo } from "../src/inference/host.ts";
import { createFirstRoom, scriptedDelivery } from "../src/lessons/first-room.ts";
import { App } from "../src/ui/App.tsx";

// The whole play screen over a scripted reply; no model runs. The renderer is
// replaced by one that shows each presented world when the test settles it.
const shown = vi.hoisted(() => ({ start: null as (() => void) | null, worlds: [] as World[], pending: [] as (() => void)[] }));
vi.mock("pixi.js", () => ({ Application: class {
  canvas = document.createElement("canvas");
  renderer = { resize: vi.fn() };
  destroy() { this.canvas.remove(); }
  init() { return new Promise<void>(resolve => { shown.start = resolve; }); }
} }));
vi.mock("../src/rendering/scene.ts", () => ({ RoomScene: class {
  destroy() {}
  present(world: World, _animate: boolean, done: () => void) { shown.worlds.push(world); shown.pending.push(done); }
  setOptions() {}
  setMood() {}
  layout() {}
  snap() {}
  headPoint() { return { x: 0, y: 0 }; }
} }));

const model = { id: "test-model", name: "Test model", tier: "Test", url: "https://example.com/model", bytes: 100, sha256: "test",
  file: "test.gguf", source: "Test source", license: "Apache-2.0", licenseUrl: "https://example.com/license", multiplier: 1, note: "Test catalog",
  settings: { temperature: 1, topP: 0.95, topK: 64, minP: 0.05, contextTokens: 4096, maxOutputTokens: 768, thinking: false, decoding: DECODING } };
const runtime: RuntimeInfo = { modelId: model.id, sessionId: "runtime-1", backend: "cpu", loadMs: 1, fallbackReason: null };
const state: HostState = { catalog: [model], installed: [model.id], runtime, runtimeBuild: "test" };
const steps = (actions: Parameters<typeof runPlan>[1], from = createFirstRoom()) => runPlan(from, actions).frames.map(f => f.world);
const delivery = scriptedDelivery("cube-a");

let container: HTMLDivElement, root: Root, plans: (typeof delivery)[], question: object | null;
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("isTauri", true);
  shown.worlds.length = 0; shown.pending.length = 0; plans = []; question = null;
  mockIPC((command): unknown => {
    if (command === "host_state") return state;
    if (command === "read_store") return { json: null, notice: null };
    if (command === "generate") return { status: "ok", content: JSON.stringify(question ?? { kind: "plan", interpretation: "Scripted.", actions: plans.shift() }),
      error: null, ms: 1, firstTokenMs: 1, promptTokens: 1, completionTokens: 1 } satisfies Generation;
    return undefined;
  }, { shouldMockEvents: true });
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
  await act(() => root.render(<App />));
  await act(() => shown.start!());
  await settle();
});
afterEach(async () => { await act(() => root.unmount()); container.remove(); clearMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// Shows the pending world, then whatever the app presents next, until it stops.
const settle = async () => {
  for (let i = 0; i < 100 && shown.pending.length > 0; i++) await act(async () => { shown.pending.shift()!(); });
  expect(shown.pending).toHaveLength(0);
};
const button = (name: string, index = 0): HTMLButtonElement => {
  const found = [...container.querySelectorAll("button")].filter(b => b.textContent === name)[index];
  if (!found) throw new Error(`No "${name}" button`);
  return found;
};
const click = (name: string, index = 0) => act(async () => { button(name, index).click(); });
const status = () => container.querySelector('.goal-card [role="status"]')?.textContent;
const play = async (actions: typeof delivery) => {
  plans.push(actions);
  const box = container.querySelector<HTMLInputElement>('.command input[type="text"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, "Scripted instruction");
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("Run"); await settle();
};

describe("replay from a room that is already shown", () => {
  it("replays turn 1 after Play again returns to the same starting room", async () => {
    await play(delivery);
    await click("Play again"); await settle();
    shown.worlds.length = 0;
    await click("Replay"); await settle();
    expect(shown.worlds).toEqual(steps(delivery));
    expect(status()).toBe("Replay finished. Goal met.");
  });

  it("replays the next turn after a replay that ends in its starting room", async () => {
    const first = delivery.slice(0, 2), second = delivery.slice(2);
    await play(first); await play(second);
    await click("Replay", 1); await settle();
    expect(status()).toBe("Replay finished. Goal not met.");
    shown.worlds.length = 0;
    await click("Replay", 0); await settle();
    expect(shown.worlds).toEqual(steps(second, steps(first).at(-1)));
    expect(status()).toBe("Replay finished. Goal met.");
  });

  it("shows the starting room again when another replay is still moving", async () => {
    await play(delivery);
    await click("Play again"); await settle();
    await click("Replay");
    shown.worlds.length = 0;
    await click("Replay"); await settle();
    expect(shown.worlds).toEqual([createFirstRoom(), ...steps(delivery)]);
    expect(status()).toBe("Replay finished. Goal met.");
  });
});

// The browser scrolls the page to a focused control unless told not to, which
// moved the room out of view when a turn ended.
describe("focus leaves the page where it is", () => {
  const tick = () => act(() => new Promise<void>(resolve => { setTimeout(resolve, 5); }));
  const box = () => container.querySelector<HTMLInputElement>('.command input[type="text"]')!;
  const watch = () => vi.spyOn(HTMLElement.prototype, "focus");
  const last = (focus: ReturnType<typeof watch>) => ({ target: focus.mock.contexts.at(-1), options: focus.mock.lastCall?.[0] });
  const stay = { preventScroll: true };

  it("moves to the instruction box after a failed turn", async () => {
    const focus = watch();
    await play(scriptedDelivery("cube-b"));
    expect(last(focus)).toEqual({ target: box(), options: stay });
    expect(document.activeElement).toBe(box());
    expect(status()).toBe("Blue cube B is on Dock 1. The goal needs Red cube A there.");
  });

  it("moves to Play again after a win, then to the instruction box", async () => {
    const focus = watch();
    await play(delivery);
    expect(last(focus)).toEqual({ target: button("Play again"), options: stay });
    expect(document.activeElement).toBe(button("Play again"));
    await click("Play again"); await settle(); await tick();
    expect(last(focus)).toEqual({ target: box(), options: stay });
  });

  it("moves to the reply box when the robot asks", async () => {
    question = { kind: "clarify", question: "Which cube?", optionIds: ["cube-a"] };
    const focus = watch();
    await play(delivery);
    expect(box().placeholder).toBe("Type your reply");
    expect(last(focus)).toEqual({ target: box(), options: stay });
  });

  it("moves to the instruction box after changing lessons", async () => {
    const focus = watch();
    await act(async () => { container.querySelector<HTMLButtonElement>('[aria-label="Next level"]')!.click(); });
    await tick();
    expect(last(focus)).toEqual({ target: box(), options: stay });
  });

  it("scrolls to a replay the player asked for, but not when leaving it", async () => {
    await play(delivery);
    const focus = watch();
    await click("Replay"); await settle();
    expect(last(focus)).toEqual({ target: button("Back to the live room"), options: undefined });
    await click("Back to the live room"); await tick();
    expect(last(focus)).toEqual({ target: button("Play again"), options: stay });
  });

  it("brings the result into view inside the goal card only", async () => {
    const card = container.querySelector<HTMLElement>(".goal-card")!, page = vi.spyOn(Element.prototype, "scrollIntoView");
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this === card ? new DOMRect(0, 100, 300, 400) : this.className === "result" ? new DOMRect(0, 450, 300, 200) : new DOMRect();
    });
    expect(card.tabIndex).toBe(0);
    await play(scriptedDelivery("cube-b"));
    expect(card.scrollTop).toBe(166); // result bottom 650, card bottom 500, margin 16
    expect(page).not.toHaveBeenCalled();
    await click("Reset"); await settle();
    expect(card.scrollTop).toBe(0);
  });
});
