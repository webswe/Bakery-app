import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const origin = "http://127.0.0.1:4173";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--strictPort"], { stdio: "inherit" });
let browser;
try {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await fetch(origin).then(() => true, () => false)) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem("bakery-ledger-tutorial-v1", "complete");
    if (localStorage.getItem("bakery-ledger-v1")) return;
    localStorage.setItem("bakery-ledger-v1", JSON.stringify({
      items: [{ id: "flour", name: "Bread flour", type: "ingredient", unit: "g", amount: 500, price: 4, stock: 300 }],
      recipes: [{ id: "rolls", name: "Dinner rolls", yield: 10, price: 3, lines: [{ itemId: "flour", amount: 200, unit: "g" }] }],
      productionPlans: [],
      sales: [],
      expenses: [],
      products: {},
      taxRates: { food: 0, other: 0 },
    }));
  });
  const workspace = () => page.evaluate(() => JSON.parse(localStorage.getItem("bakery-ledger-v1")));
  await page.goto(origin + "/#page=Daily+planner&day=2026-08-05");
  const preview = page.locator(".production-preview");
  await preview.getByText("10 portions", { exact: true }).waitFor();
  assert.match(await preview.innerText(), /Stock covers pending tasks/);
  const batches = page.getByLabel("Whole batches");
  await batches.fill("2");
  await preview.getByText("20 portions", { exact: true }).waitFor();
  assert.match(await preview.innerText(), /Bread flour · 100 g short/);
  assert.equal((await workspace()).productionPlans.length, 0);
  await page.getByRole("button", { name: "Add to plan", exact: true }).click();
  assert.equal((await workspace()).productionPlans.length, 1);
  const task = page.locator(".production-task").filter({ hasText: "Dinner rolls" });
  await task.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByLabel("Task date", { exact: true }).fill("2026-08-06");
  await batches.fill("1");
  await preview.getByText("10 portions", { exact: true }).waitFor();
  assert.match(await preview.innerText(), /Stock covers pending tasks through 2026-08-06/);
  await page.getByRole("button", { name: "Save task", exact: true }).click();
  assert.equal((await workspace()).productionPlans.length, 1);
  assert.equal((await workspace()).productionPlans[0].date, "2026-08-06");
  assert.equal((await workspace()).items[0].stock, 300);
  await page.getByRole("button", { name: "Review stock forecast", exact: true }).click();
  assert.equal(await page.getByLabel("Forecast through", { exact: true }).inputValue(), "2026-08-06");
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(widths[0] <= widths[1] + 1);
  assert.deepEqual(errors, []);
  console.log("Verified batch yield, shortage preview, rescheduling, and the date handoff to stock forecast.");
} finally {
  await browser?.close();
  server.kill();
}
