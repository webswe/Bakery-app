import { directSaleTotals } from "./taxation.js";
import { consumeManyLots } from "./inventoryLots.js";
import {
  createProductLot,
  consumeProductLots,
  restoreProductLots,
} from "./productLots.js";
import { convertItem, lineCost, recipeCost, units } from "./costing.js";
import { localDay } from "./dateUtils.js";
const presets = [
  ["All-purpose flour", 120],
  ["Bread flour", 120],
  ["Cake flour", 114],
  ["Whole wheat flour", 113],
  ["Granulated sugar", 200],
  ["Brown sugar (packed)", 213],
  ["Powdered sugar", 113],
  ["Unsalted butter", 227],
  ["Salted butter", 227],
  ["Milk", 244],
  ["Heavy cream", 238],
  ["Condensed milk", 306],
  ["Evaporated milk", 252],
  ["Cocoa powder", 85],
  ["Chocolate chips", 170],
  ["Vegetable oil", 198],
  ["Honey", 340],
  ["Maple syrup", 312],
  ["Rolled oats", 89],
  ["Cornstarch", 128],
  ["Baking powder", 192],
  ["Baking soda", 230],
  ["Fine salt", 288],
  ["Vanilla extract", 208],
  ["Peanut butter", 270],
  ["Cream cheese", 227],
  ["Yogurt", 245],
  ["Almond flour", 96],
  ["Shredded coconut", 85],
  ["Eggs", null],
];
export function addPresets(data) {
  const names = new Set(data.items.map((i) => i.name.toLowerCase()));
  return {
    ...data,
    items: [
      ...data.items,
      ...presets
        .filter(([name]) => !names.has(name.toLowerCase()))
        .map(([name, gramsPerCup]) => ({
          id: crypto.randomUUID(),
          name,
          gramsPerCup,
          gramsPerCan:
            name === "Condensed milk"
              ? 397
              : name === "Evaporated milk"
                ? 354
                : null,
          unit: name === "Eggs" ? "each" : "g",
          amount: name === "Eggs" ? 12 : 1000,
          price: 0,
          needsPrice: true,
          taxMode: "added",
          taxIncluded: false,
          tax: data.taxRates?.food ?? 0,
          taxCategory: "food",
          type: "ingredient",
          stock: 0,
          gramsPerEach: name === "Eggs" ? 50 : null,
        })),
    ],
  };
}
const measurementFields = [
  "gramsPerCup",
  "gramsPerTbsp",
  "gramsPerTsp",
  "gramsPerEach",
  "gramsPerCan",
  "gramsPerStick",
  "density",
];

function measurementProfile(preferred, fallback) {
  return Object.fromEntries(
    measurementFields.map((field) => [
      field,
      preferred[field] > 0 ? preferred[field] : fallback[field],
    ]),
  );
}

function inStockUnit(quantity, recorded, current) {
  if (units[recorded.unit]?.[0] === units[current.unit]?.[0])
    return convertItem(quantity, recorded.unit, current.unit);

  // The snapshot defines the scale of archived measurements. Current
  // inventory defines the scale of any newly selected purchase unit.
  const grams = convertItem(
    quantity,
    recorded.unit,
    "g",
    measurementProfile(recorded, current),
  );
  return convertItem(
    grams,
    "g",
    current.unit,
    measurementProfile(current, recorded),
  );
}

export function requirements(recipe, items, itemSnapshots = []) {
  const currentItems = new Map(items.map((item) => [item.id, item]));
  const recordedItems = new Map(
    (itemSnapshots || []).filter(Boolean).map((item) => [item.id, item]),
  );
  const result = {};
  for (const line of recipe.lines) {
    const current = currentItems.get(line.itemId);
    if (!current) throw Error("Ingredient or packaging item is missing.");
    const recorded = recordedItems.get(line.itemId) || current;
    const { needed } = lineCost(line, [recorded]);
    let quantity = needed;
    if (recorded.unit !== current.unit) {
      try {
        quantity = inStockUnit(needed, recorded, current);
      } catch (error) {
        throw Error(`${current.name}: ${error.message}`);
      }
    }
    result[line.itemId] = (result[line.itemId] || 0) + quantity;
  }
  return result;
}
export function availability(recipe, items, itemSnapshots) {
  try {
    const needs = requirements(recipe, items, itemSnapshots);
    if (!Object.keys(needs).length) throw Error("Recipe has no items");
    const batches = Math.max(
      0,
      Math.floor(
        Math.min(
          ...Object.entries(needs).map(
            ([id, n]) => (items.find((i) => i.id === id).stock || 0) / n,
          ),
        ) + 1e-9,
      ),
    );
    return { batches, portions: batches * recipe.yield, needs };
  } catch (e) {
    return { batches: 0, portions: 0, error: e.message };
  }
}
export function fullCost(recipe, items, settings = {}) {
  return (
    recipeCost(recipe, items) +
    ((recipe.laborMinutes || 0) / 60) * (settings.hourlyWage || 0) +
    (recipe.electricityKwh || 0) * (settings.electricityRate || 0) +
    (recipe.overheadPerBatch || 0)
  );
}
export function produce(
  data,
  id,
  batches,
  recipeOverride,
  itemSnapshots,
  snapshotBatchCost,
  context = {},
) {
  if (!Number.isInteger(batches) || batches < 1)
    throw Error("Enter a whole number of batches.");
  const r = recipeOverride || data.recipes.find((x) => x.id === id);
  if (!r) throw Error("Recipe missing");
  const costingItems = itemSnapshots?.length
    ? data.items.map(
        (item) => itemSnapshots.find((snap) => snap.id === item.id) || item,
      )
    : data.items;
  const a = availability(r, data.items, itemSnapshots);
  if (a.error) throw Error(a.error);
  if (a.batches < batches)
    throw Error("Insufficient ingredients or packaging.");
  if (
    r.lines.some((l) => data.items.find((i) => i.id === l.itemId)?.needsPrice)
  )
    throw Error("Set purchase prices for all recipe items first.");
  const quantity = batches * r.yield,
    cost =
      (snapshotBatchCost ?? fullCost(r, costingItems, data.settings)) * batches,
    old = data.products[id] || { quantity: 0, value: 0 };
  const lotResult = consumeManyLots(data, a.needs, batches);
  const batchId = crypto.randomUUID();
  const producedAt = context.productionDate || localDay();
  const productLot = createProductLot(r, quantity, cost, batchId, producedAt);
  const productionBatch = {
    id: batchId,
    batchCode: `B-${producedAt.replaceAll("-", "")}-${batchId.slice(0, 6).toUpperCase()}`,
    recipeId: r.id,
    recipeName: r.name,
    producedAt,
    batches,
    quantity,
    cost,
    ingredientLotUsage: lotResult.usage,
    productLotId: productLot.id,
    productionPlanId: context.productionPlanId || "",
    orderId: context.orderId || "",
    recipeSnapshot: recipeOverride ? structuredClone(r) : null,
  };
  return {
    ...data,
    items: data.items.map((i) => ({
      ...i,
      stock: Math.max(0, (i.stock || 0) - (a.needs[i.id] || 0) * batches),
    })),
    products: {
      ...data.products,
      [id]: { quantity: old.quantity + quantity, value: old.value + cost },
    },
    inventoryLots: lotResult.lots,
    productLots: [...(data.productLots || []), productLot],
    productionBatches: [...(data.productionBatches || []), productionBatch],
    movements: [
      ...(data.movements || []),
      {
        id: crypto.randomUUID(),
        date: new Date().toISOString(),
        name: r.name,
        quantity,
        kind: "Production",
        lotUsage: lotResult.usage,
        batchId,
      },
    ],
  };
}
export function sell(data, f) {
  const r = data.recipes.find((x) => x.id === f.recipe),
    quantity = +f.quantity;
  if (
    !r ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    !Number.isFinite(+f.total) ||
    +f.total < 0
  )
    throw Error("Enter a valid sale.");
  const stock = data.products[r.id] || { quantity: 0, value: 0 };
  if (quantity > stock.quantity)
    throw Error(
      "Not enough finished product. Complete production in the production plan first.",
    );
  let breakdown;
  if (f.taxSnapshot) {
    const t = f.taxSnapshot;
    if (
      ![t.net, t.tax, t.taxRate].every(Number.isFinite) ||
      t.net < 0 ||
      t.tax < 0 ||
      t.taxRate < 0 ||
      t.taxRate > 100 ||
      Math.abs(t.net + t.tax - Number(f.total)) > 0.005
    )
      throw Error("Invalid saved order tax breakdown.");
    breakdown = { ...t, total: +f.total };
  } else if (f.taxRate !== undefined)
    breakdown = directSaleTotals(
      r.price,
      quantity,
      Number(f.discount || 0),
      f.taxRate,
    );
  const cost = (stock.value / stock.quantity) * quantity;
  const productLotResult = consumeProductLots(
    data.productLots || [],
    r.id,
    quantity,
  );
  const paymentStatus = f.paymentStatus === "unpaid" ? "unpaid" : "paid";
  return {
    ...data,
    products: {
      ...data.products,
      [r.id]: {
        quantity: stock.quantity - quantity,
        value: Math.max(0, stock.value - cost),
      },
    },
    productLots: productLotResult.lots,
    sales: [
      ...data.sales,
      {
        id: crypto.randomUUID(),
        date: f.date,
        recipeId: r.id,
        name: r.name,
        quantity,
        total: +f.total,
        ...breakdown,
        cost,
        stockTracked: true,
        customer: f.customer || "",
        customerId: f.customerId || "",
        payment: paymentStatus === "unpaid" ? "Unpaid" : f.payment || "Cash",
        paymentStatus,
        dueDate: paymentStatus === "unpaid" ? f.dueDate || "" : "",
        orderType:
          String(f.orderType || "Walk-in sale").trim() || "Walk-in sale",
        saleBatchId: f.saleBatchId || "",
        productLotUsage: productLotResult.usage,
      },
    ],
  };
}

export function sellMany(data, input) {
  if (!Array.isArray(input.lines) || !input.lines.length)
    throw Error("Add at least one dessert to the sale.");
  const saleBatchId = crypto.randomUUID();
  return input.lines.reduce((next, line) => {
    const recipe = next.recipes.find((entry) => entry.id === line.recipeId);
    if (!recipe) throw Error("A selected dessert is missing.");
    const quantity = Number(line.quantity);
    const discount = Number(line.discount || 0);
    const totals = directSaleTotals(
      recipe.price,
      quantity,
      discount,
      Number(input.taxRate || 0),
    );
    return sell(next, {
      ...input,
      recipe: recipe.id,
      quantity,
      discount,
      total: totals.total,
      saleBatchId,
    });
  }, data);
}

export function removeDirectSale(data, id) {
  const sale = data.sales.find((entry) => entry.id === id);
  if (!sale) throw Error("Sale record is missing.");
  if (sale.orderId || sale.wasteId)
    throw Error(
      "Linked order and waste sales are retained for stock consistency.",
    );

  const next = {
    ...data,
    sales: data.sales.filter((entry) => entry.id !== id),
    payments: (data.payments || []).filter((entry) => entry.saleId !== id),
  };
  if (!sale.stockTracked) return next;

  const quantity = Number(sale.quantity);
  const cost = Number(sale.cost);
  if (
    !sale.recipeId ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    !Number.isFinite(cost) ||
    cost < 0
  )
    throw Error(
      "This sale’s original stock quantities or costs are incomplete.",
    );
  const stock = data.products?.[sale.recipeId];
  return {
    ...next,
    products: {
      ...data.products,
      [sale.recipeId]: {
        quantity: (Number(stock?.quantity) || 0) + quantity,
        value: (Number(stock?.value) || 0) + cost,
      },
    },
    productLots: restoreProductLots(
      data.productLots || [],
      sale.productLotUsage,
    ),
  };
}
