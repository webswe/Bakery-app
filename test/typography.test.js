import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { resolveAppearance } from "../src/appearanceThemes.js";

const typography = readFileSync(
  new URL("../src/TypographySystem.css", import.meta.url),
  "utf8",
);
const entry = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");

test("loads the typography system after the stability layer", () => {
  const stabilityImport = entry.indexOf('import "./StabilityPolish.css";');
  const typographyImport = entry.indexOf('import "./TypographySystem.css";');

  assert.ok(stabilityImport >= 0);
  assert.ok(typographyImport > stabilityImport);
});

test("defines readable UI, display, and numeric typography", () => {
  assert.match(typography, /--font-ui:[^;]*"Segoe UI"/s);
  assert.match(typography, /--font-display:[^;]*Georgia, serif/s);
  assert.match(typography, /body\s*{[^}]*line-height: 1\.6/s);
  assert.match(typography, /font-variant-numeric: tabular-nums lining-nums/);
});

test("keeps controls readable on desktop and mobile", () => {
  assert.match(
    typography,
    /input,[\s\S]*?select,[\s\S]*?textarea[\s\S]*?font-size: var\(--type-control\)/,
  );
  assert.match(
    typography,
    /@media \(max-width: 580px\)[\s\S]*?font-size: max\(1rem, 16px, var\(--type-control\)\)/,
  );
});

test("limits app typography overrides to screens", () => {
  assert.match(typography, /@media screen\s*{/);
  assert.doesNotMatch(typography, /@media print/);
});

test("text-size preferences support legacy settings and the larger scale", () => {
  assert.equal(resolveAppearance(null).textSize, "standard");
  assert.equal(
    resolveAppearance({ themeId: "rose", density: "compact" }).textSize,
    "standard",
  );
  const large = resolveAppearance({
    themeId: "rose",
    density: "compact",
    textSize: "large",
  });
  assert.equal(large.textSize, "large");
  assert.equal(large.density, "compact");
  assert.equal(large.theme.id, "rose");
  assert.equal(
    resolveAppearance({ textSize: "unsupported" }).textSize,
    "standard",
  );
  assert.match(
    typography,
    /\[data-text-size="large"\]\s*{[^}]*--type-scale: 1\.15/,
  );
});
