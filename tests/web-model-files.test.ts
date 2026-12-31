import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { download, verify } from "../src/web/model-files.ts";
import type { Access } from "../src/web/model-files.ts";
import { sha256 } from "../src/web/sha256.ts";

const digest = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const bytes = new Uint8Array(randomBytes(300_000));
const model = { id: "m", name: "Test model", url: "https://huggingface.co/a/b/resolve/c/m.gguf", bytes: bytes.length, sha256: digest(bytes) };
const storage = (start: Uint8Array = new Uint8Array()) => {
  let data = start.slice();
  const access: Access = { getSize: () => data.length, truncate: n => { data = data.slice(0, n); }, flush: () => {},
    read: (b, { at }) => { const part = data.subarray(at, at + b.length); b.set(part); return part.length; },
    write: (b, { at }) => { const next = new Uint8Array(Math.max(data.length, at + b.length)); next.set(data); next.set(b, at); data = next; return b.length; } };
  return { access, data: () => data };
};
const reply = (body: Uint8Array, status = 200, url = "https://cdn.hf.co/file") => {
  const response = new Response(new ReadableStream({ start(c) { for (let i = 0; i < body.length; i += 70_001) c.enqueue(body.slice(i, i + 70_001)); c.close(); } }), { status });
  Object.defineProperty(response, "url", { value: url });
  return vi.fn<typeof fetch>(async () => response);
};
const run = (s: ReturnType<typeof storage>, fetcher: typeof fetch, signal = new AbortController().signal, report = vi.fn()) => download(model, s.access, signal, report, fetcher);

describe("streaming SHA-256", () => {
  it("matches Node for every padding boundary and uneven chunks", () => {
    for (const size of [0, 1, 55, 56, 63, 64, 65, 119, 120, 128, 1000]) {
      const data = bytes.subarray(0, size), hash = sha256();
      for (let i = 0; i < size; i += 37) hash.update(data.subarray(i, Math.min(size, i + 37)));
      expect(hash.hex(), `${size} bytes`).toBe(digest(data));
    }
    const hash = sha256(); hash.update(bytes); expect(hash.hex()).toBe(model.sha256);
  });
});

describe("verified browser downloads", () => {
  it("stores an exact download and reports real progress", async () => {
    const s = storage(), report = vi.fn();
    await run(s, reply(bytes), undefined, report);
    expect(digest(s.data())).toBe(model.sha256);
    expect(report).toHaveBeenLastCalledWith({ id: "m", received: bytes.length, total: bytes.length, stage: "downloading" });
  });
  it("continues an interrupted download from the stored bytes", async () => {
    const s = storage();
    await expect(run(s, reply(bytes.subarray(0, 100_000)))).rejects.toThrow("ended early");
    expect(s.data()).toHaveLength(100_000);
    const fetcher = reply(bytes.subarray(100_000), 206);
    await run(s, fetcher);
    expect(fetcher.mock.calls[0]![1]!.headers).toEqual({ Range: "bytes=100000-" });
    expect(digest(s.data())).toBe(model.sha256);
  });
  it("starts over when the host ignores the resume request", async () => {
    const s = storage(bytes.subarray(0, 100_000));
    await run(s, reply(bytes, 200));
    expect(digest(s.data())).toBe(model.sha256);
  });
  it("keeps nothing from a corrupt or oversized download", async () => {
    const corrupt = bytes.slice(); corrupt[5]! ^= 1;
    for (const body of [corrupt, new Uint8Array(bytes.length + 1)]) {
      const s = storage();
      await expect(run(s, reply(body))).rejects.toThrow("removed");
      expect(s.data()).toHaveLength(0);
    }
  });
  it("rejects redirects away from Hugging Face, HTTP errors and cancellation", async () => {
    for (const url of ["https://example.com/x", "http://cdn.hf.co/x", "https://evilhf.co/x"])
      await expect(run(storage(), reply(bytes, 200, url))).rejects.toThrow("unexpected address");
    await expect(run(storage(), reply(bytes, 404))).rejects.toThrow("HTTP 404");
    const cancel = new AbortController(); cancel.abort();
    await expect(run(storage(bytes.subarray(0, 10)), reply(bytes), cancel.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
  it("accepts an attached file only when its length and checksum match", async () => {
    const signal = new AbortController().signal, wrong = bytes.slice(); wrong[0]! ^= 1;
    await verify(model, new Blob([bytes]), signal, vi.fn());
    await expect(verify(model, new Blob([wrong]), signal, vi.fn())).rejects.toThrow("checksum");
    await expect(verify(model, new Blob([bytes.slice(1)]), signal, vi.fn())).rejects.toThrow("not Test model");
  });
});
