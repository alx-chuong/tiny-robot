import { download, verify } from "./model-files.ts";
import type { Access, Pinned } from "./model-files.ts";
import type { Progress } from "../inference/host.ts";

export type Job = Readonly<{ model: Pinned; file?: File; partial?: FileSystemFileHandle }>;
export type Report = Readonly<{ progress: Progress } | { done: true } | { error: string; name: string }>;

// One worker per operation. Posting "cancel" aborts it; it always answers once.
const cancel = new AbortController(), post = (r: Report) => self.postMessage(r);
self.onmessage = async (e: MessageEvent<Job | "cancel">) => {
  if (e.data === "cancel") { cancel.abort(); return; }
  const { model, file, partial } = e.data;
  let access: (Access & { close(): void }) | undefined;
  try {
    if (file) await verify(model, file, cancel.signal, progress => post({ progress }));
    else if (partial) {
      access = await (partial as unknown as { createSyncAccessHandle(): Promise<Access & { close(): void }> }).createSyncAccessHandle();
      await download(model, access, cancel.signal, progress => post({ progress }));
    }
    access?.close(); post({ done: true });
  } catch (error) {
    access?.close();
    post(error instanceof Error || error instanceof DOMException ? { error: error.message, name: error.name } : { error: String(error), name: "Error" });
  }
};
