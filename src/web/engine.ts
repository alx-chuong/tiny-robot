import { LoggerWithoutDebug, Wllama } from "@wllama/wllama";
import type { ChatCompletionChunk, ChatCompletionParams } from "@wllama/wllama";
import wasm from "@wllama/wllama/esm/wasm/wllama.wasm?url";
import type { GenerationSettings } from "../inference/settings.ts";
import type { Message } from "../inference/request.ts";

// The only module that knows wllama (llama.cpp compiled for the browser).
export const RUNTIME_BUILD = `${Wllama.getLibllamaVersion()} (wllama 4.1.0, WebGPU)`;
export type Completion = Readonly<{ messages: readonly Message[]; grammar: string; maxTokens: number; settings: GenerationSettings; signal: AbortSignal; onText: (text: string) => void }>;
export type Usage = Readonly<{ promptTokens: number | null; completionTokens: number | null }>;
export type Engine = Readonly<{ complete(c: Completion): Promise<Usage>; exit(): Promise<void> }>;

// llama.cpp quietly continues on the processor when the graphics device fails.
// Its own load log is the evidence that the model's layers are on the GPU.
export function gpuLayers(log: readonly string[]): number {
  const text = log.join("\n"), offloaded = /offloaded (\d+)\/\d+ layers to GPU/.exec(text);
  return offloaded && /using device WebGPU/i.test(text) ? Number(offloaded[1]) : 0;
}

export async function startEngine(file: Blob, context: number, signal: AbortSignal): Promise<Engine> {
  const log: string[] = [];
  const keep = (...args: unknown[]) => { if (log.length < 2000) log.push(args.map(String).join(" ")); };
  const wllama = new Wllama({ default: wasm }, { logger: { ...LoggerWithoutDebug, debug: keep, log: keep, warn: keep, error: keep } });
  wllama.setCompat(null); // its default is a build fetched from a public CDN
  const abort = () => void wllama.exit();
  signal.throwIfAborted();
  signal.addEventListener("abort", abort, { once: true });
  try {
    // Matches the desktop launch: one slot, all layers on the GPU, no hidden reasoning.
    await wllama.loadModel([file], { n_ctx: context, n_parallel: 1, reasoning: false, reasoning_budget_tokens: 0 });
    signal.throwIfAborted();
    if (gpuLayers(log) === 0) {
      console.warn("Model load log", log);
      throw new Error("The model loaded, but the graphics card is not running it.");
    }
  } catch (error) { await wllama.exit(); throw error; }
  finally { signal.removeEventListener("abort", abort); }
  return {
    async complete({ messages, grammar, maxTokens, settings: s, signal, onText }) {
      let usage: Usage = { promptTokens: null, completionTokens: null };
      // llama.cpp reads `grammar` from the request body; wllama's chat type leaves it out.
      const request: ChatCompletionParams & Record<string, unknown> & { stream: true; onData: (c: ChatCompletionChunk) => void } = {
        messages: messages.map(m => ({ role: m.role, content: m.content })), max_tokens: maxTokens, stream: true, stream_options: { include_usage: true },
        temperature: s.temperature, top_p: s.topP, top_k: s.topK, min_p: s.minP, grammar, chat_template_kwargs: { enable_thinking: false }, abortSignal: signal,
        onData: chunk => {
          const text = chunk.choices[0]?.delta.content;
          if (text) onText(text);
          if (chunk.usage) usage = { promptTokens: chunk.usage.prompt_tokens, completionTokens: chunk.usage.completion_tokens };
        },
      };
      await wllama.createChatCompletion(request);
      return usage;
    },
    exit: () => wllama.exit(),
  };
}
