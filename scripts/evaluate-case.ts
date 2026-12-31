// One attempt through the real reducer, shared by the desktop harness, the
// browser evaluation page and the scripted checks, so every model is judged by
// the same loop. `send` is the only difference between them.
import { createAttempt, pendingRequest, reduce } from "../src/application/attempt.ts";
import type { Attempt } from "../src/application/attempt.ts";
import type { ModelRequest } from "../src/inference/request.ts";
import { firstRoom } from "../src/lessons/first-room.ts";
import type { DevCase, ReplyKind, Score } from "./basic-dev-cases.ts";

export type Sent = Readonly<{ content: string; error: string | null; timedOut: boolean }>;

const kindOf = (s: Attempt): ReplyKind =>
  s.phase === "clarifying" || s.outcome?.kind === "clarification_limit" ? "clarify"
    : s.outcome?.kind === "cannot_complete" ? "cannot_complete"
    : s.outcome?.kind === "runtime_error" || s.outcome?.kind === "stopped" ? "error"
    : s.plan !== null ? "plan" : "invalid";

// Runs each turn, answers questions only when asked with the case's scripted
// reply, executes any plan, then scores privately. `detail` is recorded as is.
export async function evaluateCase<T extends object>(devCase: DevCase, sessionId: string, seed: number, send: (request: ModelRequest) => Promise<Sent & { detail: T }>) {
  const lesson = devCase.lesson ?? firstRoom;
  let s = createAttempt(lesson.info.create(), lesson.info.zoneDescriptions, sessionId);
  let n = 0;
  const replies: ReplyKind[] = [], responses: (T & { turn: number; reply: ReplyKind; question?: string })[] = [];
  const instructions = [devCase.instruction, ...(devCase.followUps ?? [])], perTurn: unknown[] = [], turnChecks: boolean[] = [];
  for (const [index, instruction] of instructions.entries()) {
    s = reduce(s, { type: "run", instruction, requestId: `req-${seed}-${n++}` });
    if (index === 0 && devCase.authoredQuestion && s.pending) {
      s = reduce(s, { type: "reply", ticket: s.pending, raw: JSON.stringify({ kind: "clarify", ...devCase.authoredQuestion }) });
      replies.push("authored-clarify");
      s = reduce(s, { type: "answer", text: devCase.answer, requestId: `req-${seed}-${n++}` });
    }
    for (let pending = pendingRequest(s); pending; pending = pendingRequest(s)) {
      const sent = await send(pending.request);
      s = sent.timedOut ? reduce(s, { type: "timeout", ticket: pending.ticket })
        : sent.error !== null ? reduce(s, { type: "failure", ticket: pending.ticket, message: sent.error })
        : reduce(s, { type: "reply", ticket: pending.ticket, raw: sent.content });
      const reply = kindOf(s);
      replies.push(reply);
      responses.push({ ...sent.detail, turn: index + 1, reply, ...(s.question ? { question: s.question.question } : {}) });
      if (s.phase === "clarifying" && s.question) {
        if (devCase.acceptQuestion && !devCase.acceptQuestion(s.question.question, s.question.optionIds)) break;
        s = reduce(s, { type: "answer", text: devCase.answer, requestId: `req-${seed}-${n++}` });
      }
    }
    while (s.phase === "executing") s = reduce(s, { type: "advance" });
    if (devCase.checkTurn) turnChecks.push(devCase.checkTurn(s, index));
    perTurn.push({ turn: index + 1, instruction, outcome: s.outcome, transcript: s.transcript,
      interpretation: s.plan?.reply.interpretation ?? null, actions: s.plan?.reply.actions ?? null, executedFrames: s.cursor });
    if (devCase.stopWhenMet && lesson.evaluator.evaluate(s.world, s.facts).met) break;
  }
  const score: Score = turnChecks.some(pass => !pass) ? { pass: false, note: "An intermediate turn did not meet its declared requirement." } : devCase.score(s, replies);
  return { caseId: devCase.id, lesson: lesson.info.id, seed, replies, outcome: s.outcome, transcript: s.transcript,
    interpretation: s.plan?.reply.interpretation ?? null, actions: s.plan?.reply.actions ?? null,
    executedFrames: s.cursor, facts: s.facts, evaluation: lesson.evaluator.evaluate(s.world, s.facts), turns: perTurn, score, responses };
}
