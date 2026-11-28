const amount = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

export function paymentEffect(payment) {
  return payment?.kind === "refund"
    ? -amount(payment.amount)
    : amount(payment?.amount);
}

export function linkedPaymentTotal(payments, field, id) {
  return (payments || [])
    .filter((payment) => payment[field] === id)
    .reduce((total, payment) => total + paymentEffect(payment), 0);
}

export function orderPaymentBalance(data, order) {
  const entries = (data.payments || []).filter(
    (payment) => payment.orderId === order.id,
  );
  const opening = amount(
    order.paymentOpeningBalance ?? (entries.length ? 0 : order.paid),
  );
  const recorded = entries.reduce(
    (total, payment) => total + paymentEffect(payment),
    0,
  );
  return { opening, paid: opening + recorded };
}

export function orderPaid(data, order) {
  return orderPaymentBalance(data, order).paid;
}

export function appendOrderPayment(data, order, payment) {
  const { opening, paid } = orderPaymentBalance(data, order);
  return {
    ...data,
    payments: [...(data.payments || []), payment],
    orders: data.orders.map((entry) =>
      entry.id === order.id
        ? {
            ...entry,
            ...(opening && { paymentOpeningBalance: opening }),
            paid: paid + paymentEffect(payment),
          }
        : entry,
    ),
  };
}

function checkRemovalBalance(paid, total, payment) {
  if (payment.kind !== "refund" && paid < -0.005)
    throw Error("Remove the related refund before removing this payment.");
  if (
    payment.kind === "refund" &&
    Number.isFinite(Number(total)) &&
    paid > Number(total) + 0.005
  )
    throw Error("Remove the replacement payment before removing this refund.");
}

export function directSalePaid(data, sale) {
  return linkedPaymentTotal(data.payments, "saleId", sale.id);
}

export function removePaymentEntry(data, paymentId) {
  const payment = (data.payments || []).find((entry) => entry.id === paymentId);
  if (!payment) throw Error("Payment entry is missing.");

  if (payment.orderId) {
    const order = (data.orders || []).find(
      (entry) => entry.id === payment.orderId,
    );
    if (order && ["completed", "fulfilled"].includes(order.status))
      throw Error(
        "Completed order payments cannot be removed. Record a refund instead.",
      );
  }

  const payments = (data.payments || []).filter(
    (entry) => entry.id !== paymentId,
  );
  let orders = data.orders || [];
  let sales = data.sales || [];

  if (payment.orderId) {
    orders = orders.map((order) => {
      if (order.id !== payment.orderId) return order;
      const { opening } = orderPaymentBalance(data, order);
      const paid =
        opening + linkedPaymentTotal(payments, "orderId", payment.orderId);
      checkRemovalBalance(paid, order.total, payment);
      return {
        ...order,
        ...(opening && { paymentOpeningBalance: opening }),
        paid,
      };
    });
  }

  if (payment.saleId) {
    const paid = linkedPaymentTotal(payments, "saleId", payment.saleId);
    sales = sales.map((sale) => {
      if (sale.id !== payment.saleId) return sale;
      checkRemovalBalance(paid, sale.total, payment);
      const complete = paid >= amount(sale.total) - 0.005;
      const next = {
        ...sale,
        amountPaid: paid,
        paymentStatus: complete ? "paid" : paid > 0 ? "partial" : "unpaid",
        payment: complete
          ? "Payment recorded"
          : paid > 0
            ? "Partial"
            : "Unpaid",
      };
      if (!complete) delete next.paidAt;
      return next;
    });
  }

  return { ...data, payments, orders, sales };
}
