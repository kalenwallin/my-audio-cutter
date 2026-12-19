import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
const bundle = await build({
  stdin: {
    contents:
      "import {createRoot} from 'react-dom/client';import Editor from './src/Editor';createRoot(document.getElementById('app')).render(<Editor mobile/>)",
    loader: "jsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  jsx: "automatic",
  minify: true,
  write: false,
  target: "chrome105",
  define: { "process.env.NODE_ENV": '"production"' },
});
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><style>${await readFile("src/style.css", "utf8")}</style></head><body><div id="app"></div><script>${bundle.outputFiles[0].text}</script></body></html>`;
await writeFile(
  "editor.generated.js",
  "export default " + JSON.stringify(html),
);
