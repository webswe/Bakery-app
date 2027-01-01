import { pages } from "./workspaceNavigation.js";

const actions = [
  {
    type: "Action",
    label: "Record a sale",
    detail: "Quick add",
    action: "sale",
  },
  {
    type: "Action",
    label: "Add an expense",
    detail: "Quick add",
    action: "expense",
  },
  {
    type: "Action",
    label: "Add inventory item",
    detail: "Quick add",
    action: "item",
  },
  {
    type: "Action",
    label: "Create a recipe",
    detail: "Quick add",
    action: "recipe",
  },
];

const workspacePages = Object.entries(pages).map(([page, info]) => ({
  type: "Page",
  label: info.label,
  detail: info.description,
  page,
}));
const pageIndex = new Map(workspacePages.map((row) => [row.page, row]));

export function normalizeQuickQuery(value) {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .toLocaleLowerCase();
}

export function buildQuickSearchIndex({
  recipes = [],
  items = [],
  customers = [],
  orders = [],
}) {
  return [
    ...actions,
    ...workspacePages,
    ...recipes.map((recipe) => ({
      type: "Recipe",
      label: recipe.name,
      detail: `${recipe.category || "Recipe"} · ${recipe.yield} portions`,
      page: "Recipes",
      action: "recipe",
      recordId: recipe.id,
    })),
    ...items.map((item) => ({
      type: item.type === "packaging" ? "Packaging" : "Ingredient",
      label: item.name,
      detail: `${item.stock || 0} ${item.unit} on hand`,
      page: item.type === "packaging" ? "Packaging" : "Ingredients",
      action: "item",
      recordId: item.id,
    })),
    ...customers.map((customer) => ({
      type: "Customer",
      label: customer.name,
      detail: [customer.phone, customer.email].filter(Boolean).join(" · "),
      page: "Customers",
      context: { customerId: customer.id },
    })),
    ...orders.map((order) => ({
      type: "Order",
      label: order.customer || order.recipeName,
      detail: [
        order.orderNumber,
        order.recipeName,
        order.pickupDate && `pickup ${order.pickupDate}`,
      ]
        .filter(Boolean)
        .join(" · "),
      page: "Orders",
      context: { orderId: order.id },
      reference: order.orderNumber,
    })),
  ].map((row) => ({
    ...row,
    searchLabel: normalizeQuickQuery(row.label || ""),
    searchReference: normalizeQuickQuery(row.reference || ""),
    searchable: normalizeQuickQuery(`${row.type} ${row.label} ${row.detail}`),
  }));
}

function matchRank(row, needle, words) {
  if (row.searchLabel === needle || row.searchReference === needle) return 0;
  if (row.searchLabel.startsWith(needle)) return 1;
  if (row.searchLabel.includes(needle)) return 2;
  if (words.every((word) => row.searchLabel.includes(word))) return 3;
  if (words.every((word) => row.searchable.includes(word))) return 4;
  return -1;
}

export function quickSearchResults(index, needle, recentPages = []) {
  if (!needle) {
    const recent = [...new Set(recentPages)]
      .map((page) => pageIndex.get(page))
      .filter(Boolean);
    return [
      ...actions,
      ...recent,
      ...workspacePages.filter((row) => !recent.includes(row)),
    ].slice(0, 10);
  }

  const words = needle.split(" ");
  const limit = 12;
  const ranked = [[], [], [], [], []];
  for (const row of index) {
    const rank = matchRank(row, needle, words);
    if (rank >= 0 && ranked[rank].length < limit) ranked[rank].push(row);
  }
  return ranked.flat().slice(0, limit);
}
