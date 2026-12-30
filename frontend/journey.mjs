import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const home = mkdtempSync(join(tmpdir(), "nexora-phase2-"));
const server = spawn("../.venv/Scripts/python.exe", ["../backend/start.py"], {
  env: { ...process.env, NEXORA_TEST: "1", NEXORA_HOME: home },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    server.stdout.once("data", (b) => resolve(b.toString().trim()));
    server.on("exit", () => reject(Error("server stopped")));
  });
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const page = await browser.newPage({
    viewport: { width: 1320, height: 840 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(65000);
  await page.goto(url);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const nav = (name) =>
    page.locator("aside").getByTitle(name, { exact: true }).click();
  const image = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 550;
    const g = c.getContext("2d");
    g.fillStyle = "white";
    g.fillRect(0, 0, 800, 550);
    g.lineWidth = 5;
    for (const r of [
      [20, 25, 760, 75],
      [20, 125, 180, 390],
      [225, 125, 550, 310],
      [425, 460, 260, 65],
    ])
      g.strokeRect(...r);
    return c.toDataURL().split(",")[1];
  });
  await page
    .locator("input[type=file]")
    .setInputFiles({
      name: "Orchid design sketch.png",
      mimeType: "image/png",
      buffer: Buffer.from(image, "base64"),
    });
  await page
    .getByText("Orchid design sketch.png", { exact: true })
    .first()
    .waitFor();
  await page
    .getByLabel("Command", { exact: true })
    .fill("Find my previous UI sketch and generate an editable wireframe");
  await click("Submit");
  const preview = page.getByRole("dialog", { name: "Task preview" });
  const approve = preview.getByRole("button", { name: "Approve and trace" });
  assert(await approve.isDisabled());
  await preview.locator(".card").first().click();
  await approve.click();
  await page.getByLabel("Layer label").fill("Design & review");
  assert((await page.locator(".artboard g").count()) >= 4);
  const dl = page.waitForEvent("download");
  await click("Export SVG");
  const file = await dl;
  assert.equal(file.suggestedFilename(), "Nexora-wireframe.svg");
  const svg = readFileSync(await file.path(), "utf8");
  assert(
    svg.includes("Design &amp; review") &&
      !svg.includes("data-editor") &&
      !svg.includes("<script"),
  );
  console.log("Verified SVG export", svg.length);
  await click("Close task");
  await nav("AI Models");
  await page.getByText(/Recommended chat model/).waitFor();
  await nav("Settings");
  await page.getByText("Save preferences").waitFor();
  await nav("Live Vision");
  const street = "../backend/tests/fixtures/street.jpg";
  if (
    existsSync(street) &&
    (await page.getByText("Start camera").isEnabled())
  ) {
    const source = readFileSync(street).toString("base64");
    await page.evaluate(async (src) => {
      const photo = new Image();
      photo.src = "data:image/jpeg;base64," + src;
      await photo.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 768;
      canvas.height = 576;
      navigator.mediaDevices.getUserMedia = async () => {
        const stream = canvas.captureStream(10);
        const timer = setInterval(() => {
          if (!stream.active) clearInterval(timer);
          else canvas.getContext("2d").drawImage(photo, 0, 0);
        }, 100);
        window.testStream = stream;
        return stream;
      };
    }, source);
    await click("Start camera");
    await page
      .locator(".tracking")
      .filter({ hasText: "bicycle" })
      .first()
      .waitFor();
    await click("Pause");
    await click("Resume");
    await click("Save detection");
    await page.getByText("Saved and selected", { exact: true }).waitFor();
    await click("Stop");
    assert.equal(await page.evaluate(() => window.testStream.active), false);
    console.log("Verified detector, capture and shutdown");
  }
  assert.deepEqual(errors, []);
} finally {
  server.kill();
  await browser?.close();
}
