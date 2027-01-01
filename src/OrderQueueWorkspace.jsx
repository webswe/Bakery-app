import React, { useDeferredValue, useId, useMemo, useState } from "react";
import { createOrder, updateOrder } from "./business.js";
import { orderPaid } from "./paymentLedger.js";
import { buildPickupQueue, pickupIsDue } from "./pickupQueue.js";
import { acceptedQuoteIds, localDate } from "./planning.js";
import { money } from "./uiFormatters.js";
import "./OrderQueueStyles.css";

export default function OrderQueueWorkspace({ data, act, navigate, context }) {
  const today = localDate();
  const through = context.day || today;
  const [filter, setFilter] = useState(context.day ? "due" : "open");
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(24);
  const deferredSearch = useDeferredValue(search.trim().toLocaleLowerCase());
  const queue = useMemo(() => buildPickupQueue(data, today), [data, today]);
  const byId = useMemo(
    () => new Map(queue.map((row) => [row.order.id, row])),
    [queue],
  );
  const selected = data.orders.find((order) => order.id === context.orderId);
  const due = queue.filter(({ order }) => pickupIsDue(order, through));
  const ready = queue.filter((row) => row.ready);
  const needsStock = queue.filter((row) => !row.stockReady);
  const needsPayment = queue.filter((row) => !row.paymentReady);
  const needsPacking = queue.filter(
    (row) => row.stockReady && !row.packingReady,
  );

  const filterRows = {
    open: queue,
    due,
    ready,
    stock: needsStock,
    payment: needsPayment,
    packing: needsPacking,
  };
  const orders =
    filter === "history"
      ? data.orders.filter((order) => order.status !== "open").reverse()
      : filterRows[filter].map((row) => row.order);
  const matches = deferredSearch
    ? orders.filter((order) =>
        [order.customer, order.recipeName, order.orderNumber, order.pickupDate]
          .filter(Boolean)
          .some((value) =>
            String(value).toLocaleLowerCase().includes(deferredSearch),
          ),
      )
    : orders;

  if (selected)
    return (
      <>
        <div className="planning-actions">
          <button className="secondary" onClick={() => navigate("Orders")}>
            All orders
          </button>
        </div>
        <div className="recipe-grid">
          <OrderCard
            order={selected}
            readiness={byId.get(selected.id)}
            act={act}
            data={data}
            navigate={navigate}
          />
        </div>
      </>
    );

  return (
    <>
      <AcceptQuote
        data={data}
        act={act}
        navigate={navigate}
        initialQuoteId={context.quoteId}
      />
      <section className="panel planning-form order-queue-filters">
        <h2>Pickup queue</h2>
        <p className="hint">
          Finished stock is estimated across open orders, earliest pickup first.
          The estimate uses stock on hand and batch best-before dates.
        </p>
        <div className="form-row">
          <label>
            Show orders
            <select
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value);
                setVisibleCount(24);
              }}
            >
              <option value="open">All open ({queue.length})</option>
              <option value="due">
                Due through {through} ({due.length})
              </option>
              <option value="ready">Ready for pickup ({ready.length})</option>
              <option value="stock">
                Needs finished stock ({needsStock.length})
              </option>
              <option value="payment">
                Needs payment ({needsPayment.length})
              </option>
              <option value="packing">
                Needs packing ({needsPacking.length})
              </option>
              <option value="history">Order history</option>
            </select>
          </label>
          <label>
            Search orders
            <input
              type="search"
              value={search}
              placeholder="Customer, dessert, order number, or date"
              onChange={(event) => {
                setSearch(event.target.value);
                setVisibleCount(24);
              }}
            />
          </label>
        </div>
      </section>
      <p className="hint order-queue-count" role="status">
        Showing {Math.min(matches.length, visibleCount)} of {matches.length}{" "}
        matching orders
      </p>
      {matches.length ? (
        <div className="recipe-grid">
          {matches.slice(0, visibleCount).map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              readiness={byId.get(order.id)}
              act={act}
              data={data}
              navigate={navigate}
            />
          ))}
        </div>
      ) : (
        <p className="panel empty">
          {data.orders.length
            ? "No orders match this view."
            : "Save and accept a quote to add your first pickup."}
        </p>
      )}
      {matches.length > visibleCount && (
        <button
          className="secondary load-more"
          onClick={() => setVisibleCount((count) => count + 24)}
        >
          Show more orders
        </button>
      )}
    </>
  );
}

function AcceptQuote({ data, act, navigate, initialQuoteId }) {
  const available = useMemo(() => {
    const accepted = acceptedQuoteIds(data.orders);
    return data.quotes.filter((quote) => !accepted.has(quote.id));
  }, [data.orders, data.quotes]);
  const initial = available.find((quote) => quote.id === initialQuoteId);
  const [quoteId, setQuote] = useState(initial?.id || "");
  const [pickupDate, setDate] = useState(
    () => initial?.requestedPickupDate || localDate(),
  );
  const [deposit, setDeposit] = useState(0);
  const depositErrorId = useId();
  const selected = available.find((quote) => quote.id === quoteId);
  const total = Number(selected?.snapshot?.total);
  const amount = Number(deposit);
  const validDeposit =
    deposit !== "" && Number.isFinite(amount) && amount >= 0 && amount <= total;
  const depositError =
    selected && deposit !== "" && !validDeposit
      ? `Enter a deposit between ${money(0)} and ${money(total)}.`
      : "";
  return (
    <details
      className="panel planning-form order-intake-panel"
      open={Boolean(initial) || undefined}
    >
      <summary>Accept a saved quote</summary>
      {available.length ? (
        <>
          <p className="hint">
            Accept a quote to create the order and link its production task.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!selected || !validDeposit) return;
              let newOrderId;
              if (
                act(() => {
                  const next = createOrder(data, {
                    quoteId,
                    pickupDate,
                    deposit,
                  });
                  newOrderId = next.orders.at(-1).id;
                  return next;
                })
              )
                navigate("Orders", { orderId: newOrderId });
            }}
          >
            <label>
              Saved quote
              <select
                required
                value={quoteId}
                onChange={(event) => {
                  const id = event.target.value;
                  setQuote(id);
                  setDate(
                    available.find((quote) => quote.id === id)
                      ?.requestedPickupDate || localDate(),
                  );
                  setDeposit(0);
                }}
              >
                <option value="">Choose a quote</option>
                {available.map((quote) => (
                  <option key={quote.id} value={quote.id}>
                    {quote.customer || "Customer"} ·{" "}
                    {quote.snapshot.recipeName} ·{" "}
                    {money(quote.snapshot.total)}
                    {(quote.quoteNumber || quote.date) &&
                      ` · ${quote.quoteNumber || quote.date}`}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-row">
              <label>
                Pickup date
                <input
                  required
                  type="date"
                  value={pickupDate}
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
              <label>
                Deposit received ($)
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  max={Number.isFinite(total) ? total : undefined}
                  value={deposit}
                  aria-invalid={Boolean(depositError)}
                  aria-describedby={depositError ? depositErrorId : undefined}
                  onChange={(event) => setDeposit(event.target.value)}
                />
              </label>
            </div>
            {depositError && (
              <p id={depositErrorId} className="error" role="alert">
                {depositError}
              </p>
            )}
            {selected && (
              <div className="tax-breakdown" role="status">
                <dl>
                  <dt>Quote total</dt>
                  <dd>{money(total)}</dd>
                  <dt>Balance after deposit</dt>
                  <dd>{validDeposit ? money(total - amount) : "—"}</dd>
                </dl>
              </div>
            )}
            <button className="primary" disabled={!selected || !validDeposit}>
              Accept quote & plan production
            </button>
          </form>
        </>
      ) : (
        <p className="hint">There are no quotes waiting to be accepted.</p>
      )}
      <button className="text-button" onClick={() => navigate("Quotes")}>
        Create a quote
      </button>
    </details>
  );
}

function PickupStatus({ row }) {
  if (row.ready)
    return <p className="positive order-ready">Ready for pickup</p>;
  return (
    <ul className="order-queue-status" aria-label="Pickup readiness">
      <li className={row.stockReady ? "pill" : "pill order-needs-attention"}>
        {row.stockReady
          ? "Finished stock covered"
          : `${Number(row.stockShort.toFixed(3))} portions short`}
      </li>
      <li className={row.paymentReady ? "pill" : "pill order-needs-attention"}>
        {row.paymentReady ? "Paid" : `${money(row.balanceDue)} due`}
      </li>
      <li className="pill">
        Packing {row.packingDone}/{row.packingTotal}
      </li>
    </ul>
  );
}

function OrderCard({ order: o, readiness, act, data, navigate }) {
  const [day, setDay] = useState(o.pickupDate);
  const paid = readiness?.paid ?? orderPaid(data, o);
  const onHand = Number(data.products?.[o.recipeId]?.quantity) || 0;
  const canFulfill = paid >= Number(o.total) - 0.005 && onHand >= o.portions;
  const linkedTask =
    data.productionPlans.find(
      (plan) => plan.orderId === o.id && plan.status === "planned",
    ) || data.productionPlans.find((plan) => plan.orderId === o.id);
  const pickupSlot = (data.pickupSlots || []).find(
    (slot) => slot.id === o.pickupSlotId && slot.date === o.pickupDate,
  );
  return (
    <section className="panel saved-quote">
      <span className="pill">{o.status}</span>
      <h3>{o.customer || "Customer order"}</h3>
      {o.orderNumber && <p className="hint">{o.orderNumber}</p>}
      <p>
        {o.recipeName} · {o.portions} portions · Pickup {o.pickupDate}
        {pickupSlot && ` · ${pickupSlot.start}–${pickupSlot.end}`}
      </p>
      {readiness && <PickupStatus row={readiness} />}
      {o.notes && <p>{o.notes}</p>}
      <dl>
        {o.taxSnapshot && (
          <>
            <dt>Before sales tax</dt>
            <dd>{money(o.taxSnapshot.net)}</dd>
            <dt>Customer sales tax</dt>
            <dd>{money(o.taxSnapshot.tax)}</dd>
          </>
        )}
        <dt>Order total</dt>
        <dd>{money(o.total)}</dd>
        <dt>{o.status === "cancelled" ? "Refundable amount" : "Received"}</dt>
        <dd>{money(Math.max(0, paid))}</dd>
        {o.status === "open" && (
          <>
            <dt>Balance due</dt>
            <dd>{money(Math.max(0, o.total - paid))}</dd>
          </>
        )}
      </dl>
      {o.status === "cancelled" && (
        <div className="planning-actions">
          <button
            className="secondary"
            onClick={() => navigate("Payments", { orderId: o.id })}
          >
            {paid > 0.005 ? "Record a refund" : "View payment history"}
          </button>
        </div>
      )}
      {o.status === "open" && (
        <>
          <div className="planning-actions order-card-actions">
            <button
              className="secondary"
              onClick={() => navigate("Packing", { orderId: o.id })}
            >
              Packing checklist
            </button>
            <button
              className="secondary"
              onClick={() => navigate("Pickup windows", { orderId: o.id })}
            >
              {pickupSlot ? "View pickup confirmation" : "Assign pickup window"}
            </button>
            {linkedTask && (
              <button
                className="secondary"
                onClick={() =>
                  navigate("Daily planner", {
                    orderId: o.id,
                    day: linkedTask.date,
                  })
                }
              >
                View linked production
              </button>
            )}
            <button
              className="secondary"
              onClick={() => navigate("Payments", { orderId: o.id })}
            >
              Record payment or refund
            </button>
          </div>
          <div className="planning-actions">
            <button
              className="primary"
              disabled={!canFulfill}
              title={
                canFulfill
                  ? undefined
                  : "Collect payment and record enough finished stock to fulfill this order."
              }
              onClick={() => {
                const message =
                  readiness && !readiness.stockReady
                    ? "The pickup estimate shows a stock shortage. Check counted stock and batch dates before fulfilling. This records one sale and deducts finished stock. Continue?"
                    : "Fulfill this order? Finished stock will be deducted and one sale recorded.";
                if (confirm(message))
                  act(() => updateOrder(data, o.id, "fulfill"));
              }}
            >
              Fulfill order
            </button>
          </div>
          <details className="order-card-options">
            <summary>Print, reschedule, or cancel</summary>
            <button
              className="text-button"
              onClick={() => navigate("Documents", { orderId: o.id })}
            >
              Print invoice or pickup slip
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act(() =>
                  updateOrder(data, o.id, "reschedule", { pickupDate: day }),
                );
              }}
            >
              <label>
                New pickup date
                <input
                  required
                  type="date"
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                />
              </label>
              {day && day !== o.pickupDate && (
                <p className="hint">
                  Pending production moves by the same number of days.
                  {pickupSlot &&
                    " Choose a new pickup window after rescheduling."}
                </p>
              )}
              <button className="secondary" disabled={day === o.pickupDate}>
                Reschedule
              </button>
            </form>
            <button
              className="text-button"
              onClick={() => {
                if (
                  confirm(
                    "Cancel this order and remove pending tasks? Completed stock stays available. You can record a refund from the cancelled order.",
                  )
                )
                  act(() => updateOrder(data, o.id, "cancel"));
              }}
            >
              Cancel order
            </button>
          </details>
        </>
      )}
    </section>
  );
}
