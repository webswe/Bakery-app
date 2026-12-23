import { purchaseTax } from "./taxation.js";
import React, {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  acceptedQuoteIds,
  localDate,
  inventoryForecast,
  productionRecipe,
  productionRecipeSnapshot,
  removeQuote,
  quoteCalculation,
  saveQuote,
  savePlan,
  previewPlan,
  completePlan,
} from "./planning.js";
import { checklistSteps, toggleChecklist } from "./business.js";
import { fullCost } from "./operations.js";
import { normalizePricingPolicy } from "./pricingStrategy.js";
import { money } from "./uiFormatters.js";
import {
  readOptionalStorage,
  readWorkspaceDraft,
  writeOptionalStorage,
} from "./optionalWorkspaceStorage.js";
const qty = (n) => Number(n.toFixed(3));
const nextWeek = () => {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};

export default function PlanningWorkspace({
  data,
  save,
  tab,
  open,
  navigate,
  context = {},
}) {
  const [error, setError] = useState("");
  function act(fn) {
    try {
      const next = fn();
      if (save(next) === false) return false;
      setError("");
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }
  return (
    <div className="planning-workspace">
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {tab === "Inventory dashboard" ? (
        <InventoryDashboard data={data} open={open} initialDay={context.day} />
      ) : tab === "Quotes" ? (
        <QuoteStudio
          data={data}
          act={act}
          navigate={navigate}
          context={context}
        />
      ) : (
        <DailyPlanner
          data={data}
          act={act}
          initialDay={context.day}
          orderId={context.orderId}
          navigate={navigate}
        />
      )}
    </div>
  );
}

function InventoryDashboard({ data, open, initialDay }) {
  const [through, setThrough] = useState(() => initialDay || nextWeek()),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState(
      () =>
        readOptionalStorage(localStorage, "bakery-ledger-inventory-filter") ||
        "all",
    );
  useEffect(() => {
    writeOptionalStorage(
      localStorage,
      "bakery-ledger-inventory-filter",
      filter,
    );
  }, [filter]);
  const deferredSearch = useDeferredValue(search).toLocaleLowerCase();
  const forecast = useMemo(
    () => inventoryForecast(data, through || localDate()),
    [data, through],
  );
  const shortageCount = forecast.items.filter((i) => i.shortage > 1e-9).length;
  const items = forecast.items
    .filter(
      (i) =>
        i.name.toLocaleLowerCase().includes(deferredSearch) &&
        (filter === "all" ||
          (filter === "shortage" ? i.shortage > 1e-9 : i.stock <= 0)),
    )
    .sort(
      (a, b) =>
        Number(b.shortage > 1e-9) - Number(a.shortage > 1e-9) ||
        a.name.localeCompare(b.name),
    );
  const value = forecast.items.reduce(
    (n, i) => n + (i.stock / i.amount) * purchaseTax(i).total,
    0,
  );
  return (
    <>
      <div className="planning-toolbar">
        <div>
          <h2>Production demand & stock coverage</h2>
          <p>
            Combined ingredient and packaging needs from pending production,
            including overdue plans.
          </p>
        </div>
        <label>
          Forecast through
          <input
            type="date"
            value={through}
            onChange={(e) => setThrough(e.target.value)}
            required
          />
        </label>
      </div>
      <div className="stats planning-stats">
        {[
          ["On-hand value", money(value), "At current purchase prices"],
          ["Shortages", shortageCount, "Items to buy for your plan"],
          [
            "Out of stock",
            forecast.items.filter((i) => i.stock <= 0).length,
            "Ingredients and packaging",
          ],
          [
            "Pending production",
            forecast.plans.length,
            "Through selected date",
          ],
        ].map(([title, value, hint]) => (
          <div className="stat" key={title}>
            <div>{title}</div>
            <strong>{value}</strong>
            <small>{hint}</small>
          </div>
        ))}
      </div>
      {forecast.errors.length > 0 && (
        <div className="error" role="alert">
          <b>Forecast incomplete. Fix these plans before relying on totals.</b>
          {forecast.errors.map((e) => (
            <p key={e.id}>{e.message}</p>
          ))}
        </div>
      )}
      <div className="section-top">
        <h2>Inventory forecast</h2>
        <div className="planning-filters">
          <input
            aria-label="Search inventory forecast"
            placeholder="Find an item…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Inventory status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">All items</option>
            <option value="shortage">Shortages</option>
            <option value="empty">Out of stock</option>
          </select>
        </div>
      </div>
      <section className="panel table-scroll">
        <table>
          <thead>
            <tr>
              <th>ITEM</th>
              <th>ON HAND</th>
              <th>PLANNED USE</th>
              <th>AFTER PLAN</th>
              <th>BUY</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td>
                  <b>{i.name}</b>
                  <small>
                    {i.type === "packaging" ? "Packaging" : "Ingredient"}
                    {i.needsPrice ? " · Price needed" : ""}
                  </small>
                </td>
                <td>
                  {qty(i.stock)} {i.unit}
                </td>
                <td>
                  {qty(i.needed)} {i.unit}
                </td>
                <td>
                  <span className={i.shortage > 1e-9 ? "negative" : "positive"}>
                    {qty(i.remaining)} {i.unit}
                  </span>
                  <small>
                    {i.shortageDate
                      ? "Short on " + i.shortageDate
                      : i.stock <= 0
                        ? "Out of stock"
                        : "Covered"}
                  </small>
                </td>
                <td>
                  {i.packages ? (
                    <>
                      <b>{i.packages} package(s)</b>
                      <small>
                        {qty(i.shortage)} {i.unit} short
                      </small>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  <button
                    className="text-button"
                    onClick={() =>
                      open(
                        "item",
                        data.items.find((item) => item.id === i.id),
                      )
                    }
                  >
                    Edit item
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!items.length && (
          <div className="empty">
            <h3>No matching items</h3>
            <p>Add inventory or change your filters.</p>
          </div>
        )}
      </section>
      <p className="accounting-note">
        Forecasts share stock across all pending plans. They do not reserve or
        deduct inventory. Receive purchases in Inventory; complete batches in
        Daily planner. Stock value uses current prices and is an estimate.
      </p>
    </>
  );
}

function RecipeSelect({ data, value, onChange, disabled = false }) {
  return (
    <label>
      Dessert / recipe
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        required
      >
        <option value="">Choose a recipe</option>
        {data.recipes.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name} · {r.yield} portions/batch
          </option>
        ))}
      </select>
    </label>
  );
}
function QuoteStudio({ data, act, navigate, context }) {
  const draftKey = "bakery-ledger-quote-draft-v1";
  const pricingPolicy = normalizePricingPolicy(data.settings);
  const initialCustomer = data.customers?.find(
    (customer) => customer.id === context.customerId,
  );
  const initialRecipe = data.recipes.find(
    (recipe) => recipe.id === context.recipeId,
  );
  const request = {
    ...(initialRecipe && {
      recipeId: initialRecipe.id,
      portions: context.portions || 1,
    }),
    ...(context.day && { requestedPickupDate: context.day }),
    ...(initialCustomer && {
      customer: initialCustomer.name,
      customerId: initialCustomer.id,
    }),
  };
  const empty = () => ({
    recipeId: data.recipes[0]?.id || "",
    portions: 1,
    margin: pricingPolicy.targetMargin,
    extraCost: 0,
    oneOffPurchase: 0,
    oneOffReusable: 0,
    taxRate: data.salesTaxRate ?? 0,
    customer: "",
    customerId: "",
    requestedPickupDate: "",
    notes: "",
    date: localDate(),
  });
  const [storedDraft] = useState(() =>
    readWorkspaceDraft(localStorage, draftKey),
  );
  const [pendingRequest, setPendingRequest] = useState(() =>
    Boolean(
      storedDraft &&
      Object.entries(request).some(
        ([key, value]) => String(storedDraft[key] ?? "") !== String(value),
      ),
    ),
  );
  const [form, setForm] = useState(() => ({
      ...empty(),
      ...(storedDraft || request),
    })),
    [editing, setEditing] = useState(null),
    [notice, setNotice] = useState(""),
    [draftSaved, setDraftSaved] = useState(null),
    [visibleQuotes, setVisibleQuotes] = useState(30);
  const newQuoteDraft = useRef(null);
  const accepted = useMemo(() => acceptedQuoteIds(data.orders), [data.orders]);
  useEffect(() => {
    if (!editing)
      setDraftSaved(
        writeOptionalStorage(localStorage, draftKey, JSON.stringify(form)),
      );
  }, [form, editing]);
  const change = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setNotice("");
  };
  let quote, problem;
  try {
    quote = quoteCalculation(data, form);
  } catch (e) {
    problem = e.message;
  }
  function reset() {
    setForm(newQuoteDraft.current || empty());
    newQuoteDraft.current = null;
    setEditing(null);
  }
  return (
    <>
      <div className="planning-layout">
        <section className="panel planning-form">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">PRICE WITH CONFIDENCE</span>
              <h2>{editing ? "Edit saved quote" : "Quote calculator"}</h2>
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (act(() => saveQuote(data, form, editing))) {
                reset();
                setNotice("Quote saved on this device.");
              }
            }}
          >
            {!editing && draftSaved !== null && (
              <p className="draft-status" role="status">
                {draftSaved
                  ? "Draft autosaved on this device."
                  : "Draft autosave is unavailable. Save the quote before leaving."}
              </p>
            )}
            {pendingRequest && !editing && (
              <div className="conversion-box">
                <p>
                  Your existing draft is open. Starting this quote will replace
                  it.
                </p>
                <p className="hint">
                  {[
                    initialRecipe?.name,
                    context.portions && `${context.portions} portions`,
                    context.day && `pickup ${context.day}`,
                    initialCustomer?.name,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <div className="planning-actions">
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setForm({ ...empty(), ...request });
                      setPendingRequest(false);
                      setNotice("");
                    }}
                  >
                    Start quote for{" "}
                    {initialRecipe?.name ||
                      initialCustomer?.name ||
                      "this request"}
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setPendingRequest(false)}
                  >
                    Keep current draft
                  </button>
                </div>
              </div>
            )}
            <RecipeSelect
              data={data}
              value={form.recipeId}
              onChange={(v) => change("recipeId", v)}
            />
            {!!data.customers?.length && (
              <label>
                Customer book
                <select
                  value={form.customerId || ""}
                  onChange={(event) => {
                    const customer = data.customers.find(
                      (item) => item.id === event.target.value,
                    );
                    setForm((current) => ({
                      ...current,
                      customerId: customer?.id || "",
                      customer: customer?.name || current.customer,
                    }));
                  }}
                >
                  <option value="">New or unlinked customer</option>
                  {data.customers.map((customer) => (
                    <option value={customer.id} key={customer.id}>
                      {customer.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Customer name
              <input
                value={form.customer}
                onChange={(e) =>
                  setForm((current) => ({
                    ...current,
                    customer: e.target.value,
                    customerId:
                      data.customers?.find(
                        (item) => item.id === current.customerId,
                      )?.name === e.target.value
                        ? current.customerId
                        : "",
                  }))
                }
                placeholder="e.g. Emma Rivera"
              />
            </label>
            <div className="form-row">
              <label>
                Requested portions
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={form.portions}
                  onChange={(e) => change("portions", e.target.value)}
                  required
                />
              </label>
              <label>
                Target margin (%)
                <input
                  type="number"
                  min="0"
                  max="99.99"
                  step="any"
                  value={form.margin}
                  onChange={(e) => change("margin", e.target.value)}
                  required
                />
              </label>
            </div>
            <div className="form-row">
              <label>
                Additional order cost ($)
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.extraCost}
                  onChange={(e) => change("extraCost", e.target.value)}
                  required
                />
              </label>
              <label>
                Customer sales tax (%)
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  value={form.taxRate}
                  onChange={(e) => change("taxRate", e.target.value)}
                  required
                />
              </label>
            </div>
            <details open={Number(form.oneOffPurchase) > 0 || undefined}>
              <summary>One-off purchases</summary>
              <p className="hint">
                Enter special supplies bought for this request and what you
                expect to recover through reuse or resale. Include regular
                packaging in the recipe.
              </p>
              <div className="form-row">
                <label>
                  Purchase cost ($)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.oneOffPurchase ?? 0}
                    onChange={(event) =>
                      change("oneOffPurchase", event.target.value || 0)
                    }
                  />
                </label>
                <label>
                  Reusable or resale value ($)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.oneOffReusable ?? 0}
                    onChange={(event) =>
                      change("oneOffReusable", event.target.value || 0)
                    }
                  />
                </label>
              </div>
            </details>
            <div className="form-row">
              <label>
                Quote date
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => change("date", e.target.value)}
                  required
                />
              </label>
              <label>
                Requested pickup (optional)
                <input
                  type="date"
                  value={form.requestedPickupDate || ""}
                  onChange={(e) =>
                    change("requestedPickupDate", e.target.value)
                  }
                />
              </label>
            </div>
            <label>
              Notes
              <textarea
                value={form.notes}
                onChange={(e) => change("notes", e.target.value)}
                placeholder="Delivery, decorations, or special requests"
              />
            </label>
            <p className="hint">
              Costs cover whole batches, labor, electricity, overhead and
              additional order costs. Margin is profit ÷ price before quote tax.
              Extras are costs, not selling fees.
            </p>
            {problem && (
              <p className="error" role="alert">
                {problem}
              </p>
            )}
            <div className="planning-actions">
              <button className="primary" disabled={!quote}>
                Save quote
              </button>
              {editing && (
                <button type="button" className="secondary" onClick={reset}>
                  Cancel edit
                </button>
              )}
            </div>
            {notice && (
              <p className="positive" role="status">
                {notice}
              </p>
            )}
          </form>
        </section>
        <section className="panel quote-preview">
          <span className="pill">LIVE ESTIMATE</span>
          <h2>Quote summary</h2>
          <strong className="quote-total">
            {quote ? money(quote.total) : "—"}
          </strong>
          <p>Customer total, including customer sales tax</p>
          {quote && (
            <dl>
              <dt>Whole batches</dt>
              <dd>{quote.batches}</dd>
              <dt>Portions produced / requested</dt>
              <dd>
                {quote.producedPortions} / {quote.portions}
              </dd>
              <dt>Full production + extra cost</dt>
              <dd>{money(quote.baseCost ?? quote.cost)}</dd>
              {quote.wastePercent > 0 && (
                <>
                  <dt>Contingency ({quote.wastePercent}%)</dt>
                  <dd>
                    {money(
                      quote.cost - quote.baseCost - (quote.oneOffRecovery || 0),
                    )}
                  </dd>
                </>
              )}
              {quote.oneOffRecovery > 0 && (
                <>
                  <dt>One-off purchase to recover</dt>
                  <dd>{money(quote.oneOffRecovery)}</dd>
                </>
              )}
              {quote.processingFee > 0 && (
                <>
                  <dt>Estimated processing fee</dt>
                  <dd>{money(quote.processingFee)}</dd>
                </>
              )}
              <dt>Quote before tax</dt>
              <dd>{money(quote.subtotal)}</dd>
              <dt>Before-tax price / requested portion</dt>
              <dd>{money(quote.unitPrice)}</dd>
              <dt>Customer sales tax</dt>
              <dd>{money(quote.tax)}</dd>
              <dt>Estimated profit</dt>
              <dd>{money(quote.profit)}</dd>
              <dt>Estimated margin</dt>
              <dd>{Number(quote.margin || 0).toFixed(1)}%</dd>
            </dl>
          )}
          <button
            className="text-button"
            type="button"
            onClick={() => navigate("Pricing desk")}
          >
            Review pricing assumptions
          </button>
          <p className="hint">
            Saving captures this estimate. Later price changes do not rewrite
            saved quotes. Editing and saving recalculates with current costs.
            Quotes do not change stock or sales.
          </p>
        </section>
      </div>
      <div className="section-top">
        <h2>
          Saved quotes <span className="pill">{data.quotes.length}</span>
        </h2>
      </div>
      <div className="recipe-grid">
        {[...data.quotes]
          .reverse()
          .slice(0, visibleQuotes)
          .map((q) => (
            <section className="panel saved-quote" key={q.id}>
              <span className="pill">{q.quoteNumber || q.date}</span>
              {accepted.has(q.id) && <span className="pill">Accepted</span>}
              <h3>{q.customer || "Untitled customer"}</h3>
              <p>
                {q.snapshot.recipeName} · {q.snapshot.portions} portions
              </p>
              {q.requestedPickupDate && (
                <p>Requested pickup {q.requestedPickupDate}</p>
              )}
              <strong>{money(q.snapshot.total)}</strong>
              <p>{q.notes}</p>
              <small>
                Saved cost {money(q.snapshot.cost)} · {q.snapshot.batches}{" "}
                batch(es)
              </small>
              <div className="planning-actions">
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    const order = data.orders.find(
                      (order) =>
                        order.quoteId === q.id && order.status !== "cancelled",
                    );
                    navigate(
                      "Orders",
                      order ? { orderId: order.id } : { quoteId: q.id },
                    );
                  }}
                >
                  {accepted.has(q.id) ? "View order" : "Create order"}
                </button>
                <button
                  className="secondary"
                  disabled={accepted.has(q.id)}
                  onClick={() => {
                    if (!editing) newQuoteDraft.current = form;
                    setForm({ ...q });
                    setEditing(q.id);
                    setNotice("");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  Edit & recalculate
                </button>
                <button
                  className="secondary"
                  onClick={() => navigate("Documents", { quoteId: q.id })}
                >
                  Print quote
                </button>
                <button
                  className="text-button"
                  disabled={accepted.has(q.id)}
                  onClick={() => {
                    if (confirm("Delete this saved quote?")) {
                      if (
                        act(() => removeQuote(data, q.id)) &&
                        editing === q.id
                      )
                        reset();
                    }
                  }}
                >
                  Delete
                </button>
              </div>
            </section>
          ))}
      </div>
      {data.quotes.length > visibleQuotes && (
        <button
          className="secondary load-more"
          onClick={() => setVisibleQuotes((count) => count + 30)}
        >
          Show older quotes
        </button>
      )}
      {!data.quotes.length && (
        <div className="panel empty">
          <h3>Your next order starts here</h3>
          <p>Calculate a price and save the quote for later.</p>
        </div>
      )}
    </>
  );
}

function DailyPlanner({ data, act, initialDay, orderId, navigate }) {
  const [day, setDay] = useState(() => initialDay || localDate()),
    [editing, setEditing] = useState(null),
    [editDay, setEditDay] = useState(""),
    [scheduleStatus, setScheduleStatus] = useState(""),
    [overdueLimit, setOverdueLimit] = useState(6),
    [recipeId, setRecipeId] = useState(data.recipes[0]?.id || ""),
    [batches, setBatches] = useState(1),
    [notes, setNotes] = useState(""),
    [editNotice, setEditNotice] = useState(""),
    [showAdd, setShowAdd] = useState(false);
  const editorRef = useRef(null);
  const today = localDate();
  const overdue = useMemo(
    () =>
      data.productionPlans
        .filter(
          (plan) =>
            plan.status === "planned" && plan.date < today && plan.date !== day,
        )
        .sort((a, b) => a.date.localeCompare(b.date)),
    [data.productionPlans, day, today],
  );
  const editingTask =
    editing && data.productionPlans.find((plan) => plan.id === editing);
  const linkedOrder =
    editingTask?.orderId &&
    data.orders.find((order) => order.id === editingTask.orderId);
  const targetDay = editing ? editDay : day;
  const plans = data.productionPlans.filter((p) => p.date === day);
  const editorOpen = Boolean(editing) || showAdd || !plans.length;
  const draftPreview = useMemo(() => {
    if (
      !editorOpen ||
      !targetDay ||
      !recipeId ||
      !Number.isSafeInteger(Number(batches)) ||
      !(Number(batches) > 0)
    )
      return null;
    try {
      return previewPlan(data, { date: targetDay, recipeId, batches }, editing);
    } catch (error) {
      return { error: error.message };
    }
  }, [editorOpen, targetDay, recipeId, batches, data, editing]);
  const linkedTasks = orderId
    ? plans.filter((plan) => plan.orderId === orderId)
    : [];
  const orderedTasks = linkedTasks.length
    ? [...linkedTasks, ...plans.filter((plan) => plan.orderId !== orderId)]
    : plans;
  const pending = plans.filter((p) => p.status === "planned");
  const forecast = useMemo(
    () => inventoryForecast(data, day || today),
    [data, day, today],
  );
  const shortages = forecast.items.filter((i) => i.shortage > 1e-9);
  const recipeFor = (plan) => productionRecipe(plan, data.recipes);
  const portions = pending.reduce(
    (sum, plan) => sum + (recipeFor(plan)?.yield || 0) * plan.batches,
    0,
  );
  function reset() {
    setEditing(null);
    setEditDay("");
    setBatches(1);
    setNotes("");
    setEditNotice("");
    setShowAdd(false);
  }
  function editPlan(plan) {
    const order =
      plan.orderId && data.orders.find((entry) => entry.id === plan.orderId);
    setEditing(plan.id);
    setEditDay(plan.date);
    setScheduleStatus("");
    setShowAdd(true);
    setRecipeId(order?.recipeId || plan.recipeId);
    setBatches(plan.batches);
    setNotes(plan.notes || "");
    setEditNotice(
      `Editing ${plan.recipeName || "production task"}. Change the details, then select Save task.`,
    );
    requestAnimationFrame(() =>
      editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }
  return (
    <>
      <div className="planning-toolbar">
        <div>
          <h2>Daily production</h2>
          <p>
            Plan whole batches, review shared ingredients, then record completed
            production.
          </p>
        </div>
        <label>
          Production date
          <input
            type="date"
            value={day}
            onChange={(e) => {
              setDay(e.target.value);
              setScheduleStatus("");
              reset();
            }}
            required
          />
        </label>
      </div>
      {scheduleStatus && (
        <p className="positive" role="status">
          {scheduleStatus}
        </p>
      )}
      {overdue.length > 0 && (
        <details
          className="panel planning-form"
          open={day === today || undefined}
        >
          <summary>Overdue production ({overdue.length} tasks)</summary>
          <p className="hint">
            Review unfinished tasks from earlier dates. You can move a task
            without creating a duplicate.
          </p>
          {overdue.slice(0, overdueLimit).map((plan) => (
            <div className="legend" key={plan.id}>
              <span>
                <b>
                  {recipeFor(plan)?.name ||
                    plan.recipeName ||
                    "Production task"}
                </b>
                <small>
                  {plan.date} · {plan.batches} batch(es)
                </small>
              </span>
              <button className="secondary" onClick={() => editPlan(plan)}>
                Edit task
              </button>
            </div>
          ))}
          {overdue.length > overdueLimit && (
            <button
              className="text-button"
              onClick={() => setOverdueLimit((limit) => limit + 6)}
            >
              Show more overdue tasks
            </button>
          )}
        </details>
      )}
      <div className="stats planning-stats">
        {[
          ["Pending batches", pending.reduce((n, p) => n + p.batches, 0)],
          ["Planned portions", portions],
          [
            "Completed tasks",
            plans.filter((p) => p.status === "completed").length,
          ],
          ["Items short through this day", shortages.length],
        ].map(([label, n]) => (
          <div className="stat" key={label}>
            <div>{label}</div>
            <strong>{n}</strong>
          </div>
        ))}
      </div>
      <div className="planning-layout">
        <details
          className="panel planning-form production-editor"
          ref={editorRef}
          tabIndex={-1}
          open={editorOpen}
          onToggle={(event) => {
            if (!editing) setShowAdd(event.currentTarget.open);
          }}
        >
          <summary>
            {editing ? "Edit production task" : "Add a dessert batch"}
          </summary>
          <h2>
            {editing ? "Edit production task" : "Add a dessert to the day"}
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (
                act(() =>
                  savePlan(
                    data,
                    { date: targetDay, recipeId, batches: +batches, notes },
                    editing,
                  ),
                )
              ) {
                if (editing && targetDay !== editingTask?.date)
                  setScheduleStatus(`Production task moved to ${targetDay}.`);
                if (targetDay !== day) setDay(targetDay);
                reset();
              }
            }}
          >
            {editNotice && (
              <p className="draft-status" role="status">
                {editNotice}
              </p>
            )}
            {editing && (
              <label>
                Task date
                <input
                  type="date"
                  value={editDay}
                  required
                  onChange={(event) => setEditDay(event.target.value)}
                />
              </label>
            )}
            <RecipeSelect
              data={data}
              value={recipeId}
              onChange={setRecipeId}
              disabled={Boolean(linkedOrder?.recipeId)}
            />
            {linkedOrder?.recipeId && (
              <p className="hint">
                This task uses the linked order’s recipe. Its customer pickup
                stays on {linkedOrder.pickupDate}.
              </p>
            )}
            <label>
              Whole batches
              <input
                type="number"
                min="1"
                step="1"
                value={batches}
                onChange={(e) => setBatches(e.target.value)}
                required
              />
            </label>
            {draftPreview && (
              <div className="production-preview" role="status">
                {draftPreview.error ? (
                  <p className="error">{draftPreview.error}</p>
                ) : (
                  <>
                    <strong>{draftPreview.portions} portions</strong>
                    <p>
                      {draftPreview.incomplete
                        ? `Stock forecast incomplete through ${targetDay}.`
                        : draftPreview.shortages.length === 0
                          ? `Stock covers pending tasks through ${targetDay}.`
                          : `${draftPreview.shortages.length} items short through ${targetDay}.`}
                    </p>
                    {draftPreview.shortages.length > 0 && (
                      <ul>
                        {draftPreview.shortages.slice(0, 4).map((item) => (
                          <li key={item.id}>
                            {item.name} · {qty(item.shortage)} {item.unit} short
                          </li>
                        ))}
                        {draftPreview.shortages.length > 4 && (
                          <li>
                            {draftPreview.shortages.length - 4} more items
                          </li>
                        )}
                      </ul>
                    )}
                  </>
                )}
              </div>
            )}
            <label>
              Kitchen notes
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Chill overnight; decorate before pickup"
              />
            </label>
            <div className="planning-actions">
              <button className="primary" disabled={!targetDay || !recipeId}>
                {editing ? "Save task" : "Add to plan"}
              </button>
              {editing && (
                <button className="secondary" type="button" onClick={reset}>
                  Cancel edit
                </button>
              )}
            </div>
          </form>
        </details>
        <details
          className="panel planning-form production-coverage"
          key={day}
          open={shortages.length > 0 || forecast.errors.length > 0}
        >
          <summary>Shopping coverage</summary>
          <p className="hint">
            Includes every pending task through {day}, including earlier dates.
            Completing a task consumes stock immediately.
          </p>
          {forecast.errors.map((e) => (
            <p className="error" role="alert" key={e.id}>
              {e.message}
            </p>
          ))}
          {shortages.map((i) => (
            <div className="legend" key={i.id}>
              <span>
                {i.name}
                <small>Short from {i.shortageDate}</small>
              </span>
              <b>
                {i.packages} package(s)
                <small>
                  {qty(i.shortage)} {i.unit} needed
                </small>
              </b>
            </div>
          ))}
          {!shortages.length && !forecast.errors.length && (
            <p className="positive">
              All pending ingredient and packaging needs are covered through
              this day.
            </p>
          )}
        </details>
      </div>
      <div className="planning-actions">
        <button
          className="secondary"
          onClick={() => navigate("Shopping list", { day: day || localDate() })}
        >
          Shopping list through this date
        </button>
        <button
          className="secondary"
          onClick={() =>
            navigate("Inventory dashboard", { day: day || localDate() })
          }
        >
          Review stock forecast
        </button>
        <button
          className="secondary"
          onClick={() => navigate("Prep sheets", { day: day || localDate() })}
        >
          Prep sheets for this date
        </button>
        {orderId && (
          <button
            className="text-button"
            onClick={() => navigate("Orders", { orderId })}
          >
            Back to order
          </button>
        )}
      </div>
      <div className="section-top">
        <h2>Production for {day}</h2>
        <span className="pill">{plans.length} TASKS</span>
      </div>
      <div className="recipe-grid">
        {orderedTasks.map((p) => {
          const r = recipeFor(p);
          let cost;
          try {
            cost =
              (productionRecipeSnapshot(p)?.batchCost ??
                fullCost(r, data.items, data.settings)) * p.batches;
          } catch {}
          return (
            <section
              className={
                "panel production-task " +
                (p.status === "completed" ? "completed-task" : "")
              }
              key={p.id}
            >
              <span className="pill">
                {p.status === "completed" ? "COMPLETED" : "PLANNED"}
              </span>
              {orderId && p.orderId === orderId && (
                <span className="pill">Selected order</span>
              )}
              <h3>{r?.name || p.recipeName || "Missing recipe"}</h3>
              <p>
                {p.batches} batch(es) ·{" "}
                {p.status === "completed"
                  ? p.producedPortions
                  : r
                    ? p.batches * r.yield
                    : "—"}{" "}
                portions
              </p>
              <p>{p.notes}</p>
              {p.status === "planned" ? (
                <>
                  <small>
                    {cost === undefined
                      ? "Fix recipe conversions to calculate cost"
                      : "Estimated production cost " + money(cost)}
                  </small>
                  <details className="production-checklist">
                    <summary>
                      Kitchen checklist ·{" "}
                      {
                        checklistSteps.filter((step) => p.checklist?.[step])
                          .length
                      }
                      /{checklistSteps.length}
                    </summary>
                    <div>
                      {checklistSteps.map((step) => (
                        <label key={step}>
                          <input
                            type="checkbox"
                            checked={!!p.checklist?.[step]}
                            onChange={() =>
                              act(() => toggleChecklist(data, p.id, step))
                            }
                          />
                          {step}
                        </label>
                      ))}
                    </div>
                  </details>
                  <div className="planning-actions">
                    <button
                      className="primary"
                      onClick={() => {
                        if (
                          confirm(
                            `Record these completed batches for ${p.date}? This consumes ingredients and adds finished product stock.`,
                          )
                        )
                          act(() => completePlan(data, p.id));
                      }}
                    >
                      Complete production
                    </button>
                    <button className="secondary" onClick={() => editPlan(p)}>
                      Edit
                    </button>
                    <button
                      className="text-button"
                      onClick={() => {
                        if (confirm("Remove this pending task?")) {
                          if (
                            act(() => ({
                              ...data,
                              productionPlans: data.productionPlans.filter(
                                (x) => x.id !== p.id,
                              ),
                            })) &&
                            editing === p.id
                          )
                            reset();
                        }
                      }}
                    >
                      Remove
                    </button>
                  </div>
                </>
              ) : (
                <p className="positive">
                  Stock updated · {p.completedAt?.slice(0, 10)}
                </p>
              )}
            </section>
          );
        })}
      </div>
      {!plans.length && (
        <div className="panel empty">
          <h3>No production planned</h3>
          <p>Add a batch for this date.</p>
        </div>
      )}
    </>
  );
}
