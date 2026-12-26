import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { readHistory } from "./infra/reports.ts";
import { ComparisonError, createComparisons } from "./app/comparisons.ts";
import { comparisonIdSchema, emptyRequestSchema, selectionSchema } from "./domain/comparison.ts";
import { createSuites } from "./app/suites.ts";
import { suiteIdSchema, suiteLaunchSchema } from "./domain/suite.ts";

const media: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
};

export function createHistoryServer({ results, assets, piChat, catalog, suite }: {
  results: string; assets: string; catalog?: string; suite?: string; piChat?: { host?: string; port?: string };
}) {
  const { host: chatHost, port: chatPort } = piChat ?? {};
  const frameAncestor = (chatHost === "127.0.0.1" || chatHost === "localhost") &&
    chatPort && /^[1-9][0-9]{0,4}$/.test(chatPort) && Number(chatPort) <= 65535
    ? `http://${chatHost}:${chatPort}` : "'none'";
  const comparisons = createComparisons(results, catalog, (): boolean => suites.busy());
  const suites = createSuites(results, suite, (): boolean => comparisons.busy());
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", `default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors ${frameAncestor}; base-uri 'none'`);
    const host = req.headers.host;
    const port = req.socket.localPort;
    if ((host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) || (req.headers.origin && req.headers.origin !== `http://${host}`)) {
      return reply(res, 403, "Use the local dashboard URL");
    }
    const path = req.url?.split("?")[0];
    const suiteRoute = path?.match(/^\/api\/suites(?:\/([\w-]+)(\/cancel)?)?$/);
    if (path === "/api/suite-plan" || suiteRoute) {
      const id = suiteRoute?.[1];
      const cancel = suiteRoute?.[2];
      const mayPost = path === "/api/suites" || cancel;
      try {
        if (id && !suiteIdSchema.safeParse(id).success) throw new ComparisonError(404, "Suite run not found.");
        if (req.method === "GET" && !cancel) {
          const data = path === "/api/suite-plan" ? await suites.plan() : id ? await suites.get(id) : await suites.list();
          return json(res, 200, data);
        }
        if (req.method !== "POST" || !mayPost) {
          res.setHeader("Allow", cancel ? "POST" : mayPost ? "GET, POST" : "GET");
          return json(res, 405, { error: "Method not allowed." });
        }
        if (req.headers.origin !== `http://${host}`) return json(res, 403, { error: "Use the local dashboard URL." });
        const body = await readRequest(req);
        if (id) {
          if (!emptyRequestSchema.safeParse(body).success) throw new ComparisonError(400, "Cancellation does not accept launch options.");
          return json(res, 200, await suites.cancel(id));
        }
        const launch = suiteLaunchSchema.safeParse(body);
        if (!launch.success) throw new ComparisonError(400, "Review the saved suite plan before starting it.");
        return json(res, 201, await suites.launch(launch.data.revision));
      } catch (error) {
        if (error instanceof ComparisonError) return json(res, error.status, { error: error.message });
        return json(res, 503, { error: "Couldn’t read or save suite data. Check the local suite file and its dependencies." });
      }
    }
    const comparisonRoute = path?.match(/^\/api\/comparisons(?:\/([\w-]+)(?:\/(cancel|rerun))?)?$/);
    if (path === "/api/comparison-catalog" || comparisonRoute) {
      const id = comparisonRoute?.[1];
      const action = comparisonRoute?.[2];
      const mayPost = path === "/api/comparisons" || action !== undefined;
      try {
        if (id && !comparisonIdSchema.safeParse(id).success) throw new ComparisonError(404, "Comparison not found.");
        if (req.method === "GET" && !action) {
          const data = path === "/api/comparison-catalog" ? await comparisons.catalog() : id ? await comparisons.get(id) : await comparisons.list();
          return json(res, 200, data);
        }
        if (req.method !== "POST" || !mayPost) {
          res.setHeader("Allow", action ? "POST" : mayPost ? "GET, POST" : "GET");
          return json(res, 405, { error: "Method not allowed." });
        }
        if (req.headers.origin !== `http://${host}`) return json(res, 403, { error: "Use the local dashboard URL." });
        const body = await readRequest(req);
        if (!id) {
          const selection = selectionSchema.safeParse(body);
          if (!selection.success) throw new ComparisonError(400, "Choose a saved scenario, two distinct saved profiles and one to five attempts per profile.");
          return json(res, 201, await comparisons.launch(selection.data));
        }
        if (!emptyRequestSchema.safeParse(body).success) throw new ComparisonError(400, "This action does not accept launch options.");
        if (action === "cancel") return json(res, 200, comparisons.cancel(id));
        return json(res, 201, await comparisons.rerun(id));
      } catch (error) {
        if (error instanceof ComparisonError) return json(res, error.status, { error: error.message, changes: error.changes });
        return json(res, 503, { error: "Couldn’t read or save comparisons." });
      }
    }
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return reply(res, 405, "Method not allowed");
    }
    if (path === "/api/runs") {
      try {
        return reply(res, 200, JSON.stringify(await readHistory(results)), "application/json");
      } catch {
        return reply(res, 503, JSON.stringify({ error: "Couldn’t read the results folder." }), "application/json");
      }
    }

    const file = path === "/" ? "index.html"
      : path === "/favicon.svg" || (path && /^\/assets\/[a-zA-Z0-9_-]+\.(?:js|css)$/.test(path)) ? path.slice(1)
      : null;
    if (!file) return reply(res, 404, "Not found");
    try {
      reply(res, 200, await readFile(join(assets, file)), media[extname(file)]);
    } catch {
      reply(res, 404, "Dashboard asset not found. Build the dashboard first.");
    }
  });
  async function stopRuns() { await Promise.all([comparisons.shutdown(), suites.shutdown()]); }
  return Object.assign(server, { stopRuns });
}

async function readRequest(req: IncomingMessage): Promise<unknown> {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") throw new ComparisonError(415, "Expected a JSON request.");
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    length += chunk.length;
    if (length > 4096) {
      req.resume();
      throw new ComparisonError(413, "Request is too large.");
    }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new ComparisonError(400, "Invalid JSON request."); }
}

function json(res: ServerResponse, status: number, body: unknown) {
  return reply(res, status, JSON.stringify(body), "application/json; charset=utf-8");
}

function reply(res: ServerResponse, status: number, body: string | Buffer, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type });
  res.end(body);
}
