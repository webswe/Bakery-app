import React, { useEffect, useState } from "react";
import {
  calendarEntries,
  directSalePaid,
  orderPaid,
  ownerForecast,
  recordDirectSalePayment,
  recordPayment,
  removePaymentEntry,
  taxReport,
  wasteAnalysis,
} from "./ownerOps.js";
import { lotAlerts } from "./inventoryLots.js";
import { orderPaymentBalance } from "./paymentLedger.js";
import {
  localDate,
  productionRecipe,
  productionRecipeSnapshot,
  savePlan,
} from "./planning.js";
import "./CalendarEditing.css";
import { createLock, verifyPin } from "./security.js";
import { addDays } from "./productLots.js";
import { priceChanges } from "./ownerFeatures.js";
import PrintAction from "./PrintAction.jsx";
import { downloadBlob, money } from "./uiFormatters.js";

const qty = (n) => Number((n || 0).toFixed(3));
const csvCell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
const download = (name, rows) => {
  downloadBlob(
    name,
    rows.map((row) => row.map(csvCell).join(",")).join("\r\n"),
    "text/csv",
  );
};

export default function OwnerWorkspace({
  data,
  save,
  page,
  navigate,
  context = {},
  lockConfig,
  setLockConfig,
  lockNow,
}) {
  const [error, setError] = useState("");
  const act = (fn) => {
    try {
      if (save(fn()) === false) return false;
      setError("");
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };
  return (
    <div className="planning-workspace owner-workspace">
      {error && <p className="error">{error}</p>}
      {page === "Calendar" ? (
        <Calendar data={data} act={act} navigate={navigate} />
      ) : page === "Prep sheets" ? (
        <PrepSheets data={data} initialDay={context.day} navigate={navigate} />
      ) : page === "Inventory lots" ? (
        <InventoryLots data={data} />
      ) : page === "Supplier prices" ? (
        <SupplierPrices data={data} />
      ) : page === "Payments" ? (
        <Payments
          data={data}
          act={act}
          initialOrderId={context.orderId}
          navigate={navigate}
        />
      ) : page === "Receivables" ? (
        <Receivables data={data} act={act} />
      ) : page === "Tax report" ? (
        <TaxReport data={data} />
      ) : page === "Waste analysis" ? (
        <WasteReport data={data} />
      ) : page === "Owner forecast" ? (
        <Forecast data={data} />
      ) : (
        <Security
          config={lockConfig}
          setConfig={setLockConfig}
          lockNow={lockNow}
        />
      )}
    </div>
  );
}

function RemovePaymentButton({ data, entry, act, disabled = false }) {
  return (
    <button
      type="button"
      className="text-button"
      disabled={disabled || !entry.id}
      title={
        disabled
          ? "Completed order payments must be corrected with a refund."
          : "Remove an entry that was recorded by mistake."
      }
      onClick={() => {
        if (
          confirm(
            "Permanently remove this payment entry? Use this only for an entry recorded by mistake.",
          )
        )
          act(() => removePaymentEntry(data, entry.id));
      }}
    >
      Remove mistaken entry
    </button>
  );
}

function Receivables({ data, act }) {
  const rows = data.sales.filter((sale) =>
    ["unpaid", "partial"].includes(sale.paymentStatus),
  );
  const [saleId, setSaleId] = useState(rows[0]?.id || "");
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState("payment");
  const [method, setMethod] = useState("Cash");
  const [date, setDate] = useState(localDate());
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!rows.some((sale) => sale.id === saleId)) setSaleId(rows[0]?.id || "");
  }, [rows, saleId]);
  const selected = data.sales.find((sale) => sale.id === saleId);
  const selectedCustomer = data.customers?.find(
    (customer) => customer.id === selected?.customerId,
  );
  const paid = selected ? directSalePaid(data, selected) : 0;
  const balance = selected ? Math.max(0, selected.total - paid) : 0;
  const today = localDate();
  const totalDue = rows.reduce(
    (sum, sale) => sum + Math.max(0, sale.total - directSalePaid(data, sale)),
    0,
  );
  const recentEntries = [...(data.payments || [])]
    .filter((payment) => payment.saleId)
    .slice(-25)
    .reverse();
  return (
    <>
      <div className="stats planning-stats">
        <div className="stat">
          <div>Open receivables</div>
          <strong>{rows.length}</strong>
          <small>Unpaid and partially paid sales</small>
        </div>
        <div className="stat green">
          <div>Total due</div>
          <strong>{money(totalDue)}</strong>
          <small>Across direct sales</small>
        </div>
        <div className="stat">
          <div>Overdue</div>
          <strong>
            {rows.filter((sale) => sale.dueDate && sale.dueDate < today).length}
          </strong>
          <small>Past the saved due date</small>
        </div>
      </div>
      <div className="planning-layout">
        <section className="panel planning-form">
          <h2>Record a payment</h2>
          {rows.length ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (
                  act(() =>
                    recordDirectSalePayment(data, saleId, {
                      amount,
                      kind,
                      method,
                      date,
                      note,
                    }),
                  )
                ) {
                  setAmount("");
                  setNote("");
                }
              }}
            >
              <label>
                Sale
                <select
                  value={saleId}
                  onChange={(event) => {
                    setSaleId(event.target.value);
                    setAmount("");
                  }}
                  required
                >
                  {rows.map((sale) => (
                    <option key={sale.id} value={sale.id}>
                      {sale.customer || sale.name} ·{" "}
                      {money(sale.total - directSalePaid(data, sale))} due
                    </option>
                  ))}
                </select>
              </label>
              <div className="form-row">
                <label>
                  Entry type
                  <select
                    value={kind}
                    onChange={(event) => setKind(event.target.value)}
                  >
                    <option value="payment">Payment received</option>
                    <option value="adjustment">Balance adjustment</option>
                    {paid > 0 && <option value="refund">Refund</option>}
                  </select>
                </label>
                <label>
                  Amount
                  <input
                    type="number"
                    min="0.01"
                    max={kind === "refund" ? paid : balance}
                    step="0.01"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    required
                  />
                </label>
                <label>
                  Method
                  <select
                    value={method}
                    onChange={(event) => setMethod(event.target.value)}
                  >
                    <option>Cash</option>
                    <option>Card</option>
                    <option>Bank transfer</option>
                    <option>Other</option>
                  </select>
                </label>
              </div>
              <label>
                Payment date
                <input
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  required
                />
              </label>
              <label>
                Note or reference
                <input
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Bank reference, check number, or adjustment reason"
                />
              </label>
              <div className="planning-actions">
                <button className="primary">
                  Record {kind === "adjustment" ? "adjustment" : kind}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    setAmount(String(kind === "refund" ? paid : balance))
                  }
                >
                  {kind === "refund"
                    ? "Refund all collected"
                    : "Use full balance"}
                </button>
              </div>
            </form>
          ) : (
            <p className="empty-note">No unpaid direct sales.</p>
          )}
        </section>
        <section className="panel planning-form">
          <h2>Selected balance</h2>
          {selected ? (
            <>
              <dl>
                <dt>Customer</dt>
                <dd>{selected.customer || "Walk-in / not saved"}</dd>
                <dt>Sale total</dt>
                <dd>{money(selected.total)}</dd>
                <dt>Collected</dt>
                <dd>{money(paid)}</dd>
                <dt>Still due</dt>
                <dd>{money(balance)}</dd>
                <dt>Due date</dt>
                <dd>{selected.dueDate || "Not set"}</dd>
                <dt>Order type</dt>
                <dd>{selected.orderType || "Direct sale"}</dd>
              </dl>
              <div className="planning-actions">
                <button
                  className="secondary"
                  onClick={() => {
                    const subject = encodeURIComponent(
                      `Payment reminder from your bakery`,
                    );
                    const body = encodeURIComponent(
                      `Hello ${selected.customer || ""},\n\nThis is a friendly reminder that ${money(balance)} remains due for ${selected.name}.${selected.dueDate ? ` The due date is ${selected.dueDate}.` : ""}\n\nThank you.`,
                    );
                    window.location.href = `mailto:${encodeURIComponent(selectedCustomer?.email || "")}?subject=${subject}&body=${body}`;
                  }}
                >
                  Create reminder
                </button>
                <PrintAction>Print sale statement</PrintAction>
              </div>
            </>
          ) : (
            <p>Select an unpaid sale to review it.</p>
          )}
        </section>
      </div>
      <section className="panel table-scroll">
        <div className="panel-heading">
          <div>
            <h2>Open direct-sale balances</h2>
            <p>Export for bookkeeping or follow-up.</p>
          </div>
          <button
            className="secondary"
            onClick={() =>
              download("bakery-ledger-receivables.csv", [
                [
                  "Sale date",
                  "Dessert",
                  "Customer",
                  "Due date",
                  "Collected",
                  "Balance",
                ],
                ...rows.map((sale) => [
                  sale.date,
                  sale.name,
                  sale.customer || "",
                  sale.dueDate || "",
                  directSalePaid(data, sale),
                  sale.total - directSalePaid(data, sale),
                ]),
              ])
            }
          >
            Export CSV
          </button>
        </div>
        <table>
          <thead>
            <tr>
              <th>SALE</th>
              <th>CUSTOMER</th>
              <th>DUE DATE</th>
              <th>COLLECTED</th>
              <th>BALANCE</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((sale) => {
              const collected = directSalePaid(data, sale);
              const overdue = sale.dueDate && sale.dueDate < today;
              return (
                <tr key={sale.id}>
                  <td>
                    {sale.date} · {sale.name}
                  </td>
                  <td>{sale.customer || "—"}</td>
                  <td className={overdue ? "negative" : ""}>
                    {sale.dueDate || "Not set"}
                    {overdue && <small>Overdue</small>}
                  </td>
                  <td>{money(collected)}</td>
                  <td>
                    <b>{money(sale.total - collected)}</b>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <section className="panel table-scroll">
        <div className="panel-heading">
          <div>
            <h2>Recent direct-sale payment entries</h2>
            <p>
              Remove only entries recorded by mistake. Valid refunds remain part
              of the ledger.
            </p>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>DATE</th>
              <th>SALE</th>
              <th>TYPE</th>
              <th>METHOD</th>
              <th>AMOUNT</th>
              <th>ACTION</th>
            </tr>
          </thead>
          <tbody>
            {recentEntries.map((entry) => {
              const sale = data.sales.find((row) => row.id === entry.saleId);
              return (
                <tr key={entry.id}>
                  <td>{entry.date}</td>
                  <td>{sale?.customer || sale?.name || "Direct sale"}</td>
                  <td>{entry.kind}</td>
                  <td>{entry.method}</td>
                  <td>{money(entry.amount)}</td>
                  <td>
                    <RemovePaymentButton data={data} entry={entry} act={act} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!recentEntries.length && (
          <p className="empty-note">No direct-sale payment entries yet.</p>
        )}
      </section>
    </>
  );
}

function Calendar({ data, act, navigate }) {
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const [editingId, setEditingId] = useState("");
  const [draft, setDraft] = useState(null);
  const entries = calendarEntries(data, month);
  const [year, monthNumber] = month.split("-").map(Number);
  const days = new Date(year, monthNumber, 0).getDate();
  const start = new Date(year, monthNumber - 1, 1).getDay();
  const editingTask = data.productionPlans.find(
    (plan) => plan.id === editingId,
  );
  const linkedOrder =
    editingTask?.orderId &&
    data.orders.find((order) => order.id === editingTask.orderId);
  const beginEdit = (planId) => {
    const plan = data.productionPlans.find((item) => item.id === planId);
    if (!plan || plan.status !== "planned") return;
    const order =
      plan.orderId && data.orders.find((entry) => entry.id === plan.orderId);
    setEditingId(plan.id);
    setDraft({
      date: plan.date,
      recipeId: order?.recipeId || plan.recipeId,
      batches: plan.batches,
      notes: plan.notes || "",
    });
  };
  const closeEditor = () => {
    setEditingId("");
    setDraft(null);
  };
  return (
    <>
      <div className="planning-toolbar">
        <div>
          <h2>Production & pickup calendar</h2>
          <p>
            Click a planned production task to change its date, recipe, batches,
            or kitchen notes. Select a day number to open that day’s plan.
          </p>
        </div>
        <label>
          Month
          <input
            type="month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              closeEditor();
            }}
          />
        </label>
      </div>
      {draft && (
        <section className="panel planning-form calendar-task-editor">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">EDIT PRODUCTION TASK</span>
              <h2>Update the calendar plan</h2>
            </div>
            <button className="text-button" type="button" onClick={closeEditor}>
              Close
            </button>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (act(() => savePlan(data, draft, editingId))) {
                setMonth(draft.date.slice(0, 7));
                closeEditor();
              }
            }}
          >
            <div className="form-row">
              <label>
                Production date
                <input
                  type="date"
                  value={draft.date}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      date: event.target.value,
                    }))
                  }
                  required
                />
              </label>
              <label>
                Recipe
                <select
                  value={draft.recipeId}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      recipeId: event.target.value,
                    }))
                  }
                  disabled={Boolean(linkedOrder?.recipeId)}
                  required
                >
                  {data.recipes.map((recipe) => (
                    <option value={recipe.id} key={recipe.id}>
                      {recipe.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Whole batches
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={draft.batches}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      batches: event.target.value,
                    }))
                  }
                  required
                />
              </label>
            </div>
            {linkedOrder?.recipeId && (
              <p className="hint">
                This task uses the linked order’s recipe. Its customer pickup
                stays on {linkedOrder.pickupDate}.
              </p>
            )}
            <label>
              Kitchen notes
              <textarea
                value={draft.notes}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    notes: event.target.value,
                  }))
                }
                placeholder="Prep, decoration, or timing notes"
              />
            </label>
            <div className="planning-actions">
              <button className="primary">Save calendar task</button>
              <button className="secondary" type="button" onClick={closeEditor}>
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}
      <section className="calendar-grid panel">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
          <b className="calendar-weekday" key={day}>
            {day}
          </b>
        ))}
        {Array.from({ length: start }, (_, i) => (
          <span className="calendar-empty" key={"empty-" + i} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, "0")}`;
          const rows = entries.filter((entry) => entry.date === date);
          return (
            <div className="calendar-day" key={date}>
              <button
                type="button"
                className="text-button calendar-day-link"
                aria-label={`Open production plan for ${date}`}
                onClick={() => navigate("Daily planner", { day: date })}
              >
                {i + 1}
              </button>
              {rows.map((row) =>
                row.type === "Production" && row.planId ? (
                  <button
                    type="button"
                    className={
                      "calendar-event production calendar-editable-event" +
                      (editingId === row.planId ? " active" : "")
                    }
                    key={row.id}
                    onClick={() => beginEdit(row.planId)}
                    title="Edit this production task"
                  >
                    <b>{row.type}</b>
                    {row.title}
                    <small>{row.detail}</small>
                  </button>
                ) : (
                  <span
                    className={"calendar-event " + row.type.toLowerCase()}
                    key={row.id}
                  >
                    <b>{row.type}</b>
                    {row.title}
                    <small>{row.detail}</small>
                  </span>
                ),
              )}
            </div>
          );
        })}
      </section>
      {!entries.length && (
        <p className="panel empty">
          No pickups or production tasks this month.
        </p>
      )}
    </>
  );
}

function PrepSheets({ data, initialDay, navigate }) {
  const [date, setDate] = useState(() => initialDay || localDate());
  const plans = data.productionPlans.filter((plan) => plan.date === date);
  const profile = data.businessProfile || {};
  return (
    <>
      <div className="planning-toolbar no-print">
        <div>
          <h2>Batch prep sheets & labels</h2>
          <p>Uses the recipe snapshot captured when the task was planned.</p>
        </div>
        <label>
          Production date
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
      </div>
      <div className="planning-actions no-print">
        <PrintAction>Preview prep sheets & labels</PrintAction>
        <button
          className="secondary"
          onClick={() =>
            navigate("Daily planner", { day: date || localDate() })
          }
        >
          Back to production plan
        </button>
      </div>
      <div className="prep-sheet-grid">
        {plans.map((plan) => {
          const snapshot = productionRecipeSnapshot(plan);
          const recipe = productionRecipe(plan, data.recipes);
          const items = snapshot?.items?.filter(Boolean) || data.items;
          const order = data.orders.find((item) => item.id === plan.orderId);
          return (
            <article className="panel prep-sheet" key={plan.id}>
              <div className="prep-brand">
                <span>{profile.name || "Bakery Ledger"}</span>
                <b>PRODUCTION PREP SHEET</b>
              </div>
              <header className="prep-sheet-header">
                <div>
                  <span className="pill">{plan.status}</span>
                  <h2>{recipe?.name || plan.recipeName}</h2>
                  <p>Production date {date}</p>
                </div>
                <div className="prep-batch-code">
                  <small>TASK</small>
                  <b>{plan.id.slice(0, 8).toUpperCase()}</b>
                </div>
              </header>
              <div className="prep-summary">
                <div>
                  <span>Batches</span>
                  <b>{plan.batches}</b>
                </div>
                <div>
                  <span>Expected yield</span>
                  <b>{(recipe?.yield || 0) * plan.batches}</b>
                </div>
                <div>
                  <span>Yield / batch</span>
                  <b>{recipe?.yield || 0}</b>
                </div>
                <div>
                  <span>Actual yield</span>
                  <b className="write-in">&nbsp;</b>
                </div>
              </div>
              {order && (
                <div className="prep-customer">
                  <span>
                    <small>CUSTOMER</small>
                    <b>{order.customer || "Customer order"}</b>
                  </span>
                  <span>
                    <small>PICKUP</small>
                    <b>{order.pickupDate}</b>
                  </span>
                  {order.notes && (
                    <span>
                      <small>ORDER NOTES</small>
                      <b>{order.notes}</b>
                    </span>
                  )}
                </div>
              )}
              <section className="prep-section">
                <h3>Scaled ingredients & packaging</h3>
                <div className="prep-ingredient-head">
                  <span>CHECK</span>
                  <span>ITEM</span>
                  <span>QUANTITY</span>
                </div>
                {recipe?.lines.map((line, index) => (
                  <div className="prep-ingredient" key={index}>
                    <i aria-hidden="true" />
                    <span>
                      {items.find((item) => item.id === line.itemId)?.name ||
                        "Missing item"}
                    </span>
                    <b>
                      {qty(line.amount * plan.batches)} {line.unit}
                    </b>
                  </div>
                ))}
              </section>
              <div className="prep-method">
                <h3>Method & timing</h3>
                <div className="prep-timing">
                  <span>
                    <small>PREP</small>
                    <b>{recipe?.prepMinutes || 0} min</b>
                  </span>
                  <span>
                    <small>BAKE</small>
                    <b>{recipe?.bakeMinutes || 0} min</b>
                  </span>
                  <span>
                    <small>COOL</small>
                    <b>{recipe?.coolingMinutes || 0} min</b>
                  </span>
                  <span>
                    <small>TEMPERATURE</small>
                    <b>{recipe?.bakeTemperature || "—"}</b>
                  </span>
                </div>
                {recipe?.equipment && (
                  <p>
                    <b>Equipment:</b> {recipe.equipment}
                  </p>
                )}
                <div className="method-steps">
                  {recipe?.method || "No method saved."}
                </div>
              </div>
              <div className="prep-safety">
                <p>
                  <small>ALLERGENS</small>
                  <b>{recipe?.allergens || "Not specified"}</b>
                </p>
                <p>
                  <small>STORAGE</small>
                  <b>{recipe?.storageInstructions || "Not specified"}</b>
                </p>
                <p>
                  <small>KITCHEN NOTES</small>
                  <b>{plan.notes || "—"}</b>
                </p>
              </div>
              <div className="prep-checks">
                {[
                  "Mixed",
                  "Baked",
                  "Cooled",
                  "Decorated",
                  "Packed",
                  "Final count",
                ].map((step) => (
                  <span key={step}>
                    <i /> {step}
                  </span>
                ))}
              </div>
              <div className="batch-label">
                <div className="label-brand">
                  <span>{profile.name || "Bakery Ledger"}</span>
                  <small>PRODUCT LABEL · CUT ON DOTTED LINE</small>
                </div>
                <h3>{recipe?.name}</h3>
                <div className="label-grid">
                  <span>
                    <small>FOR</small>
                    <b>{order?.customer || "Bakery stock"}</b>
                  </span>
                  <span>
                    <small>MADE</small>
                    <b>{date}</b>
                  </span>
                  <span>
                    <small>{order ? "PICKUP" : "BEST BEFORE"}</small>
                    <b>
                      {order?.pickupDate ||
                        addDays(date, recipe?.shelfLifeDays) ||
                        "Not set"}
                    </b>
                  </span>
                  <span>
                    <small>BEST BEFORE</small>
                    <b>{addDays(date, recipe?.shelfLifeDays) || "Not set"}</b>
                  </span>
                </div>
                <p>
                  <small>ALLERGENS</small>
                  <b>{recipe?.allergens || "Not specified"}</b>
                </p>
                <p>
                  <small>STORAGE</small>
                  <b>{recipe?.storageInstructions || "Not specified"}</b>
                </p>
              </div>
            </article>
          );
        })}
      </div>
      {!plans.length && (
        <p className="panel empty">No production tasks for this date.</p>
      )}
    </>
  );
}

function InventoryLots({ data }) {
  const [showEmpty, setShowEmpty] = useState(false);
  const rows = (data.inventoryLots || [])
    .filter((lot) => showEmpty || lot.remaining > 0)
    .sort(
      (a, b) =>
        (a.expiryDate || "9999").localeCompare(b.expiryDate || "9999") ||
        b.receivedAt.localeCompare(a.receivedAt),
    );
  const alerts = lotAlerts(data, localDate());
  return (
    <>
      <div className="planning-toolbar">
        <div>
          <h2>Delivery lots</h2>
          <p>
            New receipts are consumed earliest-expiry first. Older aggregate
            stock remains available as legacy stock.
          </p>
        </div>
        <label className="inline-check">
          <input
            type="checkbox"
            checked={showEmpty}
            onChange={(e) => setShowEmpty(e.target.checked)}
          />
          Show depleted lots
        </label>
      </div>
      <div className="stats planning-stats">
        <div className="stat">
          <div>Active lots</div>
          <strong>{rows.filter((lot) => lot.remaining > 0).length}</strong>
        </div>
        <div className="stat">
          <div>Expired lots</div>
          <strong>{alerts.filter((lot) => lot.expired).length}</strong>
        </div>
        <div className="stat">
          <div>Upcoming expiry</div>
          <strong>{alerts.filter((lot) => !lot.expired).length}</strong>
        </div>
      </div>
      <section className="panel table-scroll">
        <table>
          <thead>
            <tr>
              <th>ITEM</th>
              <th>RECEIVED</th>
              <th>EXPIRY</th>
              <th>REMAINING</th>
              <th>SUPPLIER</th>
              <th>PRICE</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((lot) => {
              const item = data.items.find((i) => i.id === lot.itemId);
              return (
                <tr key={lot.id}>
                  <td>
                    <b>{item?.name || "Removed item"}</b>
                  </td>
                  <td>{lot.receivedAt}</td>
                  <td
                    className={
                      lot.expiryDate && lot.expiryDate <= localDate()
                        ? "negative"
                        : ""
                    }
                  >
                    {lot.expiryDate || "Not set"}
                  </td>
                  <td>
                    {qty(lot.remaining)} {lot.unit}
                  </td>
                  <td>{lot.supplier || "—"}</td>
                  <td>{money(lot.packagePrice)} / package</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}

function SupplierPrices({ data }) {
  const rows = [...(data.purchaseHistory || [])].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const changes = priceChanges(data);
  const supplierTotals = Object.values(
    rows.reduce((result, row) => {
      const supplier = row.supplier || "Unassigned supplier";
      result[supplier] ??= { supplier, orders: 0, spend: 0, latest: "" };
      result[supplier].orders += 1;
      result[supplier].spend +=
        (row.finalPackageCost || row.packagePrice || 0) * (row.packages || 1);
      result[supplier].latest =
        result[supplier].latest > row.date ? result[supplier].latest : row.date;
      return result;
    }, {}),
  ).sort((a, b) => b.spend - a.spend);
  return (
    <>
      <div className="planning-toolbar">
        <div>
          <h2>Supplier price history</h2>
          <p>Every lot receipt captures the supplier and package price paid.</p>
        </div>
        <button
          className="secondary"
          onClick={() =>
            download("supplier-prices.csv", [
              [
                "Date",
                "Supplier",
                "Item",
                "Package price",
                "Final cost",
                "Packages",
              ],
              ...rows.map((row) => [
                row.date,
                row.supplier,
                row.itemName,
                row.packagePrice,
                row.finalPackageCost,
                row.packages,
              ]),
            ])
          }
        >
          Export CSV
        </button>
      </div>
      {!!changes.length && (
        <section className="panel planning-form">
          <h2>Price movement alerts</h2>
          <p>
            Compares each item’s two latest receipts from the same supplier.
          </p>
          {changes.slice(0, 8).map((row) => (
            <div className="legend" key={`${row.itemName}-${row.supplier}`}>
              <span>
                <b>{row.itemName}</b>
                <small>
                  {row.supplier} · latest receipt {row.date}
                </small>
              </span>
              <b className={row.change > 0 ? "negative" : "positive"}>
                {row.change > 0 ? "+" : ""}
                {row.percent.toFixed(1)}% · {money(row.previous)} →{" "}
                {money(row.latest)}
              </b>
            </div>
          ))}
        </section>
      )}
      {!!supplierTotals.length && (
        <section className="panel table-scroll">
          <h2>Vendor ordering history</h2>
          <table>
            <thead>
              <tr>
                <th>SUPPLIER</th>
                <th>RECEIPTS</th>
                <th>RECORDED SPEND</th>
                <th>LATEST</th>
              </tr>
            </thead>
            <tbody>
              {supplierTotals.map((row) => (
                <tr key={row.supplier}>
                  <td>
                    <b>{row.supplier}</b>
                  </td>
                  <td>{row.orders}</td>
                  <td>{money(row.spend)}</td>
                  <td>{row.latest}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section className="panel table-scroll">
        <table>
          <thead>
            <tr>
              <th>DATE</th>
              <th>SUPPLIER</th>
              <th>ITEM</th>
              <th>ENTERED</th>
              <th>FINAL COST</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.date}</td>
                <td>{row.supplier || "—"}</td>
                <td>{row.itemName}</td>
                <td>{money(row.packagePrice)}</td>
                <td>{money(row.finalPackageCost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {!rows.length && (
        <p className="panel empty">Receive a lot to start price history.</p>
      )}
    </>
  );
}

function Payments({ data, act, initialOrderId, navigate }) {
  const [orderId, setOrderId] = useState(
    () =>
      data.orders.find((order) => order.id === initialOrderId)?.id ||
      data.orders.find((order) => order.status !== "cancelled")?.id ||
      "",
  );
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState("payment");
  const [method, setMethod] = useState("Cash");
  const [date, setDate] = useState(localDate());
  const order = data.orders.find((item) => item.id === orderId);
  const balance = order && orderPaymentBalance(data, order);
  const refundOnly = order?.status === "cancelled";
  const entryKind = refundOnly ? "refund" : kind;
  const orderChoices = data.orders.filter(
    (item) =>
      item.status !== "cancelled" ||
      item.id === orderId ||
      orderPaid(data, item) > 0.005,
  );
  const entries = [...(data.payments || [])]
    .filter(
      (payment) => payment.orderId && (!orderId || payment.orderId === orderId),
    )
    .reverse();
  return (
    <>
      <div className="planning-layout">
        <section className="panel planning-form no-print">
          <h2>Record payment or refund</h2>
          {initialOrderId && order && (
            <button
              className="text-button"
              onClick={() => navigate("Orders", { orderId: order.id })}
            >
              Back to order
            </button>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (
                act(() =>
                  recordPayment(data, orderId, {
                    amount,
                    kind: entryKind,
                    method,
                    date,
                  }),
                )
              )
                setAmount("");
            }}
          >
            <label>
              Order
              <select
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                required
              >
                <option value="">Choose an order</option>
                {orderChoices.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.customer || item.recipeName} ·{" "}
                    {item.status === "cancelled"
                      ? `cancelled, ${money(Math.max(0, orderPaid(data, item)))} refundable`
                      : money(Math.max(0, item.total - orderPaid(data, item))) +
                        " balance"}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-row">
              <label>
                Entry type
                <select
                  value={entryKind}
                  disabled={refundOnly}
                  onChange={(e) => setKind(e.target.value)}
                >
                  {!refundOnly && <option value="payment">Payment</option>}
                  <option value="refund">Refund</option>
                </select>
              </label>
              <label>
                Amount
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </label>
            </div>
            <div className="form-row">
              <label>
                Method
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                >
                  <option>Cash</option>
                  <option>Card</option>
                  <option>Bank transfer</option>
                  <option>Other</option>
                </select>
              </label>
              <label>
                Date
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </label>
            </div>
            {refundOnly && (
              <p className="hint">
                This order is cancelled. Record any money returned to the
                customer as a refund.
              </p>
            )}
            <button
              className="primary"
              disabled={!order || (refundOnly && balance.paid <= 0.005)}
            >
              Record {entryKind}
            </button>
          </form>
        </section>
        <section className="panel receipt">
          <span className="eyebrow">PAYMENT RECEIPT</span>
          <h2>{order?.customer || "Choose an order"}</h2>
          {order && (
            <dl>
              <dt>Order</dt>
              <dd>{order.recipeName}</dd>
              <dt>Total</dt>
              <dd>{money(order.total)}</dd>
              {balance.opening > 0 && (
                <>
                  <dt>Carried from older records</dt>
                  <dd>{money(balance.opening)}</dd>
                </>
              )}
              <dt>{refundOnly ? "Refundable amount" : "Paid after refunds"}</dt>
              <dd>{money(Math.max(0, balance.paid))}</dd>
              {order.status === "open" && (
                <>
                  <dt>Balance due</dt>
                  <dd>{money(Math.max(0, order.total - balance.paid))}</dd>
                </>
              )}
            </dl>
          )}
          <PrintAction>Preview receipt</PrintAction>
        </section>
      </div>
      <section className="panel table-scroll">
        <table>
          <thead>
            <tr>
              <th>DATE</th>
              <th>CUSTOMER</th>
              <th>TYPE</th>
              <th>METHOD</th>
              <th>AMOUNT</th>
              <th>ACTION</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const linked = data.orders.find(
                (item) => item.id === entry.orderId,
              );
              return (
                <tr key={entry.id}>
                  <td>{entry.date}</td>
                  <td>{linked?.customer || linked?.recipeName}</td>
                  <td>{entry.kind}</td>
                  <td>{entry.method}</td>
                  <td
                    className={
                      entry.kind === "refund" ? "negative" : "positive"
                    }
                  >
                    {entry.kind === "refund" ? "−" : ""}
                    {money(entry.amount)}
                  </td>
                  <td>
                    <RemovePaymentButton
                      data={data}
                      entry={entry}
                      act={act}
                      disabled={["completed", "fulfilled"].includes(
                        linked?.status,
                      )}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}

function TaxReport({ data }) {
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const report = taxReport(data, month);
  const metrics = [
    ["Sales before tax", report.netSales],
    ["Customer tax collected", report.customerTax],
    ["Gross receipts", report.grossReceipts],
    ["Purchase tax paid", report.purchaseTax],
  ];
  return (
    <>
      <ReportHeader
        title="Tax summary"
        month={month}
        setMonth={setMonth}
        onExport={() =>
          download(`tax-report-${month}.csv`, [
            ["Metric", "Amount"],
            ...metrics,
            ["Taxable sales", report.taxableSales],
            ["Zero-tax sales", report.zeroTaxSales],
            ["Legacy sales count", report.legacySales],
          ])
        }
      />
      <MetricCards rows={metrics} />
      <section className="panel planning-form">
        <h2>Tax basis</h2>
        <p>
          Taxable sales: <b>{money(report.taxableSales)}</b>
        </p>
        <p>
          Zero-tax sales: <b>{money(report.zeroTaxSales)}</b>
        </p>
        <p>
          Historical sales without a saved tax breakdown:{" "}
          <b>{report.legacySales}</b>
        </p>
        <p className="hint">
          This report summarizes recorded transactions. It does not calculate
          remittances, credits, filing rules, or legal tax obligations.
        </p>
      </section>
    </>
  );
}

function WasteReport({ data }) {
  const [month, setMonth] = useState(localDate().slice(0, 7));
  const report = wasteAnalysis(data, month);
  return (
    <>
      <ReportHeader
        title="Waste analysis"
        month={month}
        setMonth={setMonth}
        onExport={() =>
          download(`waste-${month}.csv`, [
            ["Date", "Item", "Reason", "Quantity", "Unit", "Cost"],
            ...report.rows.map((row) => [
              row.date,
              row.name,
              row.reason,
              row.amount,
              row.unit,
              row.cost,
            ]),
          ])
        }
      />
      <MetricCards
        rows={[
          ["Total waste cost", report.total],
          ["Waste entries", report.rows.length],
        ]}
      />
      <div className="planning-layout">
        <Breakdown title="By reason" rows={report.byReason} />
        <Breakdown title="By item" rows={report.byItem} />
      </div>
    </>
  );
}

function Forecast({ data }) {
  const [start, setStart] = useState(localDate());
  const report = ownerForecast(data, start);
  return (
    <>
      <div className="planning-toolbar">
        <div>
          <h2>Seven-day owner forecast</h2>
          <p>
            Expected orders, cash still due, production cost, and minimum-stock
            purchasing.
          </p>
        </div>
        <label>
          Week starts
          <input
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
      </div>
      <MetricCards
        rows={[
          ["Expected order revenue", report.expectedRevenue],
          ["Already received", report.received],
          ["Still due", report.outstanding],
          ["Planned production cost", report.plannedCost],
          ["Minimum-stock purchases", report.purchaseCash],
          ["Projected margin", report.projectedMargin],
        ]}
      />
      <section className="panel planning-form">
        <h2>
          {report.start} through {report.end}
        </h2>
        {report.orders.map((order) => (
          <div className="legend" key={order.id}>
            <span>
              {order.customer || order.recipeName}
              <small>{order.pickupDate}</small>
            </span>
            <b>{money(order.total)}</b>
          </div>
        ))}
        {!report.orders.length && <p>No open orders in this period.</p>}
        <p className="hint">
          Projected margin excludes unplanned purchases, refunds, taxes due, and
          operating expenses. It is a working forecast, not an accounting
          statement.
        </p>
      </section>
    </>
  );
}

function Security({ config, setConfig, lockNow }) {
  const [pin, setPin] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [minutes, setMinutes] = useState(config?.minutes || 5);
  const [message, setMessage] = useState("");
  const save = async (event) => {
    event.preventDefault();
    if (config && !(await verifyPin(currentPin, config)))
      return setMessage("Current PIN is incorrect.");
    try {
      const next = await createLock(pin, minutes);
      setConfig(next);
      setPin("");
      setCurrentPin("");
      setMessage("PIN lock saved.");
    } catch (e) {
      setMessage(e.message);
    }
  };
  const remove = async () => {
    if (!(await verifyPin(currentPin, config)))
      return setMessage("Current PIN is incorrect.");
    setConfig(null);
    setMessage("PIN lock removed.");
  };
  return (
    <section className="panel planning-form security-panel">
      <h2>Optional local PIN lock</h2>
      <p>
        Protects this device when the bakery computer is unattended. The salted
        PIN hash stays in local browser storage and is not included in workspace
        exports.
      </p>
      <form onSubmit={save}>
        {config && (
          <label>
            Current PIN
            <input
              type="password"
              inputMode="numeric"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value)}
              required
            />
          </label>
        )}
        <label>
          {config ? "New PIN" : "PIN"}
          <input
            type="password"
            inputMode="numeric"
            pattern="[0-9]{4,8}"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            required
          />
        </label>
        <label>
          Lock after inactivity (minutes)
          <input
            type="number"
            min="1"
            max="240"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            required
          />
        </label>
        <button className="primary">
          {config ? "Change PIN lock" : "Enable PIN lock"}
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      {config && (
        <div className="planning-actions">
          <button className="secondary" onClick={lockNow}>
            Lock now
          </button>
          <button className="text-button" onClick={remove}>
            Remove PIN lock
          </button>
        </div>
      )}
    </section>
  );
}

function ReportHeader({ title, month, setMonth, onExport }) {
  return (
    <div className="planning-toolbar">
      <div>
        <h2>{title}</h2>
        <p>Based on locally recorded bakery transactions.</p>
      </div>
      <div className="planning-actions">
        <label>
          Month
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </label>
        <button className="secondary" onClick={onExport}>
          Export CSV
        </button>
      </div>
    </div>
  );
}
function MetricCards({ rows }) {
  return (
    <div className="stats planning-stats">
      {rows.map(([label, value]) => (
        <div className="stat" key={label}>
          <div>{label}</div>
          <strong>
            {typeof value === "number" && !Number.isInteger(value)
              ? money(value)
              : typeof value === "number" &&
                  /cost|revenue|received|due|margin|receipts|sales|tax|purchases/i.test(
                    label,
                  )
                ? money(value)
                : value}
          </strong>
        </div>
      ))}
    </div>
  );
}
function Breakdown({ title, rows }) {
  return (
    <section className="panel planning-form">
      <h2>{title}</h2>
      {rows.map((row) => (
        <div className="legend" key={row.label}>
          <span>
            {row.label}
            <small>
              {row.count} entr{row.count === 1 ? "y" : "ies"}
            </small>
          </span>
          <b>{money(row.cost)}</b>
        </div>
      ))}
      {!rows.length && <p>No waste recorded.</p>}
    </section>
  );
}
