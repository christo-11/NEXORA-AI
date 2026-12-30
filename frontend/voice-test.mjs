import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { readFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const home = mkdtempSync(join(tmpdir(), "nexora-voice-"));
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
  browser = await chromium.launch({
    channel: "msedge",
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  const p = await browser.newPage({ viewport: { width: 1320, height: 850 } });
  p.setDefaultTimeout(30000);
  p.on("pageerror", (e) => console.log("Page error", e.message));
  p.on("response", (r) => {
    if (r.status() >= 400)
      console.log("Request", new URL(r.url()).pathname, r.status());
  });
  await p.goto(url);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const nav = (name) =>
    p.locator("aside").getByTitle(name, { exact: true }).click();
  await nav("Settings");
  await p.getByLabel(/Enable hold-to-talk/).check();
  await click("Save preferences");
  await p.locator(".privacy").filter({ hasText: /Saved/ }).waitFor();
  console.log("Preferences applied");
  await nav("Home");
  await p.evaluate(async (base64) => {
    const ctx = new AudioContext();
    const sample = await ctx.decodeAudioData(
      Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer,
    );
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (!constraints.audio) throw Error("Test permits audio only");
      const target = ctx.createMediaStreamDestination();
      const source = ctx.createBufferSource();
      source.buffer = sample;
      source.connect(target);
      source.start(ctx.currentTime + 0.3);
      window.sampleStream = target.stream;
      return target.stream;
    };
  }, readFileSync("../backend/tests/fixtures/spoken.wav").toString("base64"));
  const talk = p.getByRole("button", { name: "Hold to talk" });
  await p.waitForFunction(
    () => document.querySelector(".talk button")?.disabled === false,
  );
  await talk.focus();
  await p.keyboard.down("Space");
  await p.getByText("Listening", { exact: true }).first().waitFor();
  await p.waitForTimeout(5350);
  await p.keyboard.up("Space");
  await p.waitForFunction(() =>
    document.querySelector("textarea").value.toLowerCase().includes("project"),
  );
  console.log("Recognized", await p.locator("textarea").inputValue());
  assert.equal(await p.evaluate(() => window.sampleStream.active), false);
  await talk.focus();
  await p.keyboard.down("Space");
  await p.getByText("Listening", { exact: true }).first().waitFor();
  await p.keyboard.press("Escape");
  await p.keyboard.up("Space");
  assert.equal(await p.evaluate(() => window.sampleStream.active), false);
  console.log("Microphone stopped on Escape");
  await nav("AI Models");
  await p
    .getByRole("button", { name: /qwen2.5:0.5b/ })
    .first()
    .click();
  await nav("Ask Nexora");
  await click("Note");
  await p
    .getByPlaceholder("What should Nexora remember?")
    .fill("The museum opens on Thursday.");
  await click("Save note");
  await p.getByText("Saved and selected").waitFor();
  await p
    .getByLabel("Command", { exact: true })
    .fill("On what day does the museum open?");
  await click("Submit");
  await p.getByRole("button", { name: "Read aloud" }).waitFor();
  const reply = await p
    .locator("section")
    .filter({ hasText: "Read aloud" })
    .innerText();
  console.log("Local UI answer", reply.slice(0, 200));
  assert.match(reply, /Thursday/i);
  assert.doesNotMatch(reply, /\b20\d{2}\b/);
  console.log(
    "Local voice count",
    await p.evaluate(
      () => speechSynthesis.getVoices().filter((v) => v.localService).length,
    ),
  );
  const png = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 960;
    c.height = 180;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "black";
    ctx.font = "60px Nirmala UI";
    ctx.fillText("മലയാളം കേരളം", 30, 110);
    return c.toDataURL().split(",")[1];
  });
  await p.locator("input[type=file]").setInputFiles({
    name: "sample.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await nav("Recall");
  await p.locator(".card").filter({ hasText: "sample.png" }).first().click();
  console.log("Malayalam OCR", await p.locator(".modal textarea").inputValue());
} finally {
  server.kill();
  await browser?.close();
}
