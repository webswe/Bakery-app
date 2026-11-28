import { localDay } from "./dateUtils.js";
import { completedPackingSteps, packingSteps } from "./ownerFeatures.js";
import { orderPaid } from "./paymentLedger.js";

const quantity = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
};

export function pickupIsDue(order, through) {
  return (
    order.status === "open" &&
    Boolean(order.pickupDate) &&
    order.pickupDate <= through
  );
}

function stockPools(data, recipeIds, today) {
  const pools = new Map();
  for (const id of recipeIds) {
    const stock = quantity(data.products?.[id]?.quantity);
    pools.set(id, { stock, untracked: stock, lots: [] });
  }
  for (const lot of data.productLots || []) {
    const pool = pools.get(lot.recipeId);
    const portions = quantity(lot.remaining);
    if (!pool || !portions) continue;
    pool.untracked -= portions;
    if (!lot.producedAt || lot.producedAt <= today)
      pool.lots.push({ portions, expires: lot.bestBefore || "9999-12-31" });
  }
  for (const pool of pools.values()) {
    pool.untracked = Math.max(0, pool.untracked);
    pool.lots.sort((a, b) => a.expires.localeCompare(b.expires));
  }
  return pools;
}

function allocatePortions(pool, wanted, pickupDay) {
  let left = Math.min(pool.stock, wanted);
  const total = left;
  for (const lot of pool.lots) {
    if (lot.expires < pickupDay || !lot.portions) continue;
    const used = Math.min(left, lot.portions);
    lot.portions -= used;
    left -= used;
    if (left <= 1e-9) break;
  }
  const untracked = Math.min(pool.untracked, left);
  pool.untracked -= untracked;
  left -= untracked;
  const assigned = total - left;
  pool.stock -= assigned;
  return assigned;
}

export function buildPickupQueue(data, today = localDay()) {
  const slots = new Map(
    (data.pickupSlots || []).map((slot) => [slot.id, slot]),
  );
  const timeOf = (order) => {
    const slot = slots.get(order.pickupSlotId);
    return slot && slot.date === order.pickupDate
      ? slot.start || "24:00"
      : "24:00";
  };
  const orders = (data.orders || [])
    .filter((order) => order.status === "open")
    .sort(
      (a, b) =>
        String(a.pickupDate || "9999-12-31").localeCompare(
          String(b.pickupDate || "9999-12-31"),
        ) ||
        timeOf(a).localeCompare(timeOf(b)) ||
        String(a.createdAt || "").localeCompare(String(b.createdAt || "")),
    );
  const pools = stockPools(
    data,
    new Set(orders.map((order) => order.recipeId)),
    today,
  );
  const payments = new Map(orders.map((order) => [order.id, []]));
  for (const entry of data.payments || [])
    payments.get(entry.orderId)?.push(entry);

  return orders.map((order) => {
    const required = quantity(order.portions ?? order.quantity);
    const pickupDay = order.pickupDate > today ? order.pickupDate : today;
    const assigned = allocatePortions(
      pools.get(order.recipeId),
      required,
      pickupDay,
    );
    const stockShort = Math.max(0, required - assigned);
    const stockReady = required > 0 && stockShort <= 1e-9;
    const paid = orderPaid({ payments: payments.get(order.id) }, order);
    const total = Number(order.total);
    const balanceDue = Math.max(0, quantity(total) - paid);
    const paymentReady =
      Number.isFinite(total) && total >= 0 && balanceDue < 0.005;
    const packingDone = completedPackingSteps(order).length;
    const packingReady = packingDone === packingSteps.length;
    return {
      order,
      assigned,
      stockShort,
      stockReady,
      paid,
      balanceDue,
      paymentReady,
      packingDone,
      packingTotal: packingSteps.length,
      packingReady,
      ready: stockReady && paymentReady && packingReady,
    };
  });
}
