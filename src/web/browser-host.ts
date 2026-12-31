import type { Generation, Host, Progress, RuntimeInfo } from "../inference/host.ts";
import type { Message } from "../inference/request.ts";
import { CATALOG } from "./catalog.ts";
import { checkDevice } from "./device.ts";
import { RUNTIME_BUILD, startEngine } from "./engine.ts";
import type { Engine } from "./engine.ts";
import type { Job, Report } from "./model-worker.ts";

// Browser counterpart of ../inference/host.ts, swapped in by vite.web.config.ts.
// Same interface and limits as the native host, so the game above it is unchanged.
const GENERATE_TIMEOUT = 60_000, MAX_REPLY = 16 * 1024, MAX_RECORD = 4 * 1024 * 1024;

export const isNative = (): boolean => false;
export const isLive = (): boolean => true;

const find = (id: string) => {
  const model = CATALOG.find(m => m.id === id);
  if (!model) throw new Error("Unknown model.");
  return model;
};
const isAbort = (e: unknown): boolean => e instanceof Error && e.name === "AbortError";
const reason = (e: unknown): string => e instanceof Error ? e.message : String(e);
const folder = async (name: string) => (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true });
const existing = async (dir: FileSystemDirectoryHandle, name: string): Promise<File | null> => {
  try { return await (await dir.getFileHandle(name)).getFile(); }
  catch (e) { if (e instanceof DOMException && e.name === "NotFoundError") return null; throw e; }
};
const writeText = async (dir: FileSystemDirectoryHandle, name: string, text: string) => {
  const out = await (await dir.getFileHandle(name, { create: true })).createWritable(); // replaces the file only on close
  await out.write(text); await out.close();
};
const removeFile = (dir: FileSystemDirectoryHandle, name: string) => dir.removeEntry(name).catch(e => { if (!(e instanceof DOMException && e.name === "NotFoundError")) throw e; });

// A model counts as installed only with the marker written after its checksum
// matched. Files the player attached are verified too, but last for the visit.
const attached = new Map<string, File>();
const marker = (file: string) => `${file}.verified`;
async function modelFile(id: string): Promise<File | null> {
  const model = find(id), own = attached.get(id);
  if (own) return own;
  const dir = await folder("models"), mark = await existing(dir, marker(model.file));
  if (!mark || await mark.text() !== model.sha256) return null;
  const file = await existing(dir, model.file);
  return file?.size === model.bytes ? file : null;
}

const listeners = new Set<(p: Progress) => void>();
function work(job: Job, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL("./model-worker.ts", import.meta.url), { type: "module" });
    const cancel = () => worker.postMessage("cancel");
    const end = (error?: Error) => { signal.removeEventListener("abort", cancel); worker.terminate(); if (error) reject(error); else resolve(); };
    worker.onmessage = (e: MessageEvent<Report>) => {
      if ("progress" in e.data) for (const listen of listeners) listen(e.data.progress);
      else if ("done" in e.data) end();
      else end(Object.assign(new Error(e.data.error), { name: e.data.name }));
    };
    worker.onerror = () => end(new Error("The download helper stopped."));
    signal.addEventListener("abort", cancel, { once: true });
    worker.postMessage(job);
    if (signal.aborted) cancel();
  });
}
const pinned = (id: string) => { const { name, url, bytes, sha256 } = find(id); return { id, name, url, bytes, sha256 }; };

export async function attachModelFile(file: File): Promise<string> {
  const model = CATALOG.find(m => m.bytes === file.size);
  if (!model) throw new Error("This file is not one of the listed models.");
  await work({ model: pinned(model.id), file }, new AbortController().signal);
  attached.set(model.id, file);
  return model.name;
}

type Operation = { id: string; abort: AbortController };
let downloading: Operation | null = null, loading: Operation | null = null, generating: Operation | null = null;
let running: { engine: Engine; info: RuntimeInfo } | null = null;
const stop = (op: Operation | null, id: string) => { if (op?.id === id) op.abort.abort(); };
const unload = async () => { const old = running; running = null; await old?.engine.exit(); };
const requireDevice = async () => { const device = await checkDevice(); if (!device.ok) throw new Error(device.reason); };

async function run(engine: Engine, id: string, messages: readonly Message[], grammar: string, maxTokens: number, abort: AbortController): Promise<Generation> {
  const started = performance.now(), ms = () => Math.round(performance.now() - started);
  let content = "", firstTokenMs: number | null = null, timedOut = false, oversized = false;
  const timer = setTimeout(() => { timedOut = true; abort.abort(); }, GENERATE_TIMEOUT);
  const result = (status: Generation["status"], error: string | null, promptTokens: number | null = null, completionTokens: number | null = null): Generation =>
    ({ status, content, error, ms: ms(), firstTokenMs, promptTokens, completionTokens });
  try {
    const usage = await engine.complete({ messages, grammar, maxTokens, settings: find(id).settings, signal: abort.signal, onText: text => {
      firstTokenMs ??= ms(); content += text;
      if (content.length > MAX_REPLY) { oversized = true; abort.abort(); }
    } });
    return result("ok", null, usage.promptTokens, usage.completionTokens);
  } catch (e) {
    if (oversized) return result("error", "Reply is oversized.");
    if (timedOut) return result("timeout", null);
    if (isAbort(e)) return result("cancelled", null);
    // A refused request leaves the model usable; anything else means the runtime stopped.
    if ((e as { type?: string }).type !== "inference_error" && running?.engine === engine) await unload();
    return result("error", reason(e));
  } finally { clearTimeout(timer); }
}

const RECORDS = "saves";
export const host: Host = {
  async state() {
    const found = await Promise.all(CATALOG.map(async m => await modelFile(m.id).catch(() => null) ? m.id : null));
    return { catalog: CATALOG, installed: found.filter(id => id !== null), runtime: running?.info ?? null, runtimeBuild: RUNTIME_BUILD };
  },
  async download(id, operationId = crypto.randomUUID()) {
    if (downloading) throw new Error("Another download is running.");
    const model = find(id), op = downloading = { id: operationId, abort: new AbortController() };
    try {
      await requireDevice();
      await navigator.storage.persist?.().catch(() => false);
      const dir = await folder("models"), partial = await existing(dir, model.file);
      const { quota = Infinity, usage = 0 } = await navigator.storage.estimate();
      if (quota - usage < model.bytes - (partial?.size ?? 0)) throw new Error(`This browser does not have enough free storage for ${model.name}.`);
      await removeFile(dir, marker(model.file));
      await work({ model: pinned(id), partial: await dir.getFileHandle(model.file, { create: true }) }, op.abort.signal);
      await writeText(dir, marker(model.file), model.sha256);
    } catch (e) {
      if (isAbort(e)) { await removeFile(await folder("models"), model.file); throw new Error("Download cancelled."); }
      if (e instanceof Error && e.name === "NoModificationAllowedError") throw new Error("This model is already being downloaded in another tab.");
      throw new Error(`${reason(e)} Choose Download to try again.`);
    } finally { downloading = null; }
  },
  async cancelDownload(operationId) { stop(downloading, operationId); },
  async cancelLoad(operationId) { stop(loading, operationId); },
  async remove(id) {
    if (running?.info.modelId === id) await unload();
    attached.delete(id);
    const model = find(id), dir = await folder("models");
    await removeFile(dir, marker(model.file)); await removeFile(dir, model.file);
  },
  async openModelLicense(id) { window.open(find(id).licenseUrl, "_blank", "noopener,noreferrer"); },
  async load(id, operationId = crypto.randomUUID()) {
    if (loading || generating) throw new Error("The model is busy.");
    const op = loading = { id: operationId, abort: new AbortController() }, started = performance.now();
    let engine: Engine | null = null;
    try {
      await requireDevice(); await unload();
      const file = await modelFile(id);
      if (!file) throw new Error("This model is not downloaded and verified.");
      engine = await startEngine(file, find(id).settings.contextTokens, op.abort.signal);
      // Ready means a bounded constrained reply came back intact, as on desktop.
      const probe = await run(engine, id, [{ role: "user", content: 'Reply with {"ok":true}' }], 'root ::= "{\\"ok\\":true}"', 16, op.abort);
      op.abort.signal.throwIfAborted();
      if (probe.status !== "ok" || probe.content !== '{"ok":true}') throw new Error(`The model failed its readiness check: ${probe.error ?? probe.content}`);
      const info: RuntimeInfo = { modelId: id, sessionId: crypto.randomUUID(), backend: "webgpu", loadMs: Math.round(performance.now() - started), fallbackReason: null };
      running = { engine, info };
      return info;
    } catch (e) {
      await engine?.exit();
      throw new Error(op.abort.signal.aborted ? "Model loading cancelled." : reason(e));
    } finally { loading = null; }
  },
  unload,
  async generate(sessionId, request, maxOutputTokens = request.maxOutputTokens, requestId = crypto.randomUUID()) {
    const current = running;
    if (!current || current.info.sessionId !== sessionId) throw new Error("The model is no longer loaded.");
    if (generating) throw new Error("The model is busy.");
    const op = generating = { id: requestId, abort: new AbortController() };
    try { return await run(current.engine, current.info.modelId, request.messages, request.grammar, maxOutputTokens, op.abort); }
    finally { generating = null; }
  },
  async cancelGeneration(requestId) { stop(generating, requestId); },
  async readStore(name) {
    try {
      const dir = await folder(RECORDS), file = await existing(dir, `${name}.json`);
      if (!file) return { json: null, notice: null };
      const json = await file.text();
      try { JSON.parse(json); } catch {
        await writeText(dir, `${name}.damaged.json`, json); // the next save would replace it
        return { json: null, notice: `Saved ${name} could not be read and was set aside.` };
      }
      return { json, notice: null };
    } catch (e) { return { json: null, notice: `Saved ${name} are unavailable in this browser: ${reason(e)}` }; }
  },
  async writeStore(name, json) {
    if (new TextEncoder().encode(json).length > MAX_RECORD) throw new Error("The record is too large to save.");
    await writeText(await folder(RECORDS), `${name}.json`, json);
  },
  async onProgress(handler) { listeners.add(handler); return () => { listeners.delete(handler); }; },
};
