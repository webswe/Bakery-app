import { convertItem, units } from "./costing.js";
import { purchaseTax } from "./taxation.js";

const normalizeItemName = (name) =>
  String(name ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

export function findIngredientsByName(items, name) {
  const normalized = normalizeItemName(name);
  if (!normalized) return [];
  return items.filter(
    (item) =>
      item.type !== "packaging" && normalizeItemName(item.name) === normalized,
  );
}

export function saveInventoryItem(data, fields, id) {
  const previous = data.items.find((item) => item.id === id);
  const item = {
    ...previous,
    id,
    needsPrice: false,
    name: fields.name?.trim(),
    amount: Number(fields.amount),
    unit: fields.unit,
    price: Number(fields.price),
    taxMode: fields.taxMode,
    taxIncluded: fields.taxMode !== "added",
    tax: Number(fields.tax) || 0,
    taxCategory: fields.taxCategory,
    gramsPerCup: Number(fields.gramsPerCup) || null,
    gramsPerTbsp: Number(fields.gramsPerTbsp) || null,
    gramsPerTsp: Number(fields.gramsPerTsp) || null,
    gramsPerEach: Number(fields.gramsPerEach) || null,
    gramsPerCan: Number(fields.gramsPerCan) || null,
    gramsPerStick: Number(fields.gramsPerStick) || null,
    supplier: fields.supplier?.trim() || "",
    minStock: Number(fields.minStock) || 0,
    expiryDate: fields.expiryDate || "",
    density: Number(fields.density) || null,
    type: fields.type,
  };
  if (!item.name) throw Error("Enter an item name.");
  if (
    !Object.hasOwn(units, item.unit) ||
    !Number.isFinite(item.amount) ||
    item.amount <= 0 ||
    fields.price === ""
  )
    throw Error("Enter valid package quantities and prices.");
  purchaseTax(item);

  let inventoryLots = data.inventoryLots;
  if (previous && previous.unit !== item.unit) {
    const conversion = { ...previous, ...item };
    const convertQuantity = (quantity) =>
      convertItem(quantity, previous.unit, item.unit, conversion);
    if (previous.stock) item.stock = convertQuantity(previous.stock);
    inventoryLots = (inventoryLots || []).map((lot) =>
      lot.itemId === id
        ? {
            ...lot,
            unit: item.unit,
            quantity: convertQuantity(lot.quantity),
            remaining: convertQuantity(lot.remaining),
          }
        : lot,
    );
  }
  return {
    item,
    workspace: {
      ...data,
      items: [...data.items.filter((entry) => entry.id !== id), item],
      inventoryLots,
    },
  };
}

export function removeInventoryItem(data, itemId) {
  const item = data.items.find((candidate) => candidate.id === itemId);
  if (!item) throw Error("Inventory item is missing.");
  const recipes = data.recipes.filter((recipe) =>
    recipe.lines.some((line) => line.itemId === item.id),
  );
  if (recipes.length)
    throw Error(
      `Remove ${item.name} from these recipes first: ${recipes.map((recipe) => recipe.name).join(", ")}.`,
    );
  const tracked = (data.inventoryLots || [])
    .filter((lot) => lot.itemId === item.id)
    .reduce((sum, lot) => sum + (lot.remaining || 0), 0);
  if ((item.stock || 0) > 0 || tracked > 0)
    throw Error("Set this item’s on-hand quantity to zero before deleting it.");
  return {
    ...data,
    items: data.items.filter((candidate) => candidate.id !== item.id),
  };
}
