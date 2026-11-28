import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { chromium } from "playwright";

const origin = "http://127.0.0.1:4173/";
const server = spawn(process.execPath, [
  "node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1",
  "--port", "4173", "--strictPort",
], { stdio: "inherit" });
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch {}
    if (attempt > 45) throw Error("Vite preview did not start");
    await setTimeout(200);
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route("https://fonts.*.com/**", (route) => route.abort());
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("bakery-ledger-tutorial-v1", "complete");
    window.bakeryDesktop = {
      getUpdateState: async () => ({ state: "idle" }),
      onUpdateStatus: () => () => {},
      createDeviceBackup: async () => {
        sessionStorage.setItem("backup-requests", String(Number(sessionStorage.getItem("backup-requests") || 0) + 1));
        return { available: true };
      },
    };
    if (sessionStorage.getItem("recovery-smoke")) return;
    sessionStorage.setItem("recovery-smoke", "seeded");
    const data = {
      items: [{ id: "flour", name: "Recovery Flour", amount: 1000, unit: "g", price: 5, type: "ingredient" }],
      recipes: [{ id: "cookies", name: "Recovery Cookies", category: "Cookies", yield: 6, price: 3, lines: [{ itemId: "flour", unit: "g", amount: 100 }] }],
      sales: [],
      expenses: [],
      businessProfile: { name: "Recovery Bakery" },
    };
    localStorage.setItem("bakery-ledger-v1", "{corrupted ledger");
    localStorage.setItem("bakery-ledger-backups-v1", JSON.stringify([null, { day: "2026-11-27", data }]));
  });

  await page.goto(origin + "#page=Recipes");
  await page.getByRole("heading", { name: "Recover your workspace" }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("bakery-ledger-v1")), "{corrupted ledger");
  assert.equal(await page.evaluate(() => sessionStorage.getItem("backup-requests")), null);
  await page.getByRole("combobox", { name: "Local restore point" }).selectOption({ label: "Before changes on 2026-11-27" });
  await page.getByText("Ready to restore").waitFor();
  await page.getByRole("button", { name: "Restore selected backup" }).click();
  await page.getByRole("heading", { name: "Recovery Cookies" }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("bakery-ledger-unreadable-v1")), "{corrupted ledger");
  console.log("PASS damaged workspace opens recovery, preserves bytes and restores a valid local snapshot");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Remove", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).waitFor();
  await page.goto(origin + "#page=App+customization");
  await page.getByRole("button", { name: /^Larger/ }).click();
  await page.getByRole("button", { name: "Save customization" }).click();
  await page.getByText("App customization saved.").waitFor();
  await page.getByRole("button", { name: "Undo", exact: true }).waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("bakery-ledger-v1")).recipes.length), 0);
  console.log("PASS later saves invalidate Undo for prior deletions");

  const other = await context.newPage();
  await other.goto(origin + "#page=App+customization");
  await other.getByRole("button", { name: /^Standard/ }).click();
  await other.getByRole("button", { name: "Save customization" }).click();
  await other.getByText("App customization saved.").waitFor();
  await page.getByRole("button", { name: "Save customization" }).click();
  await page.getByText("The workspace changed in another window. Reload before saving or restoring.").waitFor();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("bakery-ledger-v1")).settings.appearance.textSize), "standard");
  console.log("PASS stale window cannot overwrite the updated workspace");
} finally {
  await browser?.close();
  server.kill();
}
