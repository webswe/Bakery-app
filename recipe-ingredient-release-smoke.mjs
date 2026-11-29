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
  const page = await browser.newPage({ viewport: { width: 420, height: 840 } });
  page.setDefaultTimeout(10000);
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("dialog", (dialog) => dialog.accept());
  await page.addInitScript(() => {
    localStorage.setItem("bakery-ledger-tutorial-v1", "complete");
    if (!localStorage.getItem("bakery-ledger-v1")) {
      localStorage.setItem("bakery-ledger-v1", JSON.stringify({
        items: [{ id: "flour", name: "Flour", amount: 2, unit: "kg", price: 6 }],
        recipes: [],
        sales: [],
        expenses: [],
        taxRates: { food: 5, other: 8 },
      }));
    }
  });
  await page.goto(url + "/#page=Recipes");
  await page.getByRole("button", { name: "New recipe", exact: true }).click();
  const studio = page.locator(".recipe-modal");
  await studio.getByLabel("Recipe name", { exact: true }).fill("Cookie crumb bars");
  await studio.getByLabel("Sellable portions").fill("8");
  await studio.getByRole("button", { name: "Add existing ingredient or packaging" }).click();
  await studio.getByLabel("Recipe quantity").fill("1/2");
  await studio.getByRole("button", { name: "Add new ingredient" }).click();

  const entry = studio.getByRole("region", { name: "New ingredient" });
  const ingredientName = entry.getByLabel("Ingredient name");
  assert.equal(await ingredientName.evaluate((input) => input === document.activeElement), true);
  assert.equal(await entry.locator('select[name="unit"]').locator('option[value="cookie"]').textContent(), "Cookies");
  const saveIngredient = entry.getByRole("button", { name: "Save ingredient", exact: true });
  await saveIngredient.click();
  assert.equal(await entry.isVisible(), true, "A blank ingredient should fail native validation");
  await ingredientName.fill("Chocolate sandwich cookies");
  await entry.getByLabel("Net package quantity").fill("8");
  await entry.locator('select[name="unit"]').selectOption("cookie");
  await entry.getByLabel("Package price ($)").fill("4");
  await entry.getByLabel("Package price ($)").press("Enter");

  await entry.waitFor({ state: "hidden" });
  assert.equal(await studio.getByLabel("Recipe name", { exact: true }).inputValue(), "Cookie crumb bars");
  const rows = studio.locator("[data-line]");
  assert.equal(await rows.count(), 2);
  assert.equal(await rows.first().getByLabel("Recipe quantity").inputValue(), "1/2");
  assert.equal((await rows.last().locator("select[name=itemId] option:checked").textContent()).trim(), "Chocolate sandwich cookies");
  assert.equal(await rows.last().locator("select[name=lineUnit]").inputValue(), "cookie");

  const workspace = () => page.evaluate(() => JSON.parse(localStorage.getItem("bakery-ledger-v1")));
  let saved = await workspace();
  assert.equal(saved.recipes.length, 0);
  assert.equal(saved.items.length, 2);
  assert.equal(saved.items[1].tax, 5);
  assert.equal(saved.items[1].unit, "cookie");
  assert.equal(saved.items[1].stock || 0, 0);
  await studio.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.reload();
  await page.getByRole("button", { name: "New recipe", exact: true }).click();
  assert.equal(await studio.getByLabel("Recipe name", { exact: true }).inputValue(), "Cookie crumb bars");
  assert.equal(await rows.count(), 2);
  assert.equal(await rows.last().locator("select[name=lineUnit]").inputValue(), "cookie");
  await rows.last().getByLabel("Recipe quantity").fill("3");
  await studio.getByRole("button", { name: "Save recipe", exact: true }).click();
  await studio.waitFor({ state: "hidden" });
  saved = await workspace();
  assert.equal(saved.recipes[0].name, "Cookie crumb bars");
  assert.deepEqual(saved.recipes[0].lines, [
    { itemId: "flour", amount: 0.5, unit: "kg" },
    { itemId: saved.items[1].id, amount: 3, unit: "cookie" },
  ]);
  assert.deepEqual(pageErrors, []);
  console.log("Created a cookie-count ingredient on a narrow screen, preserved recipe draft fields, and saved both records.");
} finally {
  await browser?.close();
  server.kill();
}
