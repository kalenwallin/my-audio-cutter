import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { randomUUID, createHash } from "node:crypto";
import { formats, extension, renderArgs } from "./src/audio.mjs";
const run = async (bin, ...args) =>
  (
    await promisify(execFile)(bin, args, {
      timeout: 180000,
      maxBuffer: 16000000,
    })
  ).stdout;
const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
const files = new Map();
const sha = (data) => createHash("sha256").update(data).digest("hex");
async function list() {
  const devices = (await run("adb", "devices"))
    .split("\n")
    .filter((s) => /\sdevice$/.test(s))
    .map((s) => s.split(/\s/)[0]);
  if (!devices.length)
    throw Error(
      "No authorized device. Connect USB and approve debugging, or pair wireless debugging.",
    );
  const rows = [];
  for (const [id, f] of files) if (!f.hash) files.delete(id);
  for (const serial of devices) {
    const shell = (cmd) => run("adb", "-s", serial, "shell", cmd);
    const model = (await shell("getprop ro.product.model")).trim();
    const paths = await shell(
      "find /sdcard/Music /sdcard/Download /sdcard/Recordings /sdcard/Podcasts /sdcard/Ringtones -type f -print0 2>/dev/null || true",
    );
    for (const path of paths.split("\0")) {
      if (
        !Object.hasOwn(formats, extension(path)) ||
        !path.startsWith("/sdcard/") ||
        /[\r\n]/.test(path)
      )
        continue;
      const id = randomUUID();
      files.set(id, { serial, path, shell });
      rows.push({
        id,
        model,
        path: path.slice(8),
        name: path.split("/").pop(),
      });
    }
  }
  return rows;
}
async function phoneSave(f, data, output, ext, replace) {
  const { serial, path, shell } = f;
  const target = replace
    ? path
    : path.slice(0, path.lastIndexOf(".")) + " (cut)." + ext;
  const stage = path + "." + randomUUID() + ".tmp";
  const hash = async (p) =>
    (await shell("sha256sum " + quote(p))).split(" ")[0];
  if (replace && extension(path) !== ext) throw Error("Format mismatch");
  try {
    await run("adb", "-s", serial, "push", output, stage);
    if ((await hash(stage)) !== sha(data))
      throw Error("Transfer verification failed");
    if (replace && (await hash(path)) !== f.hash)
      throw Error("Phone file changed. Reopen it before replacing.");
    if (
      !replace &&
      (
        await shell("if [ -e " + quote(target) + " ]; then echo exists; fi")
      ).trim()
    )
      throw Error("A cut copy exists. Rename it first.");
    await shell(
      "mv " +
        (replace ? "-f" : "-n") +
        " " +
        quote(stage) +
        " " +
        quote(target),
    );
    if ((await hash(target)) !== sha(data))
      throw Error("Could not verify phone file");
    await shell(
      "am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d " +
        quote(
          "file://" +
            encodeURI(target).replaceAll("#", "%23").replaceAll("?", "%3F"),
        ),
    ).catch(() => {});
    return target;
  } finally {
    await shell("rm -f " + quote(stage)).catch(() => {});
  }
}
// Both names reach only this Mac's loopback; dev-directory links use localhost.
export const localHosts = ["127.0.0.1:3017", "localhost:3017"];
export async function api(req, res, next) {
  if (req.url != "/audio-api") return next();
  if (
    req.method !== "POST" ||
    !localHosts.includes(req.headers.host) ||
    req.headers.origin !== "http://" + req.headers.host ||
    req.headers["x-cutter"] !== "1"
  ) {
    res.writeHead(403).end();
    return;
  }
  res.setHeader("Cache-Control", "no-store");
  const dir = await mkdtemp(tmpdir() + "/cutter-");
  try {
    const url = new URL("http://local");
    const form = await new Request(url, {
      method: "POST",
      headers: req.headers,
      body: req,
      duplex: "half",
    }).formData();
    const { op, id, blocks, ext, replace } = JSON.parse(form.get("info"));
    if (op === "list") return res.end(JSON.stringify(await list()));
    const input = dir + "/source";
    const f = files.get(id);
    if (id) {
      if (!f) throw Error("Refresh the phone list and reopen this file.");
      await run("adb", "-s", f.serial, "pull", f.path, input);
      const bytes = await readFile(input);
      if (op === "open") {
        if (f.hash && f.hash !== sha(bytes))
          throw Error("Please refresh the phone list");
        f.hash = sha(bytes);
        return res.end(bytes);
      }
      if (sha(bytes) !== f.hash) throw Error("File changed. Reopen the track.");
    } else
      await writeFile(
        input,
        new Uint8Array(await form.get("file").arrayBuffer()),
      );
    if (!Object.hasOwn(formats, ext)) throw Error("Unknown format");
    const output = dir + "/edited." + ext;
    await run(
      "ffmpeg",
      "-nostdin",
      "-v",
      "error",
      ...renderArgs(input, output, blocks, ext),
    );
    const data = await readFile(output);
    if (!data.length) throw Error("Empty result");
    if (f) return res.end(await phoneSave(f, data, output, ext, replace));
    res.setHeader("Content-Type", formats[ext][0]);
    res.end(data);
  } catch (e) {
    res.statusCode = 400;
    res.end(
      e.code === "ENOENT"
        ? "Install adb and ffmpeg on the Mac."
        : e.message.slice(-350),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
