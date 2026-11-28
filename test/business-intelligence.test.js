import assert from "node:assert/strict";
import test from "node:test";
import {
  applyScheduleSuggestions,
  financialCenter,
  productionPerformance,
  scheduleSuggestions,
  supplierInsights,
  wasteCoaching,
} from "../src/businessIntelligence.js";

const base = () => ({
  items: [
    {
      id: "flour",
      name: "Flour",
      amount: 1000,
      unit: "g",
      price: 4,
      stock: 500,
      minStock: 600,
      tax: 0,
    },
  ],
  recipes: [
    {
      id: "cake",
      name: "Cake",
      yield: 8,
      lines: [{ itemId: "flour", amount: 200, unit: "g" }],
      prepMinutes: 30,
      bakeMinutes: 40,
      coolMinutes: 60,
      decorateMinutes: 45,
    },
  ],
  settings: {
    ownerGoals: {
      monthlyRevenue: 1000,
      monthlyProfit: 400,
      targetMargin: 40,
      maxWastePercent: 2,
    },
  },
  orders: [],
  productionPlans: [],
  productionBatches: [],
  sales: [],
  expenses: [],
  payments: [],
  waste: [],
  purchaseHistory: [],
});

test("financial center keeps tax outside revenue and reports goal progress", () => {
  const data = base();
  data.sales.push({
    id: "sale",
    date: "2026-11-01",
    net: 500,
    total: 535,
    tax: 35,
    cost: 200,
    quantity: 10,
  });
  data.expenses.push({ date: "2026-11-02", amount: 50, category: "Fuel" });
  data.waste.push({ date: "2026-11-03", cost: 12, name: "Cake" });
  const report = financialCenter(data, "2026-11");
  assert.equal(report.revenue, 500);
  assert.equal(report.collectedTax, 35);
  assert.equal(report.profit, 250);
  assert.equal(report.progress.revenue, 50);
  assert.equal(report.wastePercent, 2.4);
});

test("financial center includes earlier deposits when calculating order balances", () => {
  const data = base();
  data.orders.push({
    id: "order",
    pickupDate: "2026-11-20",
    status: "open",
    total: 300,
  });
  data.payments.push({
    id: "deposit",
    orderId: "order",
    date: "2026-10-20",
    kind: "payment",
    amount: 100,
  });
  assert.equal(financialCenter(data, "2026-11").outstanding, 200);
});

test("unpaid direct sales are due but do not count as cash received", () => {
  const data = base();
  data.sales.push(
    {
      id: "paid",
      date: "2026-11-01",
      total: 20,
      net: 20,
      cost: 8,
      quantity: 2,
    },
    {
      id: "due",
      date: "2026-11-02",
      total: 30,
      net: 30,
      cost: 12,
      quantity: 3,
      paymentStatus: "unpaid",
    },
  );
  const report = financialCenter(data, "2026-11");
  assert.equal(report.cashIn, 20);
  assert.equal(report.outstanding, 30);
});

test("partial direct-sale payments become cash and reduce the amount due", () => {
  const data = base();
  data.sales.push({
    id: "due",
    date: "2026-11-02",
    total: 30,
    net: 30,
    cost: 12,
    quantity: 3,
    paymentStatus: "partial",
  });
  data.payments.push({
    id: "part",
    saleId: "due",
    date: "2026-11-03",
    kind: "payment",
    amount: 10,
  });
  const report = financialCenter(data, "2026-11");
  assert.equal(report.cashIn, 10);
  assert.equal(report.outstanding, 20);
});

test("direct-sale refunds restore the amount due and reduce cash", () => {
  const data = base();
  data.sales.push({
    id: "due",
    date: "2026-11-02",
    total: 30,
    net: 30,
    cost: 12,
    quantity: 3,
    paymentStatus: "partial",
  });
  data.payments.push(
    {
      id: "part",
      saleId: "due",
      date: "2026-11-03",
      kind: "payment",
      amount: 20,
    },
    {
      id: "refund",
      saleId: "due",
      date: "2026-11-04",
      kind: "refund",
      amount: 5,
    },
  );
  const report = financialCenter(data, "2026-11");
  assert.equal(report.cashIn, 15);
  assert.equal(report.outstanding, 15);
  assert.equal(report.upcomingCollections[0].amount, 15);
});

test("financial center combines purchases, expenses, cash planning and collections", () => {
  const data = base();
  data.settings.finance = { openingCash: 100, monthlyExpenseBudget: 40 };
  data.sales.push({
    id: "sale",
    date: "2026-11-02",
    total: 60,
    net: 60,
    cost: 20,
    quantity: 3,
  });
  data.expenses.push({ date: "2026-11-03", amount: 25, category: "Fuel" });
  data.purchaseHistory.push({
    date: "2026-11-04",
    finalPackageCost: 12,
    packages: 2,
  });
  data.orders.push({
    id: "order",
    customer: "Ari",
    pickupDate: "2026-11-12",
    status: "open",
    total: 80,
  });
  const report = financialCenter(data, "2026-11");
  assert.equal(report.purchaseCash, 24);
  assert.equal(report.cashOut, 49);
  assert.equal(report.netCashFlow, 11);
  assert.equal(report.cashPosition, 111);
  assert.equal(report.expenseBudgetProgress, 62.5);
  assert.equal(report.dailyCashFlow.length, 3);
  assert.deepEqual(report.upcomingCollections[0], {
    date: "2026-11-12",
    name: "Ari",
    amount: 80,
  });
});

test("scheduler creates one linked plan for an unplanned accepted order", () => {
  const data = base();
  data.orders.push({
    id: "order-1",
    customer: "Ari",
    recipeId: "cake",
    recipeName: "Cake",
    portions: 16,
    pickupDate: "2026-11-10",
    status: "open",
  });
  const suggestions = scheduleSuggestions(data, "2026-11-01");
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].batches, 2);
  const next = applyScheduleSuggestions(data, suggestions);
  assert.equal(next.productionPlans.length, 1);
  assert.equal(next.productionPlans[0].orderId, "order-1");
  assert.equal(next.productionPlans[0].date, "2026-11-09");
});

test("production performance compares recorded yield with the plan", () => {
  const data = base();
  data.productionPlans.push({
    id: "plan",
    recipeId: "cake",
    batches: 2,
    date: "2026-11-03",
    status: "completed",
    completedAt: "2026-11-03T15:00:00.000Z",
  });
  data.productionBatches.push({
    id: "batch",
    productionPlanId: "plan",
    actualYield: 15,
  });
  const report = productionPerformance(data);
  assert.equal(report.measured, 1);
  assert.equal(report.rows[0].plannedYield, 16);
  assert.equal(report.rows[0].yieldVariance, -6.25);
});

test("supplier and waste insights choose actionable comparisons", () => {
  const data = base();
  data.purchaseHistory.push(
    {
      itemId: "flour",
      itemName: "Flour",
      supplier: "Market A",
      amount: 1000,
      finalPackageCost: 5,
      date: "2026-11-01",
    },
    {
      itemId: "flour",
      itemName: "Flour",
      supplier: "Market B",
      amount: 2000,
      finalPackageCost: 8,
      date: "2026-11-02",
    },
  );
  data.waste.push({
    date: "2026-11-02",
    itemId: "flour",
    reason: "Expired",
    cost: 3,
  });
  const suppliers = supplierInsights(data);
  assert.equal(suppliers[0].best.supplier, "Market B");
  assert.equal(suppliers[0].reorder, true);
  assert.match(wasteCoaching(data, "2026-11")[0].action, /smaller packages/i);
});

test("cash reserve progress uses the month-specific closing position", () => {
  const data = base();
  data.settings.ownerGoals.cashReserve = 100;
  data.settings.finance = {
    openingCash: 100,
    openingCashByMonth: { "2026-11": 50 },
  };
  data.expenses.push({
    id: "rent",
    date: "2026-11-02",
    amount: 80,
    category: "Rent",
  });
  const november = financialCenter(data, "2026-11");
  assert.equal(november.finance.openingCash, 50);
  assert.equal(november.cashPosition, -30);
  assert.equal(november.progress.reserve, 0);

  const october = financialCenter(data, "2026-10");
  assert.equal(october.finance.openingCash, 100);
  assert.equal(october.cashPosition, 100);
  assert.equal(october.progress.reserve, 100);
});

test("collections respect older deposits and exclude closed orders", () => {
  const data = base();
  data.orders.push(
    {
      id: "legacy",
      status: "open",
      customer: "Ana",
      total: 60,
      paid: 15,
      pickupDate: "2026-11-30",
    },
    {
      id: "closed",
      status: "fulfilled",
      customer: "Ben",
      total: 40,
      paid: 30,
      pickupDate: "2026-11-28",
    },
    {
      id: "cancelled",
      status: "cancelled",
      customer: "Cleo",
      total: 30,
      paid: 10,
      pickupDate: "2026-11-29",
    },
  );
  const summary = financialCenter(data, "2026-11");
  assert.equal(summary.outstanding, 45);
  assert.equal(summary.cashIn, 0);
  assert.deepEqual(
    summary.upcomingCollections.map((entry) => entry.name),
    ["Ana"],
  );
});
