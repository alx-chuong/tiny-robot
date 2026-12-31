import { PROTOCOL_VERSION } from "../../src/inference/contract.ts";
import { PROMPT_VERSION } from "../../src/inference/request.ts";
import { attachModelFile, host } from "../../src/web/browser-host.ts";
import { checkDevice } from "../../src/web/device.ts";
import { groups, suites, summarize } from "../eval-suite.ts";
import type { SuiteName } from "../eval-suite.ts";
import { evaluateCase } from "../evaluate-case.ts";
import { playSkill, SAYS, skillCases, summarizeSkill } from "../skill-test.ts";
import { runSuite } from "./run-suite.ts";
import type { Run } from "./run-suite.ts";

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = get<HTMLFormElement>("form"), model = get<HTMLSelectElement>("model"), file = get<HTMLInputElement>("file"), suite = get<HTMLSelectElement>("suite");
const unseal = get<HTMLLabelElement>("unseal"), only = get<HTMLInputElement>("only"), repeats = get<HTMLInputElement>("repeats"), start = get<HTMLButtonElement>("start"), stop = get<HTMLButtonElement>("stop");
const status = (text: string) => { get("status").textContent = text; };
const log = (line: string) => { const box = get("log"); box.textContent += `${line}\n`; box.scrollTop = box.scrollHeight; };

async function call(path: string, init?: RequestInit): Promise<unknown> {
  const r = await fetch(`/__eval/${path}`, init);
  if (!r.ok) throw new Error(`The evaluation server answered ${r.status}: ${await r.text()}`);
  return r.json();
}
async function listModels() {
  const { catalog, installed } = await host.state(), chosen = model.value;
  model.replaceChildren(...catalog.map(m => new Option(`${m.name} · ${installed.includes(m.id) ? "ready" : "not available, pick its file below"}`, m.id)));
  if (catalog.some(m => m.id === chosen)) model.value = chosen;
}
function showMeasures(run: Run) {
  const table = get<HTMLTableElement>("measures"), row = (cells: string[], tag: "td" | "th" = "td") => { const tr = document.createElement("tr"); tr.append(...cells.map(c => { const cell = document.createElement(tag); cell.textContent = c; return cell; })); return tr; };
  const show = (name: string, v: number | null) => v === null ? "–" : name.endsWith("Ms") ? `${v} ms` : `${(v * 100).toFixed(1)}%`;
  table.replaceChildren(row(["Measure", "Result", "Of", "Bar", "Met"], "th"), ...Object.entries(run.measures).map(([k, m]) => row([k, show(k, m.value), String(m.of), show(k, m.bar), m.met === null ? "–" : m.met ? "yes" : "no"])));
  table.hidden = false;
}

const device = await checkDevice();
get("groups").append(...groups.map(g => { const label = document.createElement("label"), box = document.createElement("input"); box.type = "checkbox"; box.value = g; box.checked = true; label.append(box, ` ${g}`); return label; }));
await listModels();
const { frozen, changed, skill } = await call("provenance") as { frozen: boolean; changed: string[]; skill: { frozen: boolean; changed: string[] } };
status(`${device.ok ? `Graphics: ${device.gpu}.` : device.reason} ${frozen ? "Cases match the frozen evaluation." : `NOT the frozen evaluation; changed: ${changed.join(", ")}.`} ${skill.frozen ? "Skill test matches its frozen version." : `NOT the frozen skill test; changed: ${skill.changed.join(", ")}.`}`);
start.disabled = !device.ok;

suite.onchange = () => { unseal.hidden = suite.value !== "holdout"; get("groups").hidden = suite.value === "skill"; };
void host.onProgress(p => status(`Checking file… ${Math.floor(p.received / p.total * 100)}%`));
file.onchange = async () => {
  const picked = file.files?.[0]; if (!picked) return;
  start.disabled = true;
  try { const name = await attachModelFile(picked); await listModels(); status(`${name} matched its checksum and is ready for this visit.`); }
  catch (e) { status((e as Error).message); }
  finally { start.disabled = !device.ok; file.value = ""; }
};
form.onsubmit = async event => {
  event.preventDefault();
  const name = suite.value as SuiteName | "skill", picked = [...get("groups").querySelectorAll("input")].filter(b => b.checked).map(b => b.value), ids = only.value.split(",").map(s => s.trim()).filter(Boolean);
  const wanted = (c: { id: string }) => ids.length === 0 || ids.includes(c.id);
  const all = name === "skill" ? skillCases : suites[name], graded = name === "skill" ? [] : suites[name].filter(c => picked.includes(c.group) && wanted(c)), played = name === "skill" ? skillCases.filter(wanted) : [];
  const cases = name === "skill" ? played : graded;
  if (name === "holdout" && !unseal.querySelector("input")!.checked) { status("The holdout is for after tuning. Tick the box to run it."); return; }
  if (ids.some(id => !cases.some(c => c.id === id)) || cases.length === 0) { status("Some case IDs are unknown or in a group that is switched off."); return; }
  const abort = new AbortController(), started = new Date(), { catalog, runtimeBuild } = await host.state();
  const id = `${name}-${model.value}-${started.toISOString().replace(/[:.]/g, "-")}`;
  let hidden = document.hidden; const watch = () => { hidden ||= document.hidden; };
  document.addEventListener("visibilitychange", watch);
  start.disabled = true; stop.disabled = false; stop.onclick = () => abort.abort();
  get("log").textContent = "";
  const report = {
    kind: "browser evaluation (development observation, not qualification)", date: started.toISOString(), suite: name, complete: cases.length === all.length, repeats: Number(repeats.value),
    model: catalog.find(m => m.id === model.value), runtimeBuild, device, userAgent: navigator.userAgent, protocol: PROTOCOL_VERSION, prompt: PROMPT_VERSION,
    sampling: "catalog settings; random seed, unlike the desktop harness's fixed seeds",
    ...(name === "skill" ? { saysPerInstruction: SAYS } : {}),
    cases: name === "skill" ? played.map(c => ({ id: c.id, level: c.level, style: c.style, answer: c.answer, says: c.says.map(s => s.words(c.lesson.info.create())) })) : graded.map(c => ({ id: c.id, group: c.group, instruction: c.instruction, followUps: c.followUps ?? [], scriptedAnswer: c.answer, expectation: c.expectation, ...(c.authoredQuestion ? { authoredQuestion: c.authoredQuestion } : {}) })),
  };
  try {
    status(`Running ${cases.length} cases, ${report.repeats} times. Report: output/browser-${id}.json`);
    const shared = { host, modelId: model.value, repeats: report.repeats, signal: abort.signal, log, save: async (current: Run) => {
      showMeasures(current);
      await call(`report?id=${encodeURIComponent(id)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...report, pageWasHidden: hidden, savedAt: new Date().toISOString(), ...current }) });
    } };
    const run = name === "skill" ? await runSuite({ ...shared, cases: played, play: (c, id, seed, send) => playSkill(c, id, seed, send), measure: a => summarizeSkill(a) })
      : await runSuite({ ...shared, cases: graded, play: (c, id, seed, send) => evaluateCase(c, id, seed, send), measure: a => summarize(graded, a) });
    status(`${run.ended}. Report: output/browser-${id}.json`);
  } catch (e) { await host.unload(); status(`Stopped by an error: ${(e as Error).message}`); }
  finally { document.removeEventListener("visibilitychange", watch); start.disabled = false; stop.disabled = true; }
};
