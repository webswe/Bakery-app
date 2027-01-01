import { recipeSaleDetails } from "./recipePricing.js";
import { directSaleTotals, taxRate } from "./taxation.js";

export function saleOptions(recipes, products = {}) {
  return recipes.map((recipe) => {
    const sale = recipeSaleDetails(recipe);
    const portions = Math.max(0, Number(products[recipe.id]?.quantity) || 0);
    return {
      recipe,
      sale,
      available: Math.floor(portions / sale.quantity + 1e-9),
    };
  });
}

const wholeUnits = (value) => {
  const units = Number(value);
  return Number.isSafeInteger(units) && units > 0 ? units : 0;
};

export function reviewSaleCart(options, lines, rate) {
  const reserved = new Map();
  for (const { recipeId, units } of lines) {
    if (recipeId)
      reserved.set(recipeId, (reserved.get(recipeId) || 0) + wholeUnits(units));
  }

  let rateError = "";
  try {
    taxRate(rate);
  } catch (error) {
    rateError = error.message;
  }

  const rows = lines.map((line) => {
    const choice = options.find(({ recipe }) => recipe.id === line.recipeId);
    if (!choice) return { ...line, error: "Choose a dessert." };
    const units = wholeUnits(line.units);
    const available = Math.max(
      0,
      choice.available - (reserved.get(line.recipeId) || 0) + units,
    );
    const quantity = units * choice.sale.quantity;
    const row = { ...line, ...choice, available, quantity };
    if (!units)
      return { ...row, error: "Enter a whole quantity of 1 or more." };
    if (units > available)
      return {
        ...row,
        error: available
          ? `Only ${available} available for this line.`
          : "No stock available for this line.",
      };
    if (rateError) return row;
    try {
      return {
        ...row,
        totals: directSaleTotals(
          choice.recipe.price,
          quantity,
          Number(line.discount || 0),
          rate,
        ),
      };
    } catch (error) {
      return { ...row, error: error.message };
    }
  });

  const totals =
    rows.length && rows.every((row) => row.totals)
      ? rows.reduce(
          (sum, { totals }) => ({
            subtotal: sum.subtotal + totals.subtotal,
            discount: sum.discount + totals.discount,
            tax: sum.tax + totals.tax,
            total: sum.total + totals.total,
          }),
          { subtotal: 0, discount: 0, tax: 0, total: 0 },
        )
      : null;
  return { reserved, rows, totals, rateError };
}
