// Runs an evaluation through the browser game's own model host. `play` and
// `measure` come from the chosen test; everything about the model is shared.
import type { Generation, Host, RuntimeInfo } from "../../src/inference/host.ts";
import type { ModelRequest } from "../../src/inference/request.ts";
import type { Sent } from "../evaluate-case.ts";

export type Send = (request: ModelRequest) => Promise<Sent & { detail: Generation }>;
export type Played = Readonly<{ caseId: string; seed: number; replies: readonly string[]; responses: readonly { ms: number; error: string | null }[]; score: Readonly<{ pass: boolean | "review"; note: string }> }>;
export type Measures = Readonly<Record<string, Readonly<{ value: number | null; of: number; bar: number | null; met: boolean | null }>>>;
export type Run<A extends Played = Played> = Readonly<{ runtime: RuntimeInfo | null; ended: "running" | "finished" | "stopped" | "runtime lost" | "load failed"; error: string | null;
  attempts: A[]; measures: Measures; stopProbe: object | null }>;
type Options<C extends { id: string }, A extends Played> = Readonly<{ host: Pick<Host, "load" | "unload" | "generate" | "cancelGeneration" | "cancelLoad" | "state">; modelId: string; cases: readonly C[]; repeats: number;
  play: (devCase: C, sessionId: string, seed: number, send: Send) => Promise<A>; measure: (attempts: readonly A[]) => Measures;
  signal: AbortSignal; save: (run: Run) => Promise<void>; log: (line: string) => void }>;

export async function runSuite<C extends { id: string }, A extends Played>({ host, modelId, cases, repeats, play, measure, signal, save, log }: Options<C, A>): Promise<Run<A>> {
  const attempts: A[] = [];
  let runtime: RuntimeInfo | null = null, stopProbe: object | null = null;
  const snapshot = (ended: Run["ended"], error: string | null = null): Run<A> => ({ runtime, ended, error, attempts, measures: measure(attempts), stopProbe });
  const end = async (ended: Run["ended"], error: string | null = null) => {
    await host.unload(); const run = snapshot(ended, error); await save(run); log(`Ended: ${ended}${error ? ` (${error})` : ""}`); return run;
  };
  await save(snapshot("running")); // an unwritable report must stop the run before the model loads
  const loadId = "eval-load", cancelLoad = () => void host.cancelLoad(loadId);
  signal.addEventListener("abort", cancelLoad, { once: true });
  try { runtime = await host.load(modelId, loadId); }
  catch (e) { return end(signal.aborted ? "stopped" : "load failed", (e as Error).message); }
  finally { signal.removeEventListener("abort", cancelLoad); }
  const { sessionId } = runtime;
  log(`Loaded in ${runtime.loadMs} ms on ${runtime.backend}`);

  let n = 0;
  const send = async (request: ModelRequest) => {
    const id = `eval-${n++}`, cancel = () => void host.cancelGeneration(id);
    signal.addEventListener("abort", cancel, { once: true });
    try {
      signal.throwIfAborted();
      const reply = await host.generate(sessionId, request, request.maxOutputTokens, id);
      signal.throwIfAborted(); // a stopped attempt is discarded, never scored
      return { content: reply.content, timedOut: reply.status === "timeout", error: reply.status === "ok" ? null : reply.error ?? reply.status, detail: reply };
    } finally { signal.removeEventListener("abort", cancel); }
  };
  // Whole passes, so a partial run still covers every case evenly.
  for (let repeat = 1; repeat <= repeats; repeat++) for (const devCase of cases) {
    let result: A;
    try { result = await play(devCase, sessionId, repeat, send); }
    catch (e) { return end(signal.aborted ? "stopped" : "runtime lost", signal.aborted ? null : (e as Error).message); }
    attempts.push(result);
    await save(snapshot("running"));
    log(`${repeat}/${repeats} ${devCase.id}: ${result.score.pass === true ? "pass" : result.score.pass === false ? "FAIL" : "review"} · ${result.replies.join(" > ")} · ${result.responses.map(r => r.ms).join("+")} ms · ${result.score.note}`);
    if ((await host.state()).runtime === null) return end("runtime lost", result.responses.at(-1)?.error ?? null);
  }
  stopProbe = await probeStop(host, sessionId);
  return end("finished");
}

// How long Stop takes, and whether the model answers again straight after.
async function probeStop(host: Options<never, never>["host"], sessionId: string): Promise<object> {
  const request = (content: string, grammar: string): ModelRequest => ({ protocol: "stop-probe", promptVersion: "stop-probe", maxOutputTokens: 768, messages: [{ role: "user", content }], schema: {}, grammar });
  const long = host.generate(sessionId, request("Count from 1 to 2000, separated by commas.", String.raw`root ::= "\"" [0-9, ]* "\""`), 768, "eval-stop");
  await new Promise(resolve => setTimeout(resolve, 600));
  const stopped = performance.now();
  await host.cancelGeneration("eval-stop");
  const status = (await long).status, settledMs = Math.round(performance.now() - stopped);
  const next = await host.generate(sessionId, request('Reply with {"ok":true}', 'root ::= "{\\"ok\\":true}"'), 16, "eval-after-stop").catch((e: Error) => ({ status: "error", error: e.message }));
  return { status, settledMs, nextReply: next.status, nextReplyAfterStopMs: Math.round(performance.now() - stopped) };
}
