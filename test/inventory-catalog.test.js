import { test } from "node:test";
import assert from "node:assert/strict";
import {
  findIngredientsByName,
  removeInventoryItem,
  saveInventoryItem,
} from "../src/inventoryCatalog.js";

const fixture = () => ({
  items: [
    { id: "used", name: "Flour", stock: 0 },
    { id: "stock", name: "Sugar", stock: 2 },
    { id: "free", name: "Sprinkles", stock: 0 },
  ],
  recipes: [{ id: "cake", name: "Cake", lines: [{ itemId: "used" }] }],
  inventoryLots: [],
  purchaseHistory: [{ itemId: "free", itemName: "Sprinkles" }],
});

test("inventory deletion protects recipe references and stock", () => {
  assert.throws(() => removeInventoryItem(fixture(), "used"), /Cake/);
  assert.throws(() => removeInventoryItem(fixture(), "stock"), /zero/);
});

test("inventory deletion removes the catalog item and retains history", () => {
  const next = removeInventoryItem(fixture(), "free");
  assert.equal(
    next.items.some((item) => item.id === "free"),
    false,
  );
  assert.equal(next.purchaseHistory[0].itemName, "Sprinkles");
});

const cookiePackageFields = {
  name: " Chocolate cookies ",
  amount: "8",
  unit: "cookie",
  price: "4",
  type: "ingredient",
  taxCategory: "food",
  taxMode: "added",
  tax: "5",
};

test("saving a new ingredient leaves existing stock and recipe records intact", () => {
  const data = fixture();
  const { item, workspace } = saveInventoryItem(
    data,
    cookiePackageFields,
    "cookies",
  );
  assert.equal(item.name, "Chocolate cookies");
  assert.equal(item.amount, 8);
  assert.equal(item.unit, "cookie");
  assert.equal(item.price, 4);
  assert.equal(item.taxMode, "added");
  assert.equal(item.tax, 5);
  assert.equal(item.stock || 0, 0);
  assert.equal(workspace.items.at(-1), item);
  assert.deepEqual(workspace.items.slice(0, -1), data.items);
  assert.equal(workspace.recipes, data.recipes);
  assert.equal(workspace.inventoryLots, data.inventoryLots);
  assert.throws(
    () => saveInventoryItem(data, { ...cookiePackageFields, name: " " }, "bad"),
    /item name/,
  );
});

test("editing a count item to cookies keeps its existing on-hand and lot counts", () => {
  const data = {
    ...fixture(),
    items: [{ id: "cookies", name: "Cookies", stock: 6, unit: "each" }],
    inventoryLots: [
      { itemId: "cookies", quantity: 8, remaining: 6, unit: "each" },
    ],
  };
  const result = saveInventoryItem(data, cookiePackageFields, "cookies");
  assert.equal(result.item.stock, 6);
  assert.deepEqual(result.workspace.inventoryLots, [
    { itemId: "cookies", quantity: 8, remaining: 6, unit: "cookie" },
  ]);
  assert.equal(data.inventoryLots[0].unit, "each");
});

test("quick add suggests existing ingredients with matching names", () => {
  const items = [
    { id: "a", name: "Chocolate cookies" },
    { id: "b", name: "chocolate  Cookies", type: "ingredient" },
    { id: "c", name: "Chocolate cookies", type: "packaging" },
    { id: "d", name: "Chocolate cookies with sprinkles" },
  ];
  assert.deepEqual(findIngredientsByName(items, " CHOCOLATE   cookies "), [
    items[0],
    items[1],
  ]);
  assert.deepEqual(findIngredientsByName(items, "  "), []);
});
