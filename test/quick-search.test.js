import assert from "node:assert/strict";
import test from "node:test";
import {
  buildQuickSearchIndex,
  normalizeQuickQuery,
  quickSearchResults,
} from "../src/quickSearchIndex.js";

test("Quick Search matches names without accents and finds the exact order number", () => {
  const index = buildQuickSearchIndex({
    recipes: [{ id: "recipe", name: "Bizcocho de limón", yield: 6 }],
    orders: [
      {
        id: "order",
        orderNumber: "ORD-2026-013",
        customer: "Ana",
        recipeName: "Bizcocho de limón",
        pickupDate: "2026-12-04",
      },
    ],
  });
  const recipeResults = quickSearchResults(index, normalizeQuickQuery("LIMON"));
  assert.ok(recipeResults.some((result) => result.type === "Recipe"));
  const orderResults = quickSearchResults(
    index,
    normalizeQuickQuery("ord-2026-013"),
  );
  assert.deepEqual(
    orderResults.map((result) => result.context),
    [{ orderId: "order" }],
  );
});

test("Quick Search keeps valid unique recent pages and caps matching results", () => {
  const index = buildQuickSearchIndex({
    items: Array.from({ length: 20 }, (_, n) => ({
      id: String(n),
      name: `Marzipan ${n}`,
      type: "ingredient",
    })),
  });
  const shortcuts = quickSearchResults(index, "", [
    "Quotes",
    "missing",
    "Quotes",
  ]);
  assert.equal(shortcuts[0].action, "sale");
  assert.equal(shortcuts[4].page, "Quotes");
  assert.equal(
    shortcuts.filter((result) => result.page === "Quotes").length,
    1,
  );
  assert.equal(quickSearchResults(index, "marzipan").length, 12);
});

test("Quick Search ranks a named record ahead of partial matches and preserves its ID", () => {
  const index = buildQuickSearchIndex({
    recipes: [
      ...Array.from({ length: 20 }, (_, i) => ({
        id: `recipe-${i}`,
        name: `Vanilla icing batch ${i}`,
      })),
      { id: "exact", name: "Vanilla icing", yield: 12 },
    ],
    items: [{ id: "pink", type: "packaging", name: "Pink dessert box" }],
  });
  const first = quickSearchResults(index, "vanilla icing")[0];
  assert.equal(first.action, "recipe");
  assert.equal(first.recordId, "exact");
  const packaging = quickSearchResults(
    index,
    normalizeQuickQuery("bOx   piNk"),
  )[0];
  assert.equal(packaging.action, "item");
  assert.equal(packaging.recordId, "pink");
});
