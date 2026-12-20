import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const audio = execFileSync("ffmpeg", [
  "-v",
  "error",
  "-f",
  "lavfi",
  "-i",
  "sine=duration=5",
  "-f",
  "wav",
  "pipe:1",
]);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const start = page.locator('input[aria-label="Start"]');
  await page.addInitScript(() => {
    window.showOpenFilePicker = undefined;
  });
  await page.goto("http://127.0.0.1:3017/", { waitUntil: "networkidle" });
  const chooser = page.waitForEvent("filechooser");
  await button("Open Mac file").click();
  await (
    await chooser
  ).setFiles({ name: "upload.wav", mimeType: "audio/wav", buffer: audio });
  await start.fill("1.5");
  await start.press("Enter");
  // Refresh before the debounced write.
  await page.reload();
  assert.equal(await start.inputValue(), "0:01.50");
  await button("Undo").click();
  assert.equal(await start.inputValue(), "0:00.00");

  // Keep this test independent of connected phones.
  const row = {
    id: "test",
    model: "Phone",
    path: "Music/test.wav",
    name: "test.wav",
  };
  let requests = 0;
  await page.route("**/audio-api", (route) =>
    route.fulfill(
      ++requests === 1
        ? { json: [row] }
        : { body: audio, contentType: "audio/wav" },
    ),
  );
  await button("Phone").click();
  await button("Phone · Music/test.wav").click();
  await page.getByRole("heading", { name: row.name }).waitFor();
  await start.fill("2");
  await start.press("Enter");
  await page.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem("cutter-draft"))?.blocks[0].start === 2,
  );
  await page.reload();
  assert.equal(await start.inputValue(), "0:02.00");
  assert.equal(requests, 2);
  console.log(
    "Upload, immediate refresh, undo and simulated phone restore passed.",
  );
} finally {
  await browser.close();
}
