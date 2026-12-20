import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import start from "./dist/server/server.mjs";
import { api, localHosts } from "./bridge.mjs";
const host = "127.0.0.1:3017";
createServer(async (req, res) => {
  try {
    if (!localHosts.includes(req.headers.host)) return res.writeHead(403).end();
    if (req.url === "/audio-api") return await api(req, res, () => {});
    if (req.url === "/") {
      const page = await start.fetch(
        new Request("http://" + req.headers.host + "/"),
      );
      res.writeHead(page.status, Object.fromEntries(page.headers));
      return res.end(Buffer.from(await page.arrayBuffer()));
    }
    if (req.url === "/favicon.svg") {
      res.setHeader("Content-Type", "image/svg+xml");
      return res.end(
        await readFile(new URL("./dist/client/favicon.svg", import.meta.url)),
      );
    }
    if (/^\/assets\/[\w.-]+\.(js|css)$/.test(req.url)) {
      res.setHeader(
        "Content-Type",
        req.url.endsWith("css") ? "text/css" : "text/javascript",
      );
      return res.end(
        await readFile(new URL("./dist/client" + req.url, import.meta.url)),
      );
    }
    res.writeHead(404).end();
  } catch {
    res.writeHead(500).end("Local server error");
  }
}).listen(3017, "127.0.0.1", () =>
  console.log("MyAudioCutter running at http://" + host),
);
