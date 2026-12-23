import { test } from "node:test";
import assert from "node:assert/strict";
import { convertItem, convert, lineCost } from "../src/costing.js";
import { migrateData } from "../src/analytics.js";
import {
  quoteCalculation,
  saveQuote,
  savePlan,
  previewPlan,
  completePlan,
  inventoryForecast,
} from "../src/planning.js";
const fixture = () =>
  migrateData({
    tax: 7,
    items: [
      {
        id: "milk",
        name: "Condensed milk",
        amount: 1,
        unit: "can",
        gramsPerCan: 397,
        gramsPerCup: 306,
        price: 4,
        taxIncluded: true,
        stock: 2,
      },
      {
        id: "box",
        name: "Box",
        amount: 10,
        unit: "each",
        price: 10,
        taxIncluded: true,
        stock: 15,
      },
    ],
    recipes: [
      {
        id: "dessert",
        name: "Milk desserts",
        yield: 10,
        price: 4,
        laborMinutes: 30,
        lines: [
          { itemId: "milk", amount: 198.5, unit: "g" },
          { itemId: "milk", amount: 0.5, unit: "can" },
          { itemId: "box", amount: 10, unit: "each" },
        ],
      },
    ],
    sales: [{ id: "old-sale", cost: 7, total: 12 }],
    expenses: [],
    settings: { hourlyWage: 12, electricityRate: 0 },
    extraField: "keep",
  });
test("editable can weights work both ways with fractional cans, cups, and stock units", () => {
  const milk = fixture().items[0];
  assert.equal(convertItem(2, "can", "g", milk), 794);
  assert.equal(convertItem(397, "g", "can", milk), 1);
  assert.equal(
    convertItem(1, "can", "kg", { ...milk, gramsPerCan: 354 }),
    0.354,
  );
  assert.equal(
    convertItem(2, "can", "each", { ...milk, gramsPerEach: 397 }),
    2,
  );
  assert.ok(Math.abs(convertItem(1, "cup", "can", milk) - 306 / 397) < 1e-9);
  assert.equal(
    lineCost({ itemId: "milk", amount: 0.5, unit: "can" }, [milk]).cost,
    2,
  );
  assert.throws(() => convertItem(1, "can", "g", {}), /grams per can/);
  assert.throws(() => convert(1, "can", "g", 1), /conversion/);
});
test("migration preserves legacy financial records, inventory and unknown fields without changing input", () => {
  const old = fixture();
  delete old.quotes;
  delete old.productionPlans;
  const before = structuredClone(old),
    next = migrateData(old);
  assert.deepEqual(old, before);
  assert.deepEqual(next.sales, old.sales);
  assert.deepEqual(next.items, old.items);
  assert.equal(next.extraField, "keep");
  assert.deepEqual(next.quotes, []);
  assert.deepEqual(next.productionPlans, []);
  const withPlans = {
    ...next,
    quotes: [{ id: "q" }],
    productionPlans: [{ id: "p" }],
  };
  assert.deepEqual(migrateData(withPlans), withPlans);
});
test("quotes charge whole batches and snapshot full costs, true margin and tax", () => {
  const data = fixture(),
    input = {
      recipeId: "dessert",
      portions: 11,
      margin: 20,
      extraCost: 10,
      taxRate: 5,
      date: "2026-10-27",
    };
  const q = quoteCalculation(data, input);
  assert.equal(q.batches, 2);
  assert.equal(q.producedPortions, 20);
  assert.equal(q.cost, 50);
  assert.equal(q.subtotal, 62.5);
  assert.equal(q.tax, 3.13);
  assert.equal(q.total, 65.63);
  const saved = saveQuote(data, input),
    original = structuredClone(saved.quotes[0].snapshot);
  assert.equal(saved.quotes[0].quoteNumber, "Q-2026-0001");
  saved.items[0].price = 20;
  assert.deepEqual(saved.quotes[0].snapshot, original);
  const edited = saveQuote(saved, input, saved.quotes[0].id);
  assert.equal(edited.quotes.length, 1);
  assert.equal(edited.quotes[0].quoteNumber, "Q-2026-0001");
  assert.throws(
    () => quoteCalculation(data, { ...input, margin: 100 }),
    /Margin/,
  );
  assert.throws(
    () => quoteCalculation(data, { ...input, portions: 1.5 }),
    /whole portions/,
  );
  assert.throws(
    () => saveQuote(data, { ...input, date: "2026-02-30" }),
    /date/,
  );
  assert.throws(
    () =>
      quoteCalculation(
        { ...data, items: data.items.map((i) => ({ ...i, needsPrice: true })) },
        input,
      ),
    /prices/,
  );
});
test("forecasts aggregate repeated ingredients and shared plans, including overdue work", () => {
  let data = fixture();
  data = savePlan(
    data,
    { recipeId: "dessert", batches: 1, date: "2026-10-25" },
    "first",
  );
  data = savePlan(
    data,
    { recipeId: "dessert", batches: 2, date: "2026-10-28" },
    "second",
  );
  data = savePlan(
    data,
    { recipeId: "dessert", batches: 10, date: "2026-11-01" },
    "later",
  );
  const f = inventoryForecast(data, "2026-10-28"),
    milk = f.items.find((i) => i.id === "milk"),
    box = f.items.find((i) => i.id === "box");
  assert.equal(f.plans.length, 2);
  assert.equal(milk.needed, 3);
  assert.equal(milk.shortage, 1);
  assert.equal(milk.packages, 1);
  assert.equal(box.needed, 30);
  assert.equal(box.shortage, 15);
  assert.equal(box.packages, 2);
  assert.equal(box.shortageDate, "2026-10-28");
  assert.equal(data.items[0].stock, 2);
  const bad = { ...data, recipes: [] };
  assert.equal(inventoryForecast(bad, "2026-10-28").errors.length, 0);
  assert.equal(
    inventoryForecast(bad, "2026-10-28").items.find((i) => i.id === "milk")
      .needed,
    3,
  );
});
test("completion consumes inventory once, preserves history, and excludes completed work from forecasts", () => {
  const data = savePlan(
      fixture(),
      { recipeId: "dessert", batches: 1, date: "2026-10-27" },
      "task",
    ),
    before = structuredClone(data);
  const done = completePlan(data, "task");
  assert.deepEqual(data, before);
  assert.equal(done.items[0].stock, 1);
  assert.equal(done.items[1].stock, 5);
  assert.deepEqual(done.products.dessert, { quantity: 10, value: 20 });
  assert.deepEqual(done.sales, data.sales);
  assert.equal(done.productionPlans[0].status, "completed");
  assert.equal(inventoryForecast(done, "2026-10-27").plans.length, 0);
  assert.throws(() => completePlan(done, "task"), /no longer pending/);
  assert.throws(
    () =>
      savePlan(
        done,
        { recipeId: "dessert", batches: 1, date: "2026-10-27" },
        "task",
      ),
    /cannot be edited/,
  );
  assert.throws(
    () =>
      completePlan(
        savePlan(
          fixture(),
          { recipeId: "dessert", batches: 3, date: "2026-10-27" },
          "too-many",
        ),
        "too-many",
      ),
    /Insufficient/,
  );
  assert.throws(
    () =>
      savePlan(data, { recipeId: "dessert", batches: 1.2, date: "2026-10-27" }),
    /whole batches/,
  );
});

test("planned production can move to another calendar date without duplication", () => {
  const created = savePlan(fixture(), {
    recipeId: "dessert",
    batches: 1,
    date: "2026-11-14",
    notes: "First plan",
  });
  const plan = created.productionPlans[0];
  const edited = savePlan(
    created,
    {
      recipeId: "dessert",
      batches: 3,
      date: "2026-11-16",
      notes: "Moved from calendar",
    },
    plan.id,
  );
  assert.equal(edited.productionPlans.length, 1);
  assert.equal(edited.productionPlans[0].date, "2026-11-16");
  assert.equal(edited.productionPlans[0].batches, 3);
  assert.equal(edited.productionPlans[0].notes, "Moved from calendar");
});

test("quotes use saved contingency, processing fees and whole-price rounding", () => {
  const data = fixture();
  data.settings.pricingGuide = {
    targetMargin: 20,
    wastePercent: 10,
    processorFeePercent: 2,
    processorFixedFee: 0.3,
    roundTo: 0.5,
  };
  const quote = quoteCalculation(data, {
    recipeId: "dessert",
    portions: 11,
    margin: 20,
    extraCost: 10,
    taxRate: 0,
    date: "2026-11-22",
  });
  assert.equal(quote.baseCost, 50);
  assert.equal(quote.cost, 55);
  assert.equal(quote.subtotal, 71);
  assert.equal(quote.processingFee, 1.72);
  assert.ok(quote.margin >= 20);
});

test("a quote keeps the requested pickup date separate from its issue date", () => {
  const input = {
    recipeId: "dessert",
    portions: 10,
    date: "2026-11-28",
    requestedPickupDate: "2026-12-04",
    margin: 25,
    taxRate: 0,
    extraCost: 0,
  };
  const saved = saveQuote(fixture(), input);
  assert.equal(saved.quotes[0].date, "2026-11-28");
  assert.equal(saved.quotes[0].requestedPickupDate, "2026-12-04");
  assert.throws(
    () => saveQuote(fixture(), { ...input, requestedPickupDate: "2026-11-31" }),
    /valid date/,
  );
});

test("switching a planned recipe keeps the forecast, completed lot, and stock on the new recipe", () => {
  const data = fixture();
  data.recipes.push({
    id: "mini-box",
    name: "Mini box",
    yield: 4,
    lines: [{ itemId: "box", amount: 4, unit: "each" }],
  });
  const planDate = "2026-11-28";
  const original = savePlan(
    data,
    { recipeId: "dessert", date: planDate, batches: 1 },
    "task",
  );
  const switched = savePlan(
    original,
    { recipeId: "mini-box", date: planDate, batches: 1 },
    "task",
  );
  assert.equal(
    switched.productionPlans[0].recipeSnapshot.recipe.id,
    "mini-box",
  );
  assert.equal(
    inventoryForecast(switched, planDate).items.find(
      (item) => item.id === "milk",
    ).remaining,
    2,
  );
  const done = completePlan(switched, "task");
  assert.equal(done.items.find((item) => item.id === "milk").stock, 2);
  assert.equal(done.products["mini-box"].quantity, 4);
  assert.equal(done.productLots[0].recipeId, "mini-box");
  assert.equal(done.productionBatches[0].recipeId, "mini-box");
  assert.equal(original.productionPlans[0].recipeSnapshot.recipe.id, "dessert");
});

test("legacy mismatched snapshots are repaired and order-linked plans keep the ordered recipe", () => {
  const data = fixture();
  data.recipes.push({
    id: "other",
    name: "Other dessert",
    yield: 1,
    lines: [{ itemId: "box", amount: 1, unit: "each" }],
  });
  const day = "2026-11-28";
  const original = savePlan(
    data,
    { recipeId: "dessert", date: day, batches: 1 },
    "task",
  );
  const damaged = {
    ...original,
    productionPlans: [{ ...original.productionPlans[0], recipeId: "other" }],
  };
  const repaired = completePlan(damaged, "task");
  assert.equal(repaired.productionPlans[0].recipeSnapshot.recipe.id, "other");
  assert.equal(repaired.items[0].stock, data.items[0].stock);
  assert.equal(repaired.productLots[0].recipeId, "other");

  const orderData = {
    ...original,
    orders: [{ id: "order", recipeId: "dessert", status: "open" }],
    productionPlans: [{ ...original.productionPlans[0], orderId: "order" }],
  };
  const input = { recipeId: "other", date: day, batches: 1 };
  assert.throws(
    () => savePlan(orderData, input, "task"),
    /linked order’s recipe/,
  );
  const moved = savePlan(
    orderData,
    { ...input, recipeId: "dessert", date: "2026-11-29" },
    "task",
  );
  assert.equal(
    moved.productionPlans[0].recipeSnapshot,
    original.productionPlans[0].recipeSnapshot,
  );
  assert.equal(moved.productionPlans[0].orderId, "order");
});

test("plans forecast and consume current stock units using frozen recipe measurements", () => {
  const date = "2026-10-27";
  const data = savePlan(
    fixture(),
    { recipeId: "dessert", batches: 1, date },
    "task",
  );
  const current = {
    ...data,
    items: [
      {
        ...data.items[0],
        unit: "g",
        amount: 400,
        stock: 794,
        gramsPerCan: null,
      },
      data.items[1],
    ],
    inventoryLots: [
      { id: "milk-lot", itemId: "milk", remaining: 794, unit: "g" },
    ],
  };
  const milk = inventoryForecast(current, date).items[0];
  assert.equal(milk.needed, 397);
  assert.equal(milk.remaining, 397);
  const completed = completePlan(current, "task");
  assert.equal(completed.items[0].stock, 397);
  assert.equal(completed.inventoryLots[0].remaining, 397);
  assert.equal(completed.products.dessert.value, 20);
  assert.equal(
    completed.productionPlans[0].recipeSnapshot.items[0].unit,
    "can",
  );

  const lowStock = {
    ...current,
    items: [{ ...current.items[0], stock: 300 }, current.items[1]],
  };
  assert.equal(inventoryForecast(lowStock, date).items[0].shortage, 97);
  assert.throws(() => completePlan(lowStock, "task"), /Insufficient/);
});

test("a production preview replaces an edited task and leaves saved plans alone", () => {
  const date = "2026-10-27";
  const input = { recipeId: "dessert", batches: 1, date };
  const data = savePlan(fixture(), input, "task");
  const baseline = structuredClone(data);
  const added = previewPlan(data, input);
  assert.equal(added.portions, 10);
  assert.equal(added.shortages.find((line) => line.id === "box").shortage, 5);
  const moved = previewPlan(data, { ...input, date: "2026-10-28" }, "task");
  assert.equal(moved.portions, 10);
  assert.deepEqual(moved.shortages, []);
  assert.equal(moved.incomplete, false);
  assert.deepEqual(data, baseline);
});
