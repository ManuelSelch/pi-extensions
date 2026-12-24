import { createServer, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { readHistory } from "./infra/reports.ts";

const media: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
};

export function createHistoryServer({ results, assets }: { results: string; assets: string }) {
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    const host = req.headers.host;
    const port = req.socket.localPort;
    if ((host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) || (req.headers.origin && req.headers.origin !== `http://${host}`)) {
      return reply(res, 403, "Use the local dashboard URL");
    }
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return reply(res, 405, "The dashboard is read-only");
    }

    const path = req.url?.split("?")[0];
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
}

function reply(res: ServerResponse, status: number, body: string | Buffer, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type });
  res.end(body);
}
