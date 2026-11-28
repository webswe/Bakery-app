import assert from "node:assert/strict";
import test from "node:test";
import { updateOrder } from "../src/business.js";
import { recordDirectSalePayment, recordPayment } from "../src/ownerOps.js";
import {
  directSalePaid,
  linkedPaymentTotal,
  orderPaid,
  removePaymentEntry,
} from "../src/paymentLedger.js";

test("shared payment totals keep refunds and legacy order balances consistent", () => {
  const data = {
    payments: [
      { id: "payment", orderId: "order", amount: 40, kind: "payment" },
      { id: "refund", orderId: "order", amount: 10, kind: "refund" },
    ],
  };
  assert.equal(linkedPaymentTotal(data.payments, "orderId", "order"), 30);
  assert.equal(orderPaid(data, { id: "order", paid: 99 }), 30);
  assert.equal(orderPaid({ payments: [] }, { id: "legacy", paid: 25 }), 25);
});

test("removing an open-order payment recalculates its saved balance", () => {
  const data = {
    payments: [
      { id: "first", orderId: "order", amount: 20, kind: "payment" },
      { id: "second", orderId: "order", amount: 15, kind: "payment" },
    ],
    orders: [{ id: "order", total: 50, paid: 35, status: "open" }],
    sales: [],
  };
  const next = removePaymentEntry(data, "second");
  assert.equal(next.payments.length, 1);
  assert.equal(next.orders[0].paid, 20);
});

test("completed order payments stay protected from destructive correction", () => {
  const data = {
    payments: [
      { id: "payment", orderId: "order", amount: 50, kind: "payment" },
    ],
    orders: [{ id: "order", total: 50, paid: 50, status: "fulfilled" }],
    sales: [],
  };
  assert.throws(
    () => removePaymentEntry(data, "payment"),
    /cannot be removed/i,
  );
});

test("removing direct-sale entries reopens the correct receivable balance", () => {
  const data = {
    payments: [
      { id: "first", saleId: "sale", amount: 20, kind: "payment" },
      { id: "final", saleId: "sale", amount: 30, kind: "payment" },
    ],
    orders: [],
    sales: [
      {
        id: "sale",
        total: 50,
        amountPaid: 50,
        paymentStatus: "paid",
        payment: "Card",
        paidAt: "2026-11-24T10:00:00.000Z",
      },
    ],
  };
  const partial = removePaymentEntry(data, "final");
  assert.equal(directSalePaid(partial, partial.sales[0]), 20);
  assert.equal(partial.sales[0].amountPaid, 20);
  assert.equal(partial.sales[0].paymentStatus, "partial");
  assert.equal(partial.sales[0].payment, "Partial");
  assert.equal(partial.sales[0].paidAt, undefined);

  const unpaid = removePaymentEntry(partial, "first");
  assert.equal(unpaid.sales[0].amountPaid, 0);
  assert.equal(unpaid.sales[0].paymentStatus, "unpaid");
  assert.equal(unpaid.sales[0].payment, "Unpaid");
});

const date = "2026-11-28";

test("recording and correcting payments preserves an older order's original deposit", () => {
  const data = {
    orders: [{ id: "legacy", status: "open", total: 60, paid: 25 }],
    payments: [],
  };
  const recorded = recordPayment(data, "legacy", { amount: 15, date });
  assert.equal(orderPaid(recorded, recorded.orders[0]), 40);
  assert.equal(recorded.orders[0].paymentOpeningBalance, 25);
  assert.equal(recorded.payments.length, 1);
  assert.equal(recorded.payments[0].amount, 15);

  const corrected = removePaymentEntry(recorded, recorded.payments[0].id);
  assert.equal(orderPaid(corrected, corrected.orders[0]), 25);
  assert.equal(data.payments.length, 0);

  const adjusted = updateOrder(data, "legacy", "payment", { paid: 45 });
  assert.equal(orderPaid(adjusted, adjusted.orders[0]), 45);
  assert.equal(adjusted.payments[0].amount, 20);
});

test("cancelled orders can refund a deposit but cannot receive a new payment", () => {
  const data = {
    orders: [{ id: "cancelled", status: "cancelled", total: 50, paid: 20 }],
    payments: [],
  };
  const refunded = recordPayment(data, "cancelled", {
    date,
    amount: 20,
    kind: "refund",
  });
  assert.equal(orderPaid(refunded, refunded.orders[0]), 0);
  assert.equal(refunded.payments[0].kind, "refund");
  assert.equal(refunded.orders[0].status, "cancelled");
  assert.throws(
    () => recordPayment(data, "cancelled", { date, amount: 5 }),
    /only accept refunds/,
  );
  assert.throws(
    () =>
      recordPayment(data, "cancelled", { date, amount: 30, kind: "refund" }),
    /exceeds payments/i,
  );
});

test("removing the only payment behind a refund is blocked", () => {
  const payments = [
    { id: "deposit", orderId: "order", amount: 10, kind: "payment" },
    { id: "refund", orderId: "order", amount: 10, kind: "refund" },
  ];
  const data = {
    orders: [{ id: "order", status: "cancelled", total: 10 }],
    payments,
  };
  assert.throws(
    () => removePaymentEntry(data, "deposit"),
    /Remove the related refund/,
  );
  const corrected = removePaymentEntry(data, "refund");
  assert.equal(orderPaid(corrected, corrected.orders[0]), 10);
});

test("a direct-sale refund removes the old paid timestamp when it reopens a balance", () => {
  const data = {
    sales: [{ id: "sale", total: 30, date, paymentStatus: "unpaid" }],
    payments: [],
  };
  const paid = recordDirectSalePayment(data, "sale", { date, amount: 30 });
  assert.ok(paid.sales[0].paidAt);
  const refunded = recordDirectSalePayment(paid, "sale", {
    date,
    amount: 30,
    kind: "refund",
  });
  assert.equal(refunded.sales[0].paidAt, undefined);
  assert.equal(refunded.sales[0].paymentStatus, "unpaid");
  assert.equal(refunded.sales[0].payment, "Unpaid");
});
