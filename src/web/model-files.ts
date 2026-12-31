import type { CatalogModel, Progress } from "../inference/host.ts";
import { sha256 } from "./sha256.ts";

// Verified model bytes. Runs in a worker, where the browser's private storage
// offers in-place writes, so an interrupted download can continue.
export type Pinned = Pick<CatalogModel, "id" | "name" | "url" | "bytes" | "sha256">;
export type Access = Readonly<{ getSize(): number; read(b: Uint8Array, o: { at: number }): number; write(b: Uint8Array, o: { at: number }): number;
  truncate(size: number): void; flush(): void }>;
type Report = (p: Progress) => void;

const BLOCK = 4 * 2 ** 20, STEP = 8 * 2 ** 20;
const allowedHost = (url: string): boolean => {
  const { protocol, hostname } = new URL(url);
  return protocol === "https:" && (hostname === "huggingface.co" || hostname.endsWith(".huggingface.co") || hostname.endsWith(".hf.co"));
};
// Progress at most every few megabytes, plus the first and last byte.
const reporter = (model: Pinned, report: Report) => {
  let last = -STEP;
  return (received: number, stage: Progress["stage"]) => {
    if (received - last < STEP && received < model.bytes) return;
    last = received; report({ id: model.id, received, total: model.bytes, stage });
  };
};

export async function download(model: Pinned, access: Access, signal: AbortSignal, report: Report, fetcher: typeof fetch = fetch): Promise<void> {
  if (!allowedHost(model.url)) throw new Error("This model address is not allowed.");
  let progress = reporter(model, report), hash = sha256(), at = access.getSize();
  if (at > model.bytes) { access.truncate(0); at = 0; }
  const block = new Uint8Array(BLOCK);
  for (let done = 0; done < at;) {
    signal.throwIfAborted();
    const n = access.read(block.subarray(0, Math.min(BLOCK, at - done)), { at: done });
    if (n === 0) throw new Error("The partial download could not be read.");
    hash.update(block.subarray(0, n)); done += n; progress(done, "verifying");
    await new Promise(resolve => setTimeout(resolve)); // let a cancel message in
  }
  if (at < model.bytes) {
    progress = reporter(model, report); progress(at, "downloading");
    const resume = { headers: { Range: `bytes=${at}-` } };
    const response = await fetcher(model.url, { signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", ...(at > 0 ? resume : {}) });
    if (!allowedHost(response.url)) { await response.body?.cancel(); throw new Error("The download was redirected to an unexpected address."); }
    if (!response.ok || !response.body) throw new Error(`The model host answered with HTTP ${response.status}.`);
    if (at > 0 && response.status !== 206) { access.truncate(0); at = 0; hash = sha256(); } // the host sent the whole file
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > model.bytes) { await reader.cancel(); access.truncate(0); throw new Error("The download was larger than expected and was removed."); }
      if (access.write(value, { at }) !== value.length) throw new Error("The browser could not store the whole download.");
      hash.update(value); at += value.length; progress(at, "downloading");
    }
    access.flush();
    if (at < model.bytes) throw new Error("The connection ended early.");
  }
  if (hash.hex() !== model.sha256) { access.truncate(0); throw new Error("The download did not match its published checksum and was removed."); }
}

// A model file the player already has: same length and checksum, no copy made.
export async function verify(model: Pinned, file: Blob, signal: AbortSignal, report: Report): Promise<void> {
  if (file.size !== model.bytes) throw new Error(`This file is not ${model.name}.`);
  const progress = reporter(model, report), hash = sha256();
  for (let at = 0; at < file.size; at += BLOCK) {
    signal.throwIfAborted();
    const data = new Uint8Array(await file.slice(at, at + BLOCK).arrayBuffer());
    hash.update(data); progress(at + data.length, "verifying");
  }
  if (hash.hex() !== model.sha256) throw new Error(`This file does not match the published ${model.name} checksum.`);
}
