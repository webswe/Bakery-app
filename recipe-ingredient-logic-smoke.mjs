import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const url = "http://127.0.0.1:4173";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--strictPort"], { stdio: "inherit" });
let browser;
try {
  for (let i = 0; i < 50; i++) {
    if (await fetch(url).then(() => true, () => false)) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 430, height: 840 } });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => dialog.accept());
  await page.addInitScript(() => {
    localStorage.setItem("bakery-ledger-tutorial-v1", "complete");
    if (!localStorage.getItem("bakery-ledger-v1")) {
      localStorage.setItem("bakery-ledger-v1", JSON.stringify({
        items: [
          { id: "flour", name: "Flour", amount: 2, unit: "kg", price: 6 },
          { id: "crumbs", name: "Chocolate cookies", amount: 8, unit: "cookie", price: 4 },
          { id: "sugar", name: "Sugar", amount: 500, unit: "g", price: 0, needsPrice: true },
        ],
        recipes: [],
        sales: [],
        expenses: [],
        taxRates: { food: 5, other: 8 },
      }));
    }
  });
  const workspace = () => page.evaluate(() => JSON.parse(localStorage.getItem("bakery-ledger-v1")));
  const dataBefore = await (async () => {
    await page.goto(url + "/#page=Recipes");
    return workspace();
  })();
  const newRecipe = page.getByRole("button", { name: "New recipe", exact: true });
  await newRecipe.click();
  const studio = page.locator(".recipe-modal");
  const rows = studio.locator("[data-line]");
  const picks = (index) => rows.nth(index).getByRole("combobox", { name: "Recipe ingredient or packaging" });
  const units = (index) => rows.nth(index).getByRole("combobox", { name: "Recipe unit" });
  const quantity = (index) => rows.nth(index).getByLabel("Recipe quantity");
  const existing = studio.getByRole("button", { name: "Add existing ingredient or packaging" });
  const entry = studio.getByRole("region", { name: "New ingredient" });
  const quickAdd = studio.getByRole("button", { name: "Add new ingredient" });
  await studio.getByLabel("Recipe name", { exact: true }).fill("Cookie crumb bars");
  await studio.getByLabel("Sellable portions").fill("8");
  await existing.click();
  assert.equal(await picks(0).inputValue(), "");
  assert.equal(await units(0).isDisabled(), true);
  assert.equal(await studio.getByRole("button", { name: "Save ingredients as sub-recipe" }).isDisabled(), true);

  await picks(0).selectOption("flour");
  assert.equal(await units(0).inputValue(), "kg");
  await quantity(0).fill("1/2");
  await picks(0).selectOption("crumbs");
  assert.equal(await units(0).inputValue(), "cookie");
  assert.equal(await quantity(0).inputValue(), "");
  assert.deepEqual(await units(0).locator("option").evaluateAll((options) => options.map((option) => option.value)), ["each", "cookie"]);
  assert.equal(await studio.getByText("Materials total", { exact: false }).count(), 0);
  await studio.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.reload();
  await newRecipe.click();
  assert.equal(await picks(0).inputValue(), "crumbs");
  assert.equal(await units(0).inputValue(), "cookie");
  assert.equal(await quantity(0).inputValue(), "");
  await quantity(0).fill("3");
  assert.match(await rows.nth(0).innerText(), /\$1\.50 used \(3 cookies\)/);

  await quickAdd.click();
  await entry.getByLabel("Ingredient name").fill("  CHOCOLATE   cookies  ");
  await entry.getByRole("button", { name: /Use Chocolate cookies/ }).click();
  await entry.waitFor({ state: "hidden" });
  assert.equal(await picks(1).inputValue(), "crumbs");
  assert.equal(await quantity(1).evaluate((field) => field === document.activeElement), true);
  assert.deepEqual((await workspace()).items, dataBefore.items);
  await quantity(1).fill("1/2");

  await quickAdd.click();
  await entry.getByLabel("Ingredient name").fill("Vanilla cookies");
  await entry.getByLabel("Net package quantity").fill("12");
  await entry.locator('select[name="unit"]').selectOption("cookie");
  await entry.getByLabel("Grams per piece").fill("15");
  await entry.getByLabel("Package price ($)").fill("6");
  await entry.getByLabel("Package price ($)").press("Enter");
  await entry.waitFor({ state: "hidden" });
  assert.equal(await rows.count(), 3);
  assert.equal(await units(2).inputValue(), "cookie");
  assert.equal(await quantity(2).evaluate((field) => field === document.activeElement), true);
  await units(2).selectOption("g");
  await quantity(2).fill("22 1/2");
  assert.match(await rows.nth(2).innerText(), /\$0\.79 used \(1\.5 cookies\)/);
  assert.match(await studio.locator(".cost-summary").innerText(), /Materials total\s+\$2\.54/);

  await existing.click();
  await picks(3).selectOption("sugar");
  await quantity(3).fill("40");
  assert.equal(await rows.nth(3).getByText("Set a purchase price for Sugar.").isVisible(), true);
  assert.equal(await studio.locator(".cost-summary").count(), 0);
  await rows.nth(3).getByRole("button", { name: "Remove recipe item" }).click();
  await studio.getByRole("button", { name: "Save recipe", exact: true }).click();
  await studio.waitFor({ state: "hidden" });

  const saved = await workspace();
  assert.deepEqual(saved.items.slice(0, 3), dataBefore.items.map((item) => ({ ...item, taxCategory: "food" })));
  assert.equal(saved.items.length, 4);
  assert.equal(saved.items[3].gramsPerEach, 15);
  assert.equal(saved.items[3].tax, 5);
  assert.deepEqual(saved.recipes[0].lines, [
    { itemId: "crumbs", amount: 3, unit: "cookie" },
    { itemId: "crumbs", amount: 0.5, unit: "cookie" },
    { itemId: saved.items[3].id, amount: 22.5, unit: "g" },
  ]);
  assert.deepEqual(errors, []);
  console.log("Verified recipe draft restoration, duplicate reuse, quantity focus, cookie weights and incomplete pricing.");
} finally {
  await browser?.close();
  server.kill();
}
