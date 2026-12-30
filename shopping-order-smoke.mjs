import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const url = "http://127.0.0.1:4173";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--strictPort"], { stdio: "inherit" });
let browser;
try {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (await fetch(url).then(() => true, () => false)) break;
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
      items: [
        { id: "flour", name: "Bread flour", supplier: "Mill", type: "ingredient", unit: "g", amount: 250, price: 3, stock: 300, minStock: 200 },
        { id: "butter", name: "Cultured butter", supplier: "Dairy", type: "ingredient", unit: "g", amount: 100, price: 0, stock: 20, minStock: 50, needsPrice: true },
      ],
      recipes: [{ id: "rolls", name: "Dinner rolls", yield: 10, price: 3, lines: [{ itemId: "flour", amount: 200, unit: "g" }] }],
      productionPlans: [{ id: "roll-plan", date: "2026-08-05", recipeId: "rolls", batches: 2, status: "planned" }],
      sales: [],
      expenses: [],
      products: {},
      taxRates: { food: 0, other: 0 },
    }));
  });
  const readWorkspace = () => page.evaluate(() => JSON.parse(localStorage.getItem("bakery-ledger-v1")));
  await page.goto(url + "/#page=Shopping+list&day=2026-08-05");
  const workspace = page.locator(".shopping-workspace");
  const flourRow = workspace.locator(".shopping-row").filter({ hasText: "Bread flour" });
  await flourRow.waitFor();
  assert.match(await flourRow.innerText(), /2 packages · 500 g/);
  assert.match(await flourRow.innerText(), /100 g for production · 200 g to reach minimum stock/);
  assert.equal(await workspace.getByText("Priced subtotal", { exact: true }).count(), 1);
  await workspace.getByLabel(/Purchases to include/).selectOption("production");
  assert.match(await flourRow.innerText(), /1 package · 250 g/);
  assert.equal(await workspace.getByText("Cultured butter").count(), 0);
  const check = flourRow.getByRole("checkbox");
  await check.check();
  await workspace.getByRole("button", { name: "Save purchase order", exact: true }).click();
  await workspace.getByRole("heading", { name: "Saved purchase order", exact: true }).waitFor();
  assert.equal(await check.isChecked(), true);
  const saved = (await readWorkspace()).purchaseOrders[0];
  assert.deepEqual(saved.checkedItemIds, ["flour"]);
  assert.equal(saved.rows[0].buyQuantity, 250);

  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem("bakery-ledger-v1"));
    data.items[0].stock = 1000;
    data.items[0].price = 30;
    localStorage.setItem("bakery-ledger-v1", JSON.stringify(data));
  });
  await page.reload();
  assert.equal(await check.isChecked(), true);
  assert.match(await flourRow.innerText(), /1 package · 250 g/);
  assert.match(await flourRow.innerText(), /\$3\.00/);
  await check.uncheck();
  await page.reload();
  assert.equal(await check.isChecked(), false);

  const download = page.waitForEvent("download");
  await workspace.getByRole("button", { name: "Export CSV" }).click();
  const csv = await download;
  assert.equal(csv.suggestedFilename(), "bakery-purchase-order-2026-08-05.csv");
  assert.match(await readFile(await csv.path(), "utf8"), /"Mill","Bread flour","1","250","g","3"/);
  await page.emulateMedia({ media: "print" });
  assert.equal(await workspace.getByRole("heading", { name: "Supplier Purchase Order", exact: true }).isVisible(), true);
  await page.emulateMedia({ media: "screen" });

  await workspace.getByRole("button", { name: "Purchase orders", exact: true }).click();
  await page.getByRole("button", { name: "Open list", exact: true }).click();
  await flourRow.waitFor();
  assert.equal((await readWorkspace()).items[0].stock, 1000);
  assert.equal((await readWorkspace()).purchaseOrders.length, 1);
  const width = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(width[0] <= width[1] + 1);
  assert.deepEqual(errors, []);
  console.log("Verified purchase filters, supplier history, saved checkmarks, CSV, and print layout.");
} finally {
  await browser?.close();
  server.kill();
}
