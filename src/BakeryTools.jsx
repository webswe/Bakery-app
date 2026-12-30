import React, { useMemo, useState } from "react";
import {
  shoppingList,
  stockAlerts,
  recordWaste,
  scaleRecipe,
} from "./business.js";
import { localDate } from "./planning.js";
import { readBackups, unreadableWorkspaceKey } from "./backupStorage.js";
import {
  readOptionalStorage,
  writeOptionalStorage,
} from "./optionalWorkspaceStorage.js";
import OrderQueueWorkspace from "./OrderQueueWorkspace.jsx";
import PrintAction from "./PrintAction.jsx";
import {
  removePurchaseOrder,
  removeScalingPreset,
  savePurchaseOrder,
  saveScalingPreset,
  setPurchaseOrderItemChecked,
} from "./ownerFeatures.js";
import { downloadBlob, money } from "./uiFormatters.js";
const qty = (n) => Number(n.toFixed(3));
export default function BakeryTools({
  data,
  save,
  page,
  open,
  navigate,
  context = {},
  restore,
}) {
  const [error, setError] = useState("");
  function act(fn, restoring = false) {
    try {
      if (save(fn(), restoring) === false) return false;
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
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {page === "Orders" ? (
        <OrderQueueWorkspace
          data={data}
          act={act}
          navigate={navigate}
          context={context}
        />
      ) : page === "Shopping list" ? (
        <Shopping
          data={data}
          act={act}
          navigate={navigate}
          initialDay={context.day}
          purchaseOrderId={context.purchaseOrderId}
        />
      ) : page === "Waste & expiry" ? (
        <Waste data={data} act={act} open={open} />
      ) : page === "Recipe scaling" ? (
        <Scaling data={data} act={act} />
      ) : (
        <Backups data={data} act={act} restore={restore} />
      )}
    </div>
  );
}
function Shopping({ data, act, navigate, initialDay, purchaseOrderId }) {
  const [day, setDay] = useState(() => initialDay || localDate()),
    [checked, setChecked] = useState({}),
    [includeMinimum, setIncludeMinimum] = useState(
      () =>
        readOptionalStorage(localStorage, "bakery-ledger-shop-minimum") !==
        "false",
    );
  const savedOrder = (data.purchaseOrders || []).find(
    (order) => order.id === purchaseOrderId,
  );
  const through = savedOrder?.throughDate || day || localDate();
  const list = useMemo(
    () =>
      savedOrder
        ? { rows: savedOrder.rows, errors: savedOrder.forecastErrors || [] }
        : shoppingList(data, through, { includeMinimum }),
    [data, through, includeMinimum, savedOrder],
  );
  const checkedIds = new Set(
    savedOrder
      ? savedOrder.checkedItemIds
      : Object.keys(checked).filter((id) => checked[id]),
  );
  const checkedCount = list.rows.filter((item) =>
    checkedIds.has(item.id),
  ).length;
  const suppliers = [...new Set(list.rows.map((i) => i.supplier))].sort();
  const estimatedTotal = list.rows.reduce(
    (sum, item) => sum + (item.estimate || 0),
    0,
  );
  const unpricedCount = list.rows.filter(
    (item) => item.estimate == null,
  ).length;
  const profile = data.businessProfile || {};
  function saveList() {
    let order;
    if (
      act(() => {
        const next = savePurchaseOrder(data, through, list.rows, {
          checkedItemIds: [...checkedIds],
          forecastErrors: list.errors,
        });
        order = next.purchaseOrders.at(-1);
        return next;
      })
    )
      navigate("Shopping list", { purchaseOrderId: order.id });
  }
  function checkItem(id, isChecked) {
    if (savedOrder) {
      act(() =>
        setPurchaseOrderItemChecked(data, savedOrder.id, id, isChecked),
      );
    } else {
      setChecked((previous) => ({ ...previous, [id]: isChecked }));
    }
  }
  const csv = () => {
    const cell = (v) => '"' + String(v).replaceAll('"', '""') + '"';
    downloadBlob(
      `${savedOrder ? "bakery-purchase-order" : "bakery-shopping"}-${through}.csv`,
      [
        ["Supplier", "Item", "Packages", "Quantity", "Unit", "Estimated cost"],
        ...list.rows.map((i) => [
          i.supplier,
          i.name,
          i.packages,
          i.buyQuantity,
          i.unit,
          i.estimate ?? "Price needed",
        ]),
      ]
        .map((r) => r.map(cell).join(","))
        .join("\r\n"),
      "text/csv",
    );
  };
  if (purchaseOrderId && !savedOrder)
    return (
      <section className="panel empty">
        <h2>Saved purchase order unavailable</h2>
        <button
          className="secondary"
          onClick={() => navigate("Purchase orders")}
        >
          View purchase orders
        </button>
      </section>
    );
  return (
    <div className="shopping-workspace">
      <div className="planning-toolbar no-print">
        {savedOrder ? (
          <div>
            <h2>Saved purchase order</h2>
            <p>Plan through {through}</p>
          </div>
        ) : (
          <>
            <label>
              Shopping through
              <input
                type="date"
                required
                value={day}
                onChange={(event) => {
                  setDay(event.target.value);
                  setChecked({});
                }}
              />
            </label>
            <label>
              Purchases to include
              <select
                value={includeMinimum ? "stock" : "production"}
                onChange={(event) => {
                  const next = event.target.value === "stock";
                  setIncludeMinimum(next);
                  setChecked({});
                  writeOptionalStorage(
                    localStorage,
                    "bakery-ledger-shop-minimum",
                    String(next),
                  );
                }}
              >
                <option value="stock">Production and minimum stock</option>
                <option value="production">Production only</option>
              </select>
            </label>
          </>
        )}
      </div>
      <header className="shopping-print-header print-only">
        <div>
          <span className="shopping-print-brand">
            {profile.name || "My Bakery"}
          </span>
          <h1>
            {savedOrder ? "Supplier Purchase Order" : "Supplier Shopping List"}
          </h1>
          <p>{[profile.address, profile.phone].filter(Boolean).join(" · ")}</p>
        </div>
        <dl>
          <dt>Plan through</dt>
          <dd>{through}</dd>
          <dt>Printed</dt>
          <dd>{localDate()}</dd>
        </dl>
      </header>
      {list.errors.map((e) => (
        <p className="error shopping-warning" key={e.id}>
          Incomplete forecast: {e.message}
        </p>
      ))}
      <div className="planning-actions no-print">
        {savedOrder ? (
          <>
            <button
              className="secondary"
              onClick={() => navigate("Purchase orders")}
            >
              Purchase orders
            </button>
            <button
              className="secondary"
              onClick={() => navigate("Shopping list", { day: through })}
            >
              Current shopping list
            </button>
          </>
        ) : (
          <button
            className="primary"
            disabled={!day || !list.rows.length}
            onClick={saveList}
          >
            Save purchase order
          </button>
        )}
        <button className="secondary" onClick={csv}>
          Export CSV
        </button>
        <PrintAction className="secondary">Preview list</PrintAction>
      </div>
      {!!list.rows.length && (
        <p className="shopping-check-status no-print" role="status">
          {checkedCount} of {list.rows.length} checked
        </p>
      )}
      <section className="shopping-summary">
        <div>
          <span>Suppliers</span>
          <b>{suppliers.length}</b>
        </div>
        <div>
          <span>Items</span>
          <b>{list.rows.length}</b>
        </div>
        <div>
          <span>{unpricedCount ? "Priced subtotal" : "Estimated total"}</span>
          <b>{money(estimatedTotal)}</b>
        </div>
        <div>
          <span>Prices needed</span>
          <b>{unpricedCount}</b>
        </div>
      </section>
      {suppliers.map((s) => (
        <section className="panel planning-form shopping-supplier" key={s}>
          <header>
            <h2>{s}</h2>
            <span>
              {list.rows.filter((item) => item.supplier === s).length} item(s)
            </span>
          </header>
          <div className="shopping-column-headings print-only">
            <span>ITEM</span>
            <span>PACKAGES</span>
            <span>BUY QUANTITY</span>
            <span>ESTIMATE</span>
          </div>
          {list.rows
            .filter((i) => i.supplier === s)
            .map((i) => (
              <div className="shopping-row" key={i.id}>
                <label className="shopping-check">
                  <input
                    type="checkbox"
                    checked={checkedIds.has(i.id)}
                    onChange={(event) => checkItem(i.id, event.target.checked)}
                  />
                  <span>
                    {i.name}
                    <small className="no-print">
                      {i.packages} {i.packages === 1 ? "package" : "packages"} ·{" "}
                      {qty(i.buyQuantity)} {i.unit}
                    </small>
                    {!savedOrder && (
                      <small className="no-print">
                        {[
                          i.shortage > 1e-9 &&
                            `${qty(i.shortage)} ${i.unit} for production`,
                          i.minimumStockNeed > 1e-9 &&
                            `${qty(i.minimumStockNeed)} ${i.unit} to reach minimum stock`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    )}
                  </span>
                </label>
                <span className="shopping-packages">{i.packages}</span>
                <span className="shopping-quantity">
                  {qty(i.buyQuantity)} {i.unit}
                </span>
                <b>{i.estimate == null ? "Price needed" : money(i.estimate)}</b>
              </div>
            ))}
        </section>
      ))}
      {!list.rows.length && (
        <p className="panel empty">
          {list.errors.length
            ? "Resolve the forecast errors to check remaining purchases."
            : includeMinimum
              ? "Stock covers production and minimum levels through this date."
              : "Stock covers production through this date."}
        </p>
      )}
      {!!list.rows.length && (
        <footer className="shopping-print-footer print-only">
          <div>
            <b>Purchase notes</b>
            <span />
          </div>
          <div>
            <b>Substitutions / unavailable items</b>
            <span />
          </div>
          <p>
            After shopping, receive each package in Bakery Ledger with its
            actual supplier price and expiry date.
          </p>
        </footer>
      )}
      {!savedOrder && !!data.purchaseOrders.length && (
        <section className="panel planning-form no-print">
          <h2>Saved supplier orders</h2>
          <p>
            Keep a dated copy of what you planned to buy for price and vendor
            reference.
          </p>
          {[...data.purchaseOrders]
            .reverse()
            .slice(0, 12)
            .map((order) => (
              <div className="legend" key={order.id}>
                <span>
                  <b>Plan through {order.throughDate}</b>
                  <small>
                    {order.rows.length} item(s) ·{" "}
                    {[...new Set(order.rows.map((row) => row.supplier))].join(
                      ", ",
                    )}
                  </small>
                </span>
                <span>
                  <b>{money(order.estimatedTotal)}</b>
                  <button
                    className="text-button"
                    onClick={() =>
                      navigate("Shopping list", { purchaseOrderId: order.id })
                    }
                  >
                    Open list
                  </button>
                  <button
                    className="text-button"
                    onClick={() => {
                      if (confirm("Delete this saved supplier order?"))
                        act(() => removePurchaseOrder(data, order.id));
                    }}
                  >
                    Delete
                  </button>
                </span>
              </div>
            ))}
        </section>
      )}
    </div>
  );
}
function Waste({ data, act, open }) {
  const [kind, setKind] = useState("ingredient"),
    [id, setId] = useState(""),
    [amount, setAmount] = useState(""),
    [day, setDay] = useState(localDate),
    [reason, setReason] = useState("Spoilage");
  const alerts = stockAlerts(data),
    items = kind === "ingredient" ? data.items : data.recipes;
  return (
    <>
      <section className="panel planning-form">
        <h2>Low stock & expiry alerts</h2>
        <p>
          Set supplier, minimum stock and expiry in each item's details. Expiry
          is for current stock, not individual lots.
        </p>
        {alerts.map((i) => (
          <div className="legend" key={i.id}>
            <span>
              {i.name}
              <small>
                {qty(i.stock || 0)} {i.unit} on hand · minimum {i.minStock || 0}
                {i.expiryDate ? " · expires " + i.expiryDate : ""}
              </small>
            </span>
            <button className="secondary" onClick={() => open("item", i)}>
              Edit stock settings
            </button>
          </div>
        ))}
        {!alerts.length && (
          <p className="positive">No low-stock or expired-stock alerts.</p>
        )}
        <h3>Upcoming expiry</h3>
        {data.items
          .filter(
            (i) => i.stock > 0 && i.expiryDate && i.expiryDate > localDate(),
          )
          .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
          .map((i) => (
            <p key={i.id}>
              {i.name} · {i.expiryDate}
            </p>
          ))}
      </section>
      <section className="panel planning-form">
        <h2>Record spoilage or unsold desserts</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (
              act(() =>
                recordWaste(data, {
                  kind,
                  itemId: id,
                  amount,
                  date: day,
                  reason,
                }),
              )
            )
              setAmount("");
          }}
        >
          <label>
            Waste type
            <select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setId("");
              }}
            >
              <option value="ingredient">Ingredient / packaging</option>
              <option value="product">Finished dessert</option>
            </select>
          </label>
          <label>
            Stock item
            <select required value={id} onChange={(e) => setId(e.target.value)}>
              <option value="">Choose stock</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ·{" "}
                  {kind === "ingredient"
                    ? (i.stock || 0) + " " + i.unit
                    : (data.products[i.id]?.quantity || 0) + " portions"}
                </option>
              ))}
            </select>
          </label>
          <div className="form-row">
            <label>
              Waste quantity
              <input
                required
                type="number"
                min="0.001"
                step={kind === "product" ? "1" : "any"}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label>
              Waste date
              <input
                required
                type="date"
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
            </label>
          </div>
          <label>
            Reason
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <p className="hint">
            Deducts stock and records its cost as a waste expense. Ingredient
            cost uses current purchase prices; desserts use captured average
            production cost. Historical waste is retained.
          </p>
          <button className="primary">Record waste</button>
        </form>
      </section>
      <section className="panel planning-form">
        <h2>
          Waste history · {money(data.waste.reduce((n, w) => n + w.cost, 0))}
        </h2>
        {[...data.waste].reverse().map((w) => (
          <div className="legend" key={w.id}>
            <span>
              {w.name}
              <small>
                {w.date} · {w.amount} {w.unit} · {w.reason}
              </small>
            </span>
            <b>{money(w.cost)}</b>
          </div>
        ))}
      </section>
    </>
  );
}
function Scaling({ data, act }) {
  const [id, setId] = useState(data.recipes[0]?.id || ""),
    [target, setTarget] = useState(12),
    [presetName, setPresetName] = useState("");
  let scaled, error;
  try {
    scaled = scaleRecipe(data, id, target);
  } catch (e) {
    error = e.message;
  }
  return (
    <section className="panel planning-form">
      <h2>Scale a recipe to your portions</h2>
      <p>
        This is an exact proportional preview, including packaging, labor and
        allocated overhead. Round indivisible eggs or packaging as needed and
        verify baking time. Saved recipes and stock stay unchanged.
      </p>
      <label>
        Recipe to scale
        <select value={id} onChange={(e) => setId(e.target.value)}>
          {data.recipes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} · {r.yield} portions
            </option>
          ))}
        </select>
      </label>
      <label>
        Target portions
        <input
          type="number"
          min="1"
          step="1"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        />
      </label>
      <div className="scaling-presets" aria-label="Scaling presets">
        {[
          {
            id: "half",
            name: "Half batch",
            portions: Math.max(
              1,
              Math.ceil(
                (data.recipes.find((recipe) => recipe.id === id)?.yield || 1) /
                  2,
              ),
            ),
          },
          {
            id: "one",
            name: "1 batch",
            portions:
              data.recipes.find((recipe) => recipe.id === id)?.yield || 1,
          },
          {
            id: "two",
            name: "2 batches",
            portions:
              (data.recipes.find((recipe) => recipe.id === id)?.yield || 1) * 2,
          },
          ...(data.scalingPresets || []),
        ].map((preset) => (
          <span className="preset-chip" key={preset.id}>
            <button type="button" onClick={() => setTarget(preset.portions)}>
              {preset.name} · {preset.portions}
            </button>
            {!["half", "one", "two"].includes(preset.id) && (
              <button
                type="button"
                aria-label={`Delete ${preset.name} preset`}
                onClick={() => act(() => removeScalingPreset(data, preset.id))}
              >
                ×
              </button>
            )}
          </span>
        ))}
      </div>
      <form
        className="inline-preset-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (
            act(() =>
              saveScalingPreset(data, { name: presetName, portions: target }),
            )
          )
            setPresetName("");
        }}
      >
        <label>
          Save current target as a preset
          <input
            value={presetName}
            onChange={(event) => setPresetName(event.target.value)}
            placeholder="Market day"
          />
        </label>
        <button className="secondary">Save preset</button>
      </form>
      {error ? (
        <p className="error">{error}</p>
      ) : (
        <>
          <h3>
            {scaled.factor.toFixed(3)} × recipe · estimated cost{" "}
            {money(scaled.cost)}
          </h3>
          {scaled.lines.map((l, n) => (
            <div className="legend" key={n}>
              <span>{data.items.find((i) => i.id === l.itemId)?.name}</span>
              <b>
                {qty(l.amount)} {l.unit}
              </b>
            </div>
          ))}
          <p>
            Labor {qty(scaled.laborMinutes)} min · Electricity{" "}
            {qty(scaled.electricityKwh)} kWh · Other overhead{" "}
            {money(scaled.overheadPerBatch)}
          </p>
          <PrintAction>Preview scaled recipe</PrintAction>
        </>
      )}
    </section>
  );
}
function Backups({ data, act, restore }) {
  let history = [],
    problem;
  try {
    history = readBackups(localStorage);
  } catch (e) {
    problem = e.message;
  }
  const recoveredRaw = readOptionalStorage(
    localStorage,
    unreadableWorkspaceKey,
  );
  return (
    <section className="panel planning-form">
      <h2>Automatic daily backups</h2>
      <p>
        Before the first save each day, the app keeps the prior saved workspace.
        Up to 14 dated snapshots stay on this device. Restoring also keeps the
        workspace from just before the restore. Download a JSON copy for an
        independent backup.
      </p>
      <button
        className="primary"
        onClick={() =>
          downloadBlob(
            "bakery-ledger-" + localDate() + ".json",
            JSON.stringify(data, null, 2),
          )
        }
      >
        Download current workspace
      </button>
      <label className="restore-file">
        Restore a JSON backup
        <input type="file" accept="application/json" onChange={restore} />
        <small>
          Choose a downloaded workspace. You will confirm before replacing
          current records.
        </small>
      </label>
      {problem && <p className="error">{problem}</p>}
      {recoveredRaw !== null && (
        <button
          className="secondary"
          onClick={() =>
            downloadBlob(
              "bakery-ledger-original-unreadable.txt",
              recoveredRaw,
              "text/plain",
            )
          }
        >
          Download preserved unreadable data
        </button>
      )}
      {[...history].reverse().map((b) => (
        <div
          className="legend"
          key={b.beforeRestore ? "before-restore" : `${b.day}:${b.savedAt}`}
        >
          <span>
            {b.beforeRestore
              ? "Before the last restore"
              : `Before changes on ${b.day}`}
            <small>{b.savedAt}</small>
          </span>
          <div className="planning-actions">
            <button
              className="secondary"
              onClick={() =>
                downloadBlob(
                  b.beforeRestore
                    ? "bakery-ledger-before-restore.json"
                    : `bakery-ledger-backup-${b.day}.json`,
                  JSON.stringify(b.data, null, 2),
                )
              }
            >
              Download snapshot
            </button>
            <button
              className="secondary"
              onClick={() => {
                if (
                  confirm(
                    "Restore this snapshot? The app will keep a copy of the current workspace before replacing it.",
                  )
                )
                  act(() => b.data, true);
              }}
            >
              Restore snapshot
            </button>
          </div>
        </div>
      ))}
      {!history.length && (
        <p>
          No snapshots yet. The next change to an already saved workspace
          creates the first one.
        </p>
      )}
    </section>
  );
}
