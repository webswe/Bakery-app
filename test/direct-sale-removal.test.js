import assert from "node:assert/strict";
import test from "node:test";
import { removeDirectSale } from "../src/operations.js";

test("deleting a recorded direct sale reverses its stock and clears its payment entries only", () => {
  const data = {
    sales: [
      {
        id: "sale",
        recipeId: "dessert",
        stockTracked: true,
        quantity: 2,
        cost: 6,
        productLotUsage: [{ productLotId: "lot", amount: 2 }],
      },
    ],
    expenses: [{ id: "sale", amount: 9 }],
    payments: [
      { id: "sale-payment", saleId: "sale", amount: 20 },
      { id: "sale-refund", saleId: "sale", amount: 3, kind: "refund" },
      { id: "other-payment", orderId: "order", amount: 5 },
    ],
    products: { dessert: { quantity: 1, value: 3 } },
    productLots: [
      { id: "lot", recipeId: "dessert", quantity: 3, remaining: 1 },
    ],
  };
  const next = removeDirectSale(data, "sale");
  assert.deepEqual(next.sales, []);
  assert.deepEqual(next.expenses, data.expenses);
  assert.deepEqual(next.payments, [data.payments[2]]);
  assert.deepEqual(next.products.dessert, { quantity: 3, value: 9 });
  assert.equal(next.productLots[0].remaining, 3);
  assert.equal(data.productLots[0].remaining, 1);
});

test("order and waste sales stay protected", () => {
  for (const link of ["orderId", "wasteId"]) {
    const data = { sales: [{ id: "sale", [link]: "linked" }] };
    assert.throws(
      () => removeDirectSale(data, "sale"),
      /retained for stock consistency/,
    );
  }
});
