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
    })),
    ...items.map((item) => ({
      type: item.type === "packaging" ? "Packaging" : "Ingredient",
      label: item.name,
      detail: `${item.stock || 0} ${item.unit} on hand`,
      page: item.type === "packaging" ? "Packaging" : "Ingredients",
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
    })),
  ].map((row) => ({
    ...row,
    searchable: normalizeQuickQuery(`${row.type} ${row.label} ${row.detail}`),
  }));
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

  const results = [];
  for (const row of index) {
    if (row.searchable.includes(needle)) results.push(row);
    if (results.length >= 12) break;
  }
  return results;
}
