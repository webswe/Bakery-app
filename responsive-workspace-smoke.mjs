import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import { pages } from "./src/workspaceNavigation.js";

const url = "http://127.0.0.1:4173";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--strictPort"], { stdio: "inherit" });
let browser;
try {
  for (let i = 0; i < 50; i++) {
    if (await fetch(url).then(() => true, () => false)) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(5000);
  await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem("bakery-ledger-tutorial-v1", "complete");
  });
  const errors = new Map();
  let current = "";
  page.on("pageerror", (error) => errors.set(current, error.message));
  const widths = [320, 390, 900];
  const overflow = [];
  const failures = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 780 });
    for (const [name, info] of Object.entries(pages)) {
      current = name;
      const hash = "#" + new URLSearchParams({ page: name });
      await page.goto(url + "/" + hash);
      try {
        await page.waitForFunction((label) => document.querySelector("#workspace-title")?.textContent === label, info.label, { timeout: 1800 });
      } catch {
        const header = await page.locator("#workspace-title").textContent({ timeout: 200 }).catch(() => "");
        if (header !== info.label) failures.push([name, width, (await page.locator("body").innerText()).slice(0, 150)]);
      }
      await page.waitForFunction(() => !document.querySelector(".content > p.panel.empty")?.textContent.startsWith("Opening")).catch(() => {});
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const problems = await page.evaluate(() => {
        const width = document.documentElement.clientWidth;
        if (document.documentElement.scrollWidth <= width + 1) return null;
        return [...document.querySelectorAll(".content *")].map((el) => [el, el.getBoundingClientRect().right]).filter(([, right]) => right > width + 1).filter(([el]) => {
          for (let parent = el.parentElement; parent; parent = parent.parentElement) {
            if (["auto","scroll","hidden","clip"].includes(getComputedStyle(parent).overflowX) && parent.getBoundingClientRect().right <= width + 1) return false;
          }
          return true;
        }).slice(0, 10).map(([el, right]) => [typeof el.className === "string" && el.className || el.tagName, Math.round(right)]);
      });
      if (problems) overflow.push([name, width, problems]);
    }
  }
  console.log("WORKSPACE_AUDIT", JSON.stringify({ pages: Object.keys(pages).length, widths, failures, overflow, errors: [...errors] }));
} finally {
  await browser?.close();
  server.kill();
}
