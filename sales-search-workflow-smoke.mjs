import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const origin = "http://127.0.0.1:4173";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--strictPort"], { stdio: "inherit" });
let browser;
try {
  for (let i = 0; i < 50; i++) {
    if (await fetch(origin).then(() => true, () => false)) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem("bakery-ledger-tutorial-v1", "complete");
    if (localStorage.getItem("bakery-ledger-v1")) return;
    const lines = [{ itemId: "flour", amount: 100, unit: "g" }];
    localStorage.setItem("bakery-ledger-v1", JSON.stringify({
      items: [{ id: "flour", name: "Bread flour", type: "ingredient", unit: "g", amount: 250, price: 3, stock: 300 }],
      recipes: [
        { id: "cake", name: "Velvet cake", category: "Cakes", yield: 8, price: 5, lines },
        { id: "cookies", name: "Vanilla cookies", category: "Cookies", yield: 12, price: 2, saleFormat: "box", saleQuantity: 6, salePrice: 12, lines },
        { id: "rolls", name: "Dinner rolls", category: "Bread", yield: 10, price: 2, lines },
      ],
      customers: [{ id: "sam", name: "Sam Rivera", email: "sam@example.test" }],
      quotes: [{ id: "qt", recipeId: "rolls", customer: "Sam Rivera", date: "2026-06-01", requestedPickupDate: "2099-06-10", snapshot: { recipeName: "Dinner rolls", portions: 10, total: 50 } }],
      products: { cookies: { quantity: 13, value: 8 }, rolls: { quantity: 10, value: 4 } },
      sales: [],
      expenses: [],
      salesTaxRate: 5,
      taxRates: { food: 0, other: 0 },
    }));
  });
  const workspace = () => page.evaluate(() => JSON.parse(localStorage.getItem("bakery-ledger-v1")));
  await page.goto(origin + "/#page=Overview");
  await page.locator(".page-actions").getByRole("button", { name: "Record a sale" }).click();
  const dialog = page.getByRole("dialog", { name: "Record a sale" });
  const rows = dialog.locator(".sale-cart-line");
  const dessert = (index) => rows.nth(index).locator("select");
  const quantity = (index) => rows.nth(index).getByLabel(/Quantity/);
  const save = dialog.getByRole("button", { name: "Save sale", exact: true });
  assert.equal(await dessert(0).inputValue(), "cookies");
  assert.equal(await dessert(0).locator("option[value=cake]").evaluate((option) => option.disabled), true);
  await dialog.getByRole("button", { name: "Add another dessert" }).click();
  assert.equal(await dessert(1).inputValue(), "");
  await dessert(1).selectOption("cookies");
  await quantity(1).fill("2");
  await rows.nth(1).getByText("Only 1 available for this line.").waitFor();
  assert.equal(await save.isDisabled(), true);
  await quantity(1).fill("");
  assert.equal(await quantity(1).inputValue(), "");
  await quantity(1).fill("1");
  await rows.nth(1).getByLabel("Discount ($)", { exact: true }).fill("2");
  assert.match(await dialog.locator(".sale-cart-total").innerText(), /\$23\.10/);
  await dialog.getByLabel("Customer book").selectOption("sam");
  await dialog.getByLabel("Customer book").selectOption("");
  assert.equal(await dialog.getByLabel("Customer name").inputValue(), "");
  await save.click();
  await dialog.waitFor({ state: "hidden" });
  const saved = await workspace();
  assert.equal(saved.products.cookies.quantity, 1);
  assert.equal(saved.sales.length, 2);
  assert.equal(saved.sales[1].total, 10.5);

  const search = page.getByRole("combobox", { name: /Search pages and records/ });
  await search.fill("Vanilla cookies");
  await search.press("Enter");
  const recipe = page.getByRole("dialog", { name: "Edit recipe", exact: true });
  await recipe.waitFor();
  assert.equal(await recipe.getByLabel("Recipe name", { exact: true }).inputValue(), "Vanilla cookies");
  await recipe.getByRole("button", { name: "Close", exact: true }).click();
  await search.fill("Bread flour");
  await search.press("Enter");
  const item = page.getByRole("dialog", { name: "Ingredient & packaging details", exact: true });
  await item.waitFor();
  assert.equal(await item.getByLabel("Item name", { exact: true }).inputValue(), "Bread flour");
  await item.getByRole("button", { name: "Close", exact: true }).click();
  await search.fill("Sam Rivera");
  await search.press("Enter");
  await page.getByRole("heading", { name: "Edit customer", exact: true }).waitFor();
  assert.equal(await page.locator('.customer-layout input[name="name"]').inputValue(), "Sam Rivera");
  await page.locator(".customer-layout").getByRole("button", { name: "Cancel", exact: true }).click();
  await search.fill("Sam Rivera");
  await search.press("Enter");
  await page.getByRole("heading", { name: "Edit customer", exact: true }).waitFor();

  await page.goto(origin + "/#page=Orders&quote=qt&day=2026-06-01");
  const deposit = page.getByLabel("Deposit received ($)", { exact: true });
  const accept = page.getByRole("button", { name: "Accept quote & plan production", exact: true });
  assert.equal(await page.getByLabel("Pickup date", { exact: true }).inputValue(), "2099-06-10");
  await deposit.fill("51");
  await page.getByRole("alert").getByText("Enter a deposit between $0.00 and $50.00.").waitFor();
  assert.equal(await accept.isDisabled(), true);
  await deposit.fill("15");
  await page.getByText("$35.00", { exact: true }).waitFor();
  await accept.click();
  await page.waitForURL(/order=/);
  await page.getByRole("heading", { name: "Sam Rivera", exact: true }).waitFor();
  const order = await workspace();
  assert.equal(order.orders[0].paid, 15);
  assert.equal(order.productionPlans[0].orderId, order.orders[0].id);

  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem("bakery-ledger-v1"));
    data.products = {};
    localStorage.setItem("bakery-ledger-v1", JSON.stringify(data));
  });
  await page.goto(origin + "/#page=Overview");
  await page.reload();
  await page.locator(".page-actions").getByRole("button", { name: "Record a sale" }).click();
  await dialog.getByRole("heading", { name: "No desserts ready to sell" }).waitFor();
  assert.equal(await dialog.getByRole("button", { name: "Save sale", exact: true }).isDisabled(), true);
  await dialog.getByRole("button", { name: "Open Daily Planner", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
  await page.getByRole("heading", { name: "Production plan", exact: true }).waitFor();

  assert.deepEqual(errors, []);
  console.log("Verified stock-aware sales, exact search record opening, and future pickup order creation.");
} finally {
  await browser?.close();
  server.kill();
}
