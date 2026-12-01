import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canMeasureItemIn,
  convert,
  convertItem,
  lineCost,
  recipeCost,
} from "../src/costing.js";
test("two US cups calculate package count with density and tax", () => {
  const r = lineCost({ itemId: "milk", amount: 2, unit: "cup" }, [
    {
      id: "milk",
      amount: 397,
      unit: "g",
      price: 1.79,
      taxIncluded: false,
      tax: 7,
      density: 1.3,
    },
  ]);
  assert.equal(r.packs, 2);
  assert.ok(
    Math.abs(r.cost - ((2 * 236.5882365 * 1.3) / 397) * 1.79 * 1.07) < 1e-9,
  );
  assert.equal(r.purchase, 2 * 1.79 * 1.07);
});
test("weight-volume conversion requires density", () => {
  assert.throws(() => convert(2, "cup", "g"), /density/);
  assert.throws(() => convert(2, "each", "g", 1), /density/);
});
test("same dimension conversions and packaging batch total", () => {
  assert.equal(convert(2, "kg", "g"), 2000);
  assert.equal(convert(2, "cup", "ml"), 473.176473);
  const items = [
    { id: "box", amount: 25, unit: "each", price: 12, taxIncluded: true },
  ];
  assert.equal(
    recipeCost({ lines: [{ itemId: "box", amount: 6, unit: "each" }] }, items),
    2.88,
  );
});
test("two cups of flour are costed from a 2kg bag using grams per cup", () => {
  const item = {
    id: "flour",
    amount: 2,
    unit: "kg",
    price: 5,
    taxIncluded: true,
    gramsPerCup: 120,
  };
  const r = lineCost({ itemId: "flour", amount: 2, unit: "cup" }, [item]);
  assert.ok(Math.abs(r.needed - 0.24) < 1e-12);
  assert.ok(Math.abs(r.cost - 0.6) < 1e-12);
  assert.equal(r.packs, 1);
  assert.equal(r.purchase, 5);
});
test("direct spoon and stick weights cost butter without requiring density", () => {
  const butter = {
    id: "butter",
    amount: 454,
    unit: "g",
    price: 5,
    gramsPerTbsp: 14.2,
    gramsPerTsp: 4.7,
    gramsPerStick: 113.4,
    taxIncluded: true,
  };
  assert.equal(convertItem(2, "tbsp", "g", butter), 28.4);
  assert.equal(convertItem(28.4, "g", "tbsp", butter), 2);
  assert.equal(convertItem(1, "stick", "g", butter), 113.4);
  assert.ok(
    Math.abs(convertItem(8, "tbsp", "stick", butter) - 113.6 / 113.4) < 1e-12,
  );
  assert.equal(convertItem(16, "floz", "cup", butter), 2);
  assert.ok(
    Math.abs(
      lineCost({ itemId: "butter", amount: 2, unit: "tbsp" }, [butter]).cost -
        (28.4 / 454) * 5,
    ) < 1e-12,
  );
});
test("food and other purchase rates apply independently", () => {
  const items = [
    {
      id: "food",
      amount: 100,
      unit: "g",
      price: 10,
      taxIncluded: false,
      tax: 2,
    },
    {
      id: "box",
      amount: 10,
      unit: "each",
      price: 10,
      taxIncluded: false,
      tax: 8,
    },
  ];
  assert.equal(
    lineCost({ itemId: "food", amount: 100, unit: "g" }, items).cost,
    10.2,
  );
  assert.equal(
    lineCost({ itemId: "box", amount: 10, unit: "each" }, items).cost,
    10.8,
  );
});

test("cookies cost by count and convert to each without a piece weight", () => {
  const cookies = { id: "cookies", amount: 8, unit: "cookie", price: 4 };
  assert.equal(convert(3, "cookie", "each"), 3);
  assert.equal(convertItem(3, "each", "cookie"), 3);
  assert.equal(
    lineCost({ itemId: "cookies", amount: 3, unit: "cookie" }, [cookies]).cost,
    1.5,
  );
  assert.equal(
    lineCost({ itemId: "cookies", amount: 3, unit: "each" }, [cookies]).cost,
    1.5,
  );
});

test("cookie-to-weight conversions use the ingredient's weight per piece", () => {
  assert.throws(() => convertItem(3, "cookie", "g"), /grams per piece/);
  assert.equal(convertItem(3, "cookie", "g", { gramsPerEach: 18 }), 54);
  assert.equal(convertItem(54, "g", "cookie", { gramsPerEach: 18 }), 3);
});

test("recipe unit choices require the item's saved conversion data", () => {
  const cookies = { unit: "cookie" };
  assert.equal(canMeasureItemIn(cookies, "each"), true);
  assert.equal(canMeasureItemIn(cookies, "cookie"), true);
  assert.equal(canMeasureItemIn(cookies, "g"), false);
  assert.equal(canMeasureItemIn(cookies, "cup"), false);
  assert.equal(canMeasureItemIn({ ...cookies, gramsPerEach: 18 }, "g"), true);
  assert.equal(canMeasureItemIn({ unit: "g", gramsPerCup: 120 }, "cup"), true);
  assert.equal(canMeasureItemIn({ unit: "can", gramsPerCan: 397 }, "g"), true);
  assert.equal(canMeasureItemIn(cookies, ""), false);
});
