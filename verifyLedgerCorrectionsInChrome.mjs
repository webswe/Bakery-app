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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route("https://fonts.*.com/**", (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem("bakery-ledger-tutorial-v1", "complete");
    if (localStorage.getItem("bakery-ledger-v1") !== null) return;
    const date = new Date().toLocaleDateString("en-CA");
    localStorage.setItem("bakery-ledger-v1", JSON.stringify({
      items: [{ id: "flour", name: "Flour", amount: 1000, unit: "g", price: 5, type: "ingredient" }],
      recipes: [{ id: "cookies", name: "Cookies", category: "Cookies", yield: 6, price: 3, lines: [{ itemId: "flour", unit: "g", amount: 100 }] }],
      recipeComponents: [{ id: "mix", name: "Batch mix", lines: [{ itemId: "flour", unit: "g", amount: 250 }] }],
      orders: [{ id: "cancelled", recipeId: "cookies", customer: "Sample Customer", recipeName: "Cookies", status: "cancelled", pickupDate: date, portions: 6, paid: 20, total: 40 }],
      sales: [{ id: "mistake", recipeId: "cookies", name: "Accidental sale", date, quantity: 1, total: 10, cost: 4, stockTracked: true, paymentStatus: "paid" }],
      products: { cookies: { quantity: 2, value: 8 } },
      payments: [{ id: "mistake-payment", saleId: "mistake", date, amount: 10, kind: "payment" }],
      expenses: [],
    }));
  });

  await page.goto(origin + "#page=Recipes");
  const dialog = page.getByRole("dialog", { name: /Recipe studio/ });
  const open = () => page.getByRole("button", { name: "New recipe" }).click();
  const close = async () => {
    page.once("dialog", (popup) => popup.accept());
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    await dialog.waitFor({ state: "detached" });
  };
  const draft = () => page.evaluate(() => JSON.parse(localStorage.getItem("bakery-ledger-recipe-draft-new-v1")));
  await open();
  await dialog.getByRole("button", { name: "Add ingredient or packaging" }).click();
  await dialog.getByRole("button", { name: /Batch mix/ }).click();
  assert.equal((await draft()).lines.length, 2);
  await close();
  await open();
  await dialog.getByText("Recovered your autosaved draft.").waitFor();
  assert.equal(await dialog.getByRole("textbox", { name: "Recipe quantity" }).count(), 2);
  await dialog.getByRole("button", { name: "Remove recipe item" }).first().click();
  assert.equal((await draft()).lines.length, 1);
  assert.equal((await draft()).lines[0].amount, 250);
  await close();
  console.log("PASS recipe additions, presets, and removals survive closing the draft");

  await page.goto(origin + "#page=Orders&order=cancelled");
  await page.getByRole("button", { name: "Record a refund" }).click();
  const method = page.getByRole("combobox", { name: "Entry type" });
  assert.equal(await method.inputValue(), "refund");
  assert.equal(await method.isDisabled(), true);
  await page.getByRole("spinbutton", { name: "Amount", exact: true }).fill("20");
  await page.getByRole("button", { name: "Record refund" }).click();
  const receipt = page.getByRole("button", { name: "Record refund" });
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("bakery-ledger-v1")).orders[0].paid === 0);
  assert.equal(await receipt.isDisabled(), true);
  console.log("PASS a cancelled order can record a full refund against its original deposit");

  await page.goto(origin + "#page=Overview");
  let confirmed = "";
  page.once("dialog", (popup) => {
    confirmed = popup.message();
    return popup.accept();
  });
  await page.getByRole("row").filter({ hasText: "Accidental sale" }).getByRole("button", { name: "Delete transaction" }).click();
  assert.match(confirmed, /recorded payment and refund entries/);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("bakery-ledger-v1")).sales.length === 0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("bakery-ledger-v1")));
  assert.deepEqual(saved.payments.map((entry) => entry.orderId), ["cancelled"]);
  assert.equal(saved.products.cookies.quantity, 3);
  console.log("PASS deleting a sale clears only that sale's payment and restores stock");
} finally {
  await browser?.close();
  server.kill();
}
