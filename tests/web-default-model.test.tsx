// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Which model the browser edition offers, using its real catalog. Downloads run
// in a worker, so a worker that only records its jobs shows when one starts.
vi.mock("../src/web/device.ts", () => ({ checkDevice: async () => ({ ok: true }) }));
vi.mock("../src/web/engine.ts", () => ({ RUNTIME_BUILD: "test", startEngine: vi.fn() }));
vi.mock("../src/inference/host.ts", () => import("../src/web/browser-host.ts"));
vi.mock("../src/ui/RoomView.tsx", () => ({ RoomView: () => null }));
const { App } = await import("../src/ui/App.tsx");

const missing = () => new DOMException("Not found", "NotFoundError");
let saved: string | null, jobs: { model: { id: string } }[], container: HTMLDivElement, root: Root;
const directory = {
  getDirectoryHandle: async () => directory,
  getFileHandle: async (name: string, o?: { create?: boolean }) => {
    if (name === "settings.json" && saved !== null) return { getFile: async () => new File([saved!], name) };
    if (!o?.create) throw missing();
    return {};
  },
  removeEntry: async () => { throw missing(); },
};
beforeEach(() => {
  saved = null; jobs = [];
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("Worker", class { postMessage(job: (typeof jobs)[number]) { jobs.push(job); } terminate() {} });
  Object.defineProperty(navigator, "storage", { configurable: true, value: { getDirectory: async () => directory, estimate: async () => ({}) } });
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); });

const open = async () => {
  await act(async () => { root.render(<App />); });
  await vi.waitFor(async () => { await act(async () => {}); expect(container.querySelector(".model-card")).not.toBeNull(); });
};
const offered = () => container.querySelector(".model-card h2")!.firstChild!.textContent!.trim();
const download = () => container.querySelector<HTMLButtonElement>(".setup button.primary")!;

it("offers a new player Qwen3 4B and downloads only when asked", async () => {
  await open();
  expect(offered()).toBe("Qwen3 4B"); expect(download().textContent).toBe("Download 2.50 GB");
  expect(jobs).toEqual([]);
  await act(async () => { download().click(); });
  await vi.waitFor(() => expect(jobs.map(j => j.model.id)).toEqual(["qwen3-4b-q4_k_m"]));
});

it("keeps the model a returning player chose", async () => {
  saved = JSON.stringify({ version: 1, modelId: "qwen3.5-2b-q4_k_m" });
  await open();
  expect(offered()).toBe("Qwen3.5 2B"); expect(download().textContent).toBe("Download 1.28 GB");
  expect(jobs).toEqual([]);
});
