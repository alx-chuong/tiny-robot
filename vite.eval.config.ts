import { mkdirSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vite";
import type { Plugin } from "vite";
import { provenance } from "./scripts/eval-freeze.ts";
import web from "./vite.web.config.ts";

// Developer evaluation page over the browser model host. Never built or
// shipped. The page posts checkpoints here; reports go to ignored output/.
const output = fileURLToPath(new URL("./output/", import.meta.url));
const read = async (request: IncomingMessage) => {
  const parts: Buffer[] = []; let size = 0;
  for await (const part of request) { parts.push(part as Buffer); size += (part as Buffer).length; if (size > 64 * 2 ** 20) throw new Error("Report is too large."); }
  return JSON.parse(Buffer.concat(parts).toString("utf8")) as object;
};
const reports: Plugin = {
  name: "evaluation-reports",
  configureServer(server) {
    const started = new Map<string, object>(); // provenance from the first checkpoint
    server.middlewares.use("/__eval", (request, response) => void (async () => {
      const answer = (code: number, body: object) => { response.writeHead(code, { "content-type": "application/json" }); response.end(JSON.stringify(body)); };
      try {
        const url = new URL(request.url ?? "/", "http://localhost"), id = url.searchParams.get("id") ?? "";
        if (request.headers["sec-fetch-site"] !== "same-origin") return answer(403, { error: "Same-origin only." });
        if (request.method === "GET" && url.pathname === "/provenance") return answer(200, provenance());
        if (request.method !== "POST" || url.pathname !== "/report" || !/^[\w.-]{1,120}$/.test(id)) return answer(404, { error: "Unknown request." });
        const body = await read(request) as { ended?: string }, first = !started.has(id);
        if (first) started.set(id, provenance());
        mkdirSync(output, { recursive: true });
        writeFileSync(`${output}browser-${id}.json`, JSON.stringify({ ...body, evaluation: started.get(id), ...(body.ended === "running" ? {} : { evaluationAtEnd: provenance() }) }, null, 2), { flag: first ? "wx" : "w" });
        answer(200, { saved: true });
      } catch (error) { answer(500, { error: (error as Error).message }); }
    })());
  },
};
export default mergeConfig(web, defineConfig({ plugins: [reports], optimizeDeps: { entries: ["scripts/web-eval/index.html"] }, server: { port: 1432, watch: { ignored: ["**/output/**"] } } }));
