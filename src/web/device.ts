// What this browser needs for local inference. A software adapter is refused:
// it would pass a feature check and then take minutes per reply.
type Adapter = { info: { vendor: string; architecture: string; isFallbackAdapter?: boolean }; features: ReadonlySet<string> };
type Gpu = { requestAdapter(o: { powerPreference: string }): Promise<Adapter | null> };
export type Device = Readonly<{ ok: true; gpu: string; shaderF16: boolean } | { ok: false; reason: string }>;

const no = (reason: string): Device => ({ ok: false, reason });
export async function checkDevice(): Promise<Device> {
  if (!globalThis.isSecureContext) return no("Local AI needs a secure (https) page.");
  if (typeof navigator.storage?.getDirectory !== "function") return no("This browser cannot store a model file.");
  const gpu = (navigator as unknown as { gpu?: Gpu }).gpu;
  if (!gpu) return no("This browser does not offer WebGPU, which local AI needs. Try a current Chrome or Edge on a computer.");
  if (!("Suspending" in WebAssembly)) return no("This browser is missing a WebAssembly feature that local AI needs. Try a current Chrome or Edge on a computer.");
  const adapter = await gpu.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
  if (!adapter) return no("No usable graphics card was found. Check that hardware acceleration is on in the browser settings.");
  if (adapter.info.isFallbackAdapter) return no("The browser is drawing with software instead of a graphics card. Turn on hardware acceleration in the browser settings.");
  return { ok: true, gpu: [adapter.info.vendor, adapter.info.architecture].filter(Boolean).join(" ") || "graphics card", shaderF16: adapter.features.has("shader-f16") };
}
