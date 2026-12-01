import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://fonts.googleapis.com/**", (request) => request.abort());
  await page.addInitScript(() => {
    localStorage.setItem("bakery-ledger-tutorial-v1", "complete");
    if (localStorage.getItem("bakery-ledger-v1")) return;
    const month = new Date().toISOString().slice(0, 7);
    const today = new Date().toLocaleDateString("en-CA");
    localStorage.setItem("bakery-ledger-v1", JSON.stringify({
      businessProfile: { name: "Juniper Bakehouse" },
      items: [
        { id: "flour", name: "Bread flour", type: "ingredient", unit: "kg", amount: 5, price: 12, stock: 3, minStock: 2 },
        { id: "butter", name: "Cultured butter", type: "ingredient", unit: "g", amount: 454, price: 7.25, stock: 360, minStock: 450, gramsPerTbsp: 14 },
        { id: "chocolate", name: "Dark chocolate", type: "ingredient", unit: "g", amount: 1000, price: 16, stock: 800 },
        { id: "boxes", name: "Kraft cookie box", type: "packaging", unit: "each", amount: 20, price: 14, stock: 18 },
      ],
      recipes: [
        {
          id: "cookies", name: "Brown butter cookies", category: "Cookies", yield: 24,
          saleFormat: "box", saleQuantity: 6, salePrice: 18, price: 3, prepMinutes: 25, bakeMinutes: 14, coolingMinutes: 30, laborMinutes: 30,
          lines: [
            { itemId: "flour", amount: 0.45, unit: "kg" },
            { itemId: "butter", amount: 240, unit: "g" },
            { itemId: "chocolate", amount: 300, unit: "g" },
            { itemId: "boxes", amount: 4, unit: "each" },
          ],
        },
        {
          id: "shortbread", name: "Sea salt shortbread", category: "Cookies", yield: 16,
          price: 2.5, bakeMinutes: 21, laborMinutes: 25,
          lines: [{ itemId: "flour", amount: 0.3, unit: "kg" }, { itemId: "butter", amount: 240, unit: "g" }],
        },
      ],
      sales: Array.from({ length: 24 }, (_, index) => {
        const amount = [115, 160, 102, 142, 175, 192, 220, 189, 235, 198, 122, 210][index % 12] + index * 4;
        return {
          id: "s" + index, date: month + "-" + String(index + 1).padStart(2, "0"),
          name: index % 2 ? "Sea salt shortbread" : "Brown butter cookies",
          recipeId: index % 2 ? "shortbread" : "cookies",
          net: amount, total: amount * 1.05, tax: amount * 0.05,
          cost: amount * 0.38, quantity: 20,
          paymentStatus: index < 2 ? "unpaid" : "paid",
        };
      }),
      expenses: [
        { id: "exp1", date: month + "-08", name: "Packaging supplies", amount: 115 },
        { id: "exp2", date: month + "-17", name: "Market booth", amount: 175 },
      ],
      productionPlans: [
        { id: "plan", date: today, recipeId: "cookies", recipeName: "Brown butter cookies", batches: 2, status: "planned" },
      ],
      orders: [],
      settings: { hourlyWage: 18, electricityRate: 0.25 },
      taxRates: { food: 0, other: 7 },
    }));
  });
  await mkdir("ui-preview", { recursive: true });
  async function capture(name, report = false) {
    await page.evaluate(() => document.fonts.ready);
    const image = await page.screenshot({ path: "ui-preview/" + name + ".jpg", type: "jpeg", quality: 67, animations: "disabled" });
    if (report) {
      const data = image.toString("base64");
      for (let offset = 0; offset < data.length; offset += 9000)
        console.log("PRODUCT_IMAGE", name, offset / 9000, data.slice(offset, offset + 9000));
    }
  }
  async function expectFit(label) {
    const width = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      available: document.documentElement.clientWidth,
    }));
    assert.ok(width.scroll <= width.available + 1, label + " overflows document: " + JSON.stringify(width));
  }

  await page.goto(url + "/#page=Overview");
  const nav = page.getByRole("navigation", { name: "Main workspace", exact: true });
  await page.getByRole("heading", { name: "Monthly performance" }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "Today’s work" }).isVisible(), true);
  const revenue = page.getByRole("img", { name: /Daily revenue and costs/ });
  await revenue.waitFor();
  assert.equal(await revenue.locator(".revenue-line").count(), 1);
  assert.equal(await page.getByRole("button", { name: "Record a sale", exact: true }).isVisible(), true);
  const monthInput = page.getByLabel("Reporting month");
  const initialMonth = await monthInput.inputValue();
  await monthInput.fill("2024-01");
  await page.getByText("Record sales or expenses to see your monthly trend.").waitFor();
  await monthInput.fill(initialMonth);
  await revenue.waitFor();
  await monthInput.blur();
  await expectFit("Desktop overview");
  await capture("desktop-overview", true);

  const editDashboard = page.getByRole("button", { name: "Customize dashboard", exact: true });
  await editDashboard.click();
  const customizer = page.getByRole("region", { name: "Customize dashboard", exact: true });
  await customizer.getByRole("button", { name: "Daily bars", exact: true }).click();
  assert.ok(await revenue.locator(".revenue-bar").count() > 10);
  await page.getByRole("button", { name: "Save dashboard", exact: true }).click();
  await customizer.waitFor({ state: "hidden" });
  await page.reload();
  assert.ok(await revenue.locator(".revenue-bar").count() > 10);

  await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
  assert.equal(await nav.getByRole("button", { name: "Kitchen", exact: true }).isVisible(), true);
  await nav.getByRole("button", { name: "Kitchen", exact: true }).click();
  await page.getByRole("button", { name: "Recipes", exact: true }).click();
  assert.equal(await page.getByRole("heading", { name: "Brown butter cookies", exact: true }).isVisible(), true);
  await expectFit("Collapsed sidebar recipe catalog");
  await page.getByRole("button", { name: "Expand sidebar", exact: true }).click();
  await page.getByRole("button", { name: "Edit recipe", exact: false }).first().click();
  const dialog = page.getByRole("dialog", { name: "Edit recipe", exact: true });
  await dialog.getByRole("region", { name: "Ingredients & packaging", exact: true }).waitFor();
  const desktopFooter = await dialog.locator(".modal-actions").boundingBox();
  const desktopDialog = await dialog.boundingBox();
  assert.ok(desktopFooter.y + desktopFooter.height <= desktopDialog.y + desktopDialog.height + 1);
  await capture("desktop-recipe", true);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  await page.setViewportSize({ width: 390, height: 844 });
  await nav.getByRole("button", { name: "Overview", exact: true }).click();
  await page.getByRole("heading", { name: "Monthly performance" }).waitFor();
  await expectFit("Phone overview");
  const toolsSelect = await page.getByLabel("More overview pages", { exact: true }).boundingBox();
  assert.ok(toolsSelect.x >= 0 && toolsSelect.x + toolsSelect.width <= 391);
  await capture("phone-overview", true);
  const search = page.getByRole("combobox", { name: /Search pages and records/ });
  await search.fill("recipes");
  await search.press("Enter");
  await page.getByRole("heading", { name: "Recipes", exact: true }).waitFor();
  await expectFit("Phone recipes");
  await page.getByRole("button", { name: "New recipe", exact: true }).click();
  const newRecipe = page.getByRole("dialog", { name: "New recipe", exact: true });
  await newRecipe.getByRole("region", { name: "Ingredients & packaging", exact: true }).waitFor();
  assert.equal(await newRecipe.getByRole("button", { name: "Save recipe" }).isVisible(), true);
  const mobileFooter = await newRecipe.locator(".modal-actions").boundingBox();
  const mobileDialog = await newRecipe.boundingBox();
  assert.ok(mobileFooter.y + mobileFooter.height <= mobileDialog.y + mobileDialog.height + 1);
  await capture("phone-recipe", true);
  await newRecipe.getByRole("button", { name: "Close", exact: true }).click();
  await nav.getByRole("button", { name: "Stock", exact: true }).click();
  await page.getByRole("button", { name: "Stock movements", exact: true }).click();
  await page.getByRole("heading", { name: "Stock movements", exact: true }).waitFor();
  await expectFit("Phone stock");
  await capture("phone-stock");
  await page.setViewportSize({ width: 320, height: 760 });
  await nav.getByRole("button", { name: "Overview", exact: true }).click();
  await expectFit("Small phone overview");
  assert.deepEqual(errors, []);
  console.log("Verified responsive navigation, dashboard settings, chart scales, recipe editor, and stock view.");
} finally {
  await browser?.close();
  server.kill();
}
