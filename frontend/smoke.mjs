import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const home = mkdtempSync(join(tmpdir(), "nexora-"));
const browser = await chromium.launch({
  channel: "msedge",
  headless: true,
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
let server;
try {
  for (let pass = 0; pass < 2; pass++) {
    server = spawn("../.venv/Scripts/python.exe", ["../backend/start.py"], {
      env: { ...process.env, NEXORA_TEST: "1", NEXORA_HOME: home },
      stdio: ["ignore", "pipe", "inherit"],
    });
    const url = await new Promise((resolve, reject) => {
      server.stdout.once("data", (b) => resolve(b.toString().trim()));
      server.on("exit", () => reject(Error("server stopped")));
    });
    const page = await browser.newPage();
    page.setDefaultTimeout(20000);
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        const stream = canvas.captureStream(10);
        const id = setInterval(() => {
          ctx.fillRect(0, 0, 100, 100);
          if (!stream.active) clearInterval(id);
        }, 100);
        return stream;
      };
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(url);
    const click = async (name) =>
      page.getByRole("button", { name, exact: true }).first().click();
    const nav = async (name) =>
      page.locator("aside").getByTitle(name, { exact: true }).click();
    if (!pass) {
      await click("Capture");
      await click("Webcam");
      await page.waitForFunction(
        () => document.querySelector("video")?.videoWidth > 0,
      );
      await click("Save frame");
      await page.locator(".pic img").waitFor();
      await page.locator(".card").first().click();
      page.once("dialog", (d) => d.accept());
      await click("Delete");
      await page.getByText("Your memory starts here").waitFor();
      await click("Note");
      await page
        .getByPlaceholder("What should Nexora remember?")
        .fill("Green notebook");
      await click("Save note");
      await page.getByText("Green notebook").first().waitFor();
    } else {
      await nav("Recall");
      await page
        .getByPlaceholder("Search names and indexed text")
        .fill("Find my notebook");
      await click("Select Green notebook");
      await nav("DeskPilot");
      await click("Save workflow");
      await click("Open");
      await click("Review run");
      await page.route(
        "**/api/report",
        async (route) => {
          await new Promise((r) => setTimeout(r, 1500));
          await route.abort().catch(() => {});
        },
        { times: 1 },
      );
      await click("Approve and download");
      await click("Cancel");
      await page.getByText("Cancelled").waitFor();
      await click("Review run");
      const dl = page.waitForEvent("download");
      await click("Approve and download");
      assert.equal((await dl).suggestedFilename(), "Nexora.xlsx");
      for (const name of [
        "Home",
        "Ask Nexora",
        "Visual Memory",
        "Files",
        "Activity History",
        "AI Models",
        "Settings",
        "Recall",
      ])
        await nav(name);
      await page.locator(".card").first().click();
      page.once("dialog", (d) => d.accept());
      await click("Delete");
      await page.getByText("Your memory starts here").waitFor();
    }
    assert.deepEqual(errors, []);
    await page.close();
    await new Promise((resolve) => {
      server.once("exit", resolve);
      server.kill();
    });
    console.log("Pass", pass + 1);
  }
} finally {
  server?.kill();
  await browser.close();
}
