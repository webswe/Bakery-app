import assert from "node:assert/strict";
import test from "node:test";
import { updateOrder } from "../src/business.js";
import { packingSteps } from "../src/ownerFeatures.js";
import { buildPickupQueue, pickupIsDue } from "../src/pickupQueue.js";

const today = "2026-11-28";
const makeOrder = (id, changes = {}) => ({
  id,
  recipeId: "cookies",
  status: "open",
  pickupDate: today,
  portions: 6,
  total: 30,
  ...changes,
});

test("pickup coverage is shared in date and slot order", () => {
  const earlier = makeOrder("earlier", {
    paid: 30,
    pickupSlotId: "morning",
    packingChecklist: packingSteps,
  });
  const later = makeOrder("later", { paid: 30, pickupSlotId: "afternoon" });
  const closed = makeOrder("closed", { status: "fulfilled" });
  const data = {
    orders: [later, earlier, closed],
    pickupSlots: [
      { id: "morning", date: today, start: "09:00" },
      { id: "afternoon", date: today, start: "15:00" },
    ],
    products: { cookies: { quantity: 8 } },
    productLots: [{ recipeId: "cookies", remaining: 8, bestBefore: today }],
  };
  const [first, second] = buildPickupQueue(data, today);
  assert.equal(first.order.id, "earlier");
  assert.equal(first.assigned, 6);
  assert.equal(first.ready, true);
  assert.equal(second.assigned, 2);
  assert.equal(second.stockShort, 4);
  assert.equal(second.ready, false);
  assert.equal(data.productLots[0].remaining, 8);
  assert.equal(pickupIsDue(earlier, today), true);
  assert.equal(pickupIsDue(closed, today), false);
});

test("pickup stock excludes expired and future lots and keeps untracked legacy stock", () => {
  const future = "2026-11-30";
  const data = {
    orders: [makeOrder("upcoming", { pickupDate: future, portions: 7 })],
    products: { cookies: { quantity: 14 } },
    productLots: [
      { recipeId: "cookies", remaining: 4, bestBefore: "2026-11-29" },
      { recipeId: "cookies", remaining: 3, producedAt: future },
      { recipeId: "cookies", remaining: 2, bestBefore: future },
    ],
  };
  const [row] = buildPickupQueue(data, today);
  assert.equal(row.assigned, 7);
  assert.equal(row.stockShort, 0);
  assert.equal(pickupIsDue(row.order, today), false);

  data.products.cookies.quantity = 12;
  assert.equal(buildPickupQueue(data, today)[0].stockShort, 2);
});

test("pickup readiness uses net ledger payments and the current checklist", () => {
  const order = makeOrder("open", {
    pickupDate: "",
    paid: 30,
    packingChecklist: [...packingSteps.slice(1), "An old packing check"],
  });
  const data = {
    orders: [order],
    products: { cookies: { quantity: 6 } },
    payments: [
      { orderId: "open", amount: 30 },
      { orderId: "open", amount: 8, kind: "refund" },
    ],
  };
  const [row] = buildPickupQueue(data, today);
  assert.equal(row.balanceDue, 8);
  assert.equal(row.stockReady, true);
  assert.equal(row.packingDone, packingSteps.length - 1);
  assert.equal(row.ready, false);
  assert.equal(pickupIsDue(order, today), false);
});

test("moving a pickup preserves production lead time and leaves completed batches alone", () => {
  const data = {
    orders: [
      {
        id: "move",
        status: "open",
        pickupDate: "2026-03-07",
        pickupSlotId: "morning",
      },
    ],
    productionPlans: [
      { id: "prep", orderId: "move", status: "planned", date: "2026-03-06" },
      { id: "bake", orderId: "move", status: "planned", date: "2026-03-07" },
      { id: "done", orderId: "move", status: "completed", date: "2026-03-05" },
      { id: "other", orderId: "other", status: "planned", date: "2026-03-06" },
    ],
  };
  assert.equal(
    updateOrder(data, "move", "reschedule", { pickupDate: "2026-03-07" }),
    data,
  );
  const next = updateOrder(data, "move", "reschedule", {
    pickupDate: "2026-03-10",
  });
  assert.equal(next.orders[0].pickupSlotId, "");
  assert.deepEqual(
    next.productionPlans.map((plan) => plan.date),
    ["2026-03-09", "2026-03-10", "2026-03-05", "2026-03-06"],
  );
  assert.equal(data.productionPlans[0].date, "2026-03-06");
});
