import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewSaleCart, saleOptions } from "../src/saleCart.js";

const recipes = [
  { id: "cake", name: "Cake", price: 4 },
  {
    id: "cookies",
    name: "Cookies",
    price: 2,
    saleFormat: "box",
    saleQuantity: 6,
    salePrice: 12,
  },
];
const choices = saleOptions(recipes, {
  cake: { quantity: 0 },
  cookies: { quantity: 13 },
});

test("sale options only count complete selling units", () => {
  assert.deepEqual(
    choices.map((option) => option.available),
    [0, 2],
  );
});

test("cart checks combined quantities and only totals valid lines", () => {
  const box = { recipeId: "cookies", units: "1", discount: "" };
  const valid = reviewSaleCart(choices, [box, { ...box, discount: "2" }], 5);
  assert.equal(valid.rows[0].quantity, 6);
  assert.equal(valid.rows[0].available, 1);
  assert.deepEqual(valid.totals, {
    subtotal: 24,
    discount: 2,
    tax: 1.1,
    total: 23.1,
  });
  const over = reviewSaleCart(choices, [box, { ...box, units: "2" }], 5);
  assert.match(over.rows[1].error, /Only 1 available/);
  assert.equal(over.totals, null);
  assert.equal(
    reviewSaleCart(choices, [{ ...box, units: "" }], 5).totals,
    null,
  );
  assert.equal(reviewSaleCart(choices, [box], "").totals, null);
  assert.equal(
    reviewSaleCart(choices, [{ ...box, discount: "50" }], 5).totals,
    null,
  );
});
