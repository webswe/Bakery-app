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
  await page.addInitScript(() => localStorage.setItem("bakery-ledger-tutorial-v1", "complete"));
  const size = (locator) =>
    locator.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));

  await page.goto(origin + "#page=App+customization", { waitUntil: "domcontentloaded" });
  const previewHeading = page.locator(".customization-preview h2");
  const standard = await size(previewHeading);
  await page.emulateMedia({ media: "print" });
  const printStandard = await size(page.locator("html"));
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("button", { name: /^Larger/ }).click();
  assert.ok(await size(previewHeading) > standard);
  assert.equal(await page.locator("html").getAttribute("data-text-size"), "standard");
  await page.getByRole("button", { name: "Save customization" }).click();
  await page.locator('html[data-text-size="large"]').waitFor({ state: "attached" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('html[data-text-size="large"]').waitFor({ state: "attached" });
  await page.emulateMedia({ media: "print" });
  assert.equal(await size(page.locator("html")), printStandard);
  await page.emulateMedia({ media: "screen" });
  console.log("PASS larger preview, saved settings, and print size");

  await page.goto(origin + "#page=Ingredients");
  const stockMenu = page.getByRole("combobox", { name: "More stock pages" });
  await page.getByRole("textbox", { name: "Search Ingredients" }).fill("flour");
  await page.getByRole("combobox", { name: "Sort Ingredients" }).selectOption("price");
  await stockMenu.selectOption("Packaging");
  assert.equal(await page.getByRole("textbox", { name: "Search Packaging" }).inputValue(), "");
  assert.equal(await page.getByRole("combobox", { name: "Sort Packaging" }).inputValue(), "name");
  await stockMenu.selectOption("Ingredients");
  assert.equal(await page.getByRole("textbox", { name: "Search Ingredients" }).inputValue(), "flour");
  assert.equal(await page.getByRole("combobox", { name: "Sort Ingredients" }).inputValue(), "price");
  console.log("PASS ingredient and packaging preferences stay separate");

  const search = page.getByRole("combobox", { name: "Search pages and records or run an action" });
  await page.keyboard.press("Control+k");
  assert.ok(await search.evaluate((element) => element === document.activeElement));
  await search.fill("some impossible search zzzz");
  await page.getByText("No matching pages or records.").waitFor();
  await search.press("ArrowDown");
  assert.equal(await search.getAttribute("aria-activedescendant"), null);
  await search.press("Escape");
  assert.ok(await search.evaluate((element) => element === document.activeElement));
  assert.equal(await search.getAttribute("aria-expanded"), "false");
  await search.fill("Recipes");
  await page.getByRole("option").first().waitFor();
  await search.fill("Receivables");
  await search.press("Enter");
  await page.waitForURL("**/#page=Receivables");
  console.log("PASS search keyboard focus, no results, and Enter after changing query");

  await page.setViewportSize({ width: 420, height: 900 });
  await page.goto(origin + "#page=Quotes");
  const quantity = page.locator('.planning-form input[type="number"]').first();
  assert.ok(await size(quantity) >= 16);
  console.log("PASS mobile editing text is at least 16 pixels");
} finally {
  await browser?.close();
  server.kill();
}
