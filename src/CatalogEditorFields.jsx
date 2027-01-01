import React, { useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2 } from "lucide-react";
import { saveRecipePreset } from "./bakeryOperations.js";
import { canMeasureItemIn, lineCost, unitLabels, units } from "./costing.js";
import { findIngredientsByName } from "./inventoryCatalog.js";
import { parseQuantity } from "./quantity.js";
import { recipeSaleDetails } from "./recipePricing.js";
import { purchaseMode, purchaseTax } from "./taxation.js";
import { money } from "./uiFormatters.js";

const uid = () => crypto.randomUUID();

const allUnits = Object.keys(units);

function UnitSelect({
  name,
  value,
  defaultValue,
  onChange,
  form,
  label,
  options = allUnits,
}) {
  return (
    <select
      name={name}
      form={form}
      aria-label={label}
      value={value}
      defaultValue={defaultValue}
      onChange={onChange}
      disabled={!options.length}
    >
      {!value && !options.length && <option value="">Choose an item</option>}
      {value && !options.includes(value) && (
        <option value={value} disabled>
          {unitLabels[value] || value} (conversion unavailable)
        </option>
      )}
      {options.map((unit) => (
        <option key={unit} value={unit}>
          {unitLabels[unit]}
        </option>
      ))}
    </select>
  );
}

function RecipeUnitSelect({ item, value, onChange }) {
  const options = useMemo(
    () => (item ? allUnits.filter((unit) => canMeasureItemIn(item, unit)) : []),
    [item],
  );
  return (
    <UnitSelect
      name="lineUnit"
      label="Recipe unit"
      value={value}
      options={options}
      onChange={onChange}
    />
  );
}

export function ItemFields({ item: i = {}, taxRates }) {
  const [mode, setMode] = useState(i.id ? purchaseMode(i) : "added"),
    [price, setPrice] = useState(i.price ?? ""),
    [category, setCategory] = useState(
      i.taxCategory || (i.type === "packaging" ? "other" : "food"),
    ),
    [rate, setRate] = useState(
      i.tax ?? taxRates[i.type === "packaging" ? "other" : "food"],
    );
  let taxDetails;
  try {
    taxDetails = purchaseTax({ price, tax: rate, taxMode: mode });
  } catch {}
  function chooseTax(value) {
    setCategory(value);
    setRate(taxRates[value]);
  }
  return (
    <>
      <label>
        Item name
        <input
          name="name"
          defaultValue={i.name}
          required
          placeholder="e.g. All-purpose flour"
        />
      </label>
      <label>
        Category
        <select
          name="type"
          defaultValue={i.type || "ingredient"}
          onChange={(e) =>
            chooseTax(e.target.value === "packaging" ? "other" : "food")
          }
        >
          <option value="ingredient">Ingredient</option>
          <option value="packaging">Packaging</option>
        </select>
      </label>
      <div className="form-row">
        <label>
          Net package quantity
          <input
            name="amount"
            type="number"
            min="0.001"
            step="any"
            defaultValue={i.amount}
            required
          />
        </label>
        <label>
          Unit
          <UnitSelect name="unit" defaultValue={i.unit || "g"} />
        </label>
      </div>
      <label>
        Package price ($)
        <input
          name="price"
          type="number"
          min="0"
          step="0.01"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          required
        />
      </label>
      <div className="form-row">
        <label>
          Tax category
          <select
            name="taxCategory"
            value={category}
            onChange={(e) => chooseTax(e.target.value)}
          >
            <option value="food">Food</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label>
          Purchase tax treatment
          <select
            name="taxMode"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="added">Add tax to this price</option>
            <option value="included">Tax already included</option>
            <option value="exempt">Tax exempt / no tax</option>
            {mode === "legacy" && (
              <option value="legacy">Previously saved: no extra tax</option>
            )}
          </select>
        </label>
      </div>
      {mode === "legacy" && (
        <p className="hint">
          This older item did not distinguish included tax from exemption. Its
          cost stays unchanged until you choose a treatment.
        </p>
      )}
      {mode === "added" || mode === "included" ? (
        <label>
          Purchase tax rate (%)
          <input
            name="tax"
            type="number"
            min="0"
            max="100"
            step="any"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            required
          />
        </label>
      ) : (
        <input type="hidden" name="tax" value={rate} />
      )}
      <p className="hint">
        Food and Other rates are purchase defaults only. Editing this item does
        not change those defaults or customer sales tax.
      </p>
      {taxDetails && (
        <div className="tax-breakdown" role="status">
          <h3>Package cost breakdown</h3>
          <dl>
            <dt>{mode === "legacy" ? "Entered price" : "Before-tax price"}</dt>
            <dd>{money(taxDetails.base)}</dd>
            <dt>
              {mode === "legacy"
                ? "Additional tax"
                : mode === "exempt"
                  ? "Tax (exempt)"
                  : `Purchase tax (${rate}%)`}
            </dt>
            <dd>{money(taxDetails.tax)}</dd>
            <dt>Final package cost</dt>
            <dd>{money(taxDetails.total)}</dd>
          </dl>
          <small>
            Used in recipe costs, stock value and purchase estimates.
          </small>
        </div>
      )}
      <div className="conversion-box">
        <h3>Stock planning</h3>
        <label>
          Supplier
          <input
            name="supplier"
            defaultValue={i.supplier || ""}
            placeholder="Supplier name"
          />
        </label>
        <label>
          Minimum on hand (purchase unit)
          <input
            name="minStock"
            type="number"
            min="0"
            step="any"
            defaultValue={i.minStock || 0}
          />
        </label>
        <label>
          Current stock expiry
          <input
            name="expiryDate"
            type="date"
            defaultValue={i.expiryDate || ""}
          />
        </label>
        <p className="hint">
          Expiry applies to the current stock as a whole; update it when
          receiving new stock.
        </p>
        <h3>Can size</h3>
        <p>
          Use “can” in purchases or recipes. Set the net weight from your
          brand’s label; condensed and evaporated milk often use different can
          sizes.
        </p>
        <label>
          Grams per can
          <input
            name="gramsPerCan"
            type="number"
            min="0.001"
            step="any"
            defaultValue={i.gramsPerCan}
            placeholder="e.g. 397 condensed / 354 evaporated"
          />
        </label>
        <h3>Kitchen-measure conversions</h3>
        <p>
          Add the measures you use in recipes. A direct tablespoon value is
          especially useful for butter, shortening, and nut butters.
        </p>
        <div className="form-row">
          <label>
            Grams per US cup
            <input
              name="gramsPerCup"
              type="number"
              min="0.001"
              step="any"
              defaultValue={i.gramsPerCup}
              placeholder="e.g. 120 flour"
            />
          </label>
          <label>
            Grams per tablespoon
            <input
              name="gramsPerTbsp"
              type="number"
              min="0.001"
              step="any"
              defaultValue={i.gramsPerTbsp}
              placeholder="e.g. 14.2 butter"
            />
          </label>
          <label>
            Grams per teaspoon
            <input
              name="gramsPerTsp"
              type="number"
              min="0.001"
              step="any"
              defaultValue={i.gramsPerTsp}
              placeholder="e.g. 4.7 butter"
            />
          </label>
        </div>
        <p className="hint">
          Example: butter at 14.2 g per tablespoon means 2 tbsp uses 28.4 g.
          Weigh your own ingredient for the most accurate result.
        </p>
        <details>
          <summary>Advanced: density and individual pieces</summary>
          <label>
            Grams per piece (optional)
            <input
              name="gramsPerEach"
              type="number"
              min="0.001"
              step="any"
              defaultValue={i.gramsPerEach}
              placeholder="e.g. 50 for a shelled egg"
            />
          </label>
          <label>
            Grams per stick (optional)
            <input
              name="gramsPerStick"
              type="number"
              min="0.001"
              step="any"
              defaultValue={i.gramsPerStick}
              placeholder="e.g. 113.4 for US butter"
            />
          </label>
          <label>
            Density (g/ml), optional
            <input
              name="density"
              type="number"
              min="0.001"
              step="any"
              defaultValue={i.density}
              placeholder="Used when grams per cup is not set"
            />
          </label>
        </details>
      </div>
      <p className="hint">
        US cups and spoons. Use “stick” for ingredients such as butter. Direct
        measure values take priority over density for that exact measure.
      </p>
    </>
  );
}
function RecipeIngredientEntry({ items, foodTax, createIngredient, onAdd }) {
  const toggle = useRef(null);
  const [open, setOpen] = useState(false);

  function close() {
    setOpen(false);
    toggle.current?.focus();
  }

  return (
    <>
      <div className="recipe-ingredient-actions">
        <button
          type="button"
          className="secondary"
          disabled={!items.length}
          onClick={() => onAdd()}
        >
          <Plus size={16} />
          Add existing ingredient or packaging
        </button>
        <button
          ref={toggle}
          type="button"
          className="secondary"
          aria-expanded={open}
          onClick={() => (open ? close() : setOpen(true))}
        >
          <Plus size={16} />
          Add new ingredient
        </button>
      </div>
      {open && (
        <RecipeIngredientForm
          items={items}
          foodTax={foodTax}
          createIngredient={createIngredient}
          onAdd={(item) => {
            onAdd(item);
            setOpen(false);
          }}
          onCancel={close}
        />
      )}
    </>
  );
}

const packageWeightFields = {
  can: { name: "gramsPerCan", label: "Grams per can" },
  count: { name: "gramsPerEach", label: "Grams per piece" },
  stick: { name: "gramsPerStick", label: "Grams per stick" },
};

function RecipeIngredientForm({
  items,
  foodTax,
  createIngredient,
  onAdd,
  onCancel,
}) {
  const formId = useId();
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("g");
  const [error, setError] = useState("");
  const matches = findIngredientsByName(items, name);
  const weightField = packageWeightFields[units[unit][0]];

  function submit(event) {
    event.preventDefault();
    event.stopPropagation();
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      onAdd(createIngredient(fields));
    } catch (error) {
      setError(error.message);
    }
  }

  return (
    <section
      className="conversion-box"
      aria-label="New ingredient"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      {/* Keep ingredient and recipe validation independent in the same editor. */}
      {createPortal(<form id={formId} onSubmit={submit} />, document.body)}
      <h3>New ingredient</h3>
      <p className="hint">
        Save an ingredient to your catalog and add it to this recipe.
      </p>
      <label>
        Ingredient name
        <input
          form={formId}
          name="name"
          placeholder="e.g. Chocolate sandwich cookies"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          autoFocus
        />
      </label>
      {!!matches.length && (
        <div>
          <p className="hint" role="status">
            Already in your ingredient catalog. Choose a match to use its saved
            package size and price.
          </p>
          <div className="recipe-ingredient-actions">
            {matches.map((item) => (
              <button
                key={item.id}
                type="button"
                className="secondary"
                onClick={() => onAdd(item)}
              >
                Use {item.name} ({item.amount} {unitLabels[item.unit]}
                {item.supplier ? ` · ${item.supplier}` : ""})
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="form-row">
        <label>
          Net package quantity
          <input
            form={formId}
            name="amount"
            type="number"
            min="0.001"
            step="any"
            required
          />
        </label>
        <label>
          Unit
          <UnitSelect
            form={formId}
            name="unit"
            value={unit}
            onChange={(event) => setUnit(event.target.value)}
          />
        </label>
      </div>
      {weightField && (
        <label>
          {weightField.label} (optional)
          <input
            key={weightField.name}
            form={formId}
            name={weightField.name}
            type="number"
            min="0.001"
            step="any"
          />
          <small className="hint">
            Allows this item to be measured by weight.
          </small>
        </label>
      )}
      <div className="form-row">
        <label>
          Package price ($)
          <input
            form={formId}
            name="price"
            type="number"
            min="0"
            step="0.01"
            required
          />
        </label>
        <label>
          Purchase tax treatment
          <select form={formId} name="taxMode" defaultValue="added">
            <option value="added">Add {foodTax}% food tax</option>
            <option value="included">Tax already included</option>
            <option value="exempt">Tax exempt / no tax</option>
          </select>
        </label>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="recipe-ingredient-actions">
        <button className="secondary" type="button" onClick={onCancel}>
          Cancel ingredient
        </button>
        <button className="primary" type="submit" form={formId}>
          {matches.length ? "Save as a separate ingredient" : "Save ingredient"}
        </button>
      </div>
    </section>
  );
}

export function RecipeFields({
  recipe: r = {},
  items,
  data,
  save,
  onStructureChange,
  onCreateIngredient,
}) {
  const savedSale = recipeSaleDetails(r);
  const [lines, setLines] = useState(() =>
      (r.lines || []).map((line) => ({
        ...line,
        key: uid(),
        itemId: line.itemId ?? "",
        amount: line.amount ?? "",
        unit: line.unit ?? "",
      })),
    ),
    [yieldN, setYield] = useState(r.yield || 1),
    [saleFormat, setSaleFormat] = useState(savedSale.format),
    [saleQuantity, setSaleQuantity] = useState(savedSale.quantity),
    [salePrice, setSalePrice] = useState(savedSale.salePrice),
    [newLineKey, setNewLineKey] = useState(null);
  const itemsById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );
  const presetLines = { component: [], packaging: [] };
  let ingredientTotal = 0;
  let packagingTotal = 0;
  const rows = lines.map((line) => {
    const item = itemsById.get(line.itemId);
    if (!item)
      return line.itemId
        ? { line, item, error: "This item is no longer in the catalog." }
        : { line, item, hint: "Choose an ingredient or packaging item." };
    if (!String(line.amount).trim())
      return { line, item, hint: "Enter the quantity used in the batch." };
    try {
      const amount = parseQuantity(line.amount);
      const details = lineCost({ ...line, amount }, [item]);
      const kind = item.type === "packaging" ? "packaging" : "component";
      presetLines[kind].push({ itemId: item.id, amount, unit: line.unit });
      if (item.needsPrice)
        return { line, item, error: `Set a purchase price for ${item.name}.` };
      if (kind === "packaging") packagingTotal += details.cost;
      else ingredientTotal += details.cost;
      return { line, item, details };
    } catch (error) {
      return { line, item, error: error.message };
    }
  });
  const measurementsReady =
    presetLines.component.length + presetLines.packaging.length ===
    lines.length;
  const costsReady = rows.length > 0 && rows.every((row) => row.details);
  const materialsTotal = ingredientTotal + packagingTotal;

  function changeStructure(nextLines) {
    setLines(nextLines);
    onStructureChange?.(nextLines);
  }

  function addItem(item) {
    const key = uid();
    setNewLineKey(key);
    changeStructure([
      ...lines,
      { key, itemId: item?.id || "", amount: "", unit: item?.unit || "" },
    ]);
  }

  function changeLineItem(line, item) {
    const keepMeasure = canMeasureItemIn(item, line.unit);
    const bothCountUnits =
      units[line.unit]?.[0] === "count" && units[item.unit]?.[0] === "count";
    changeStructure(
      lines.map((entry) =>
        entry.key === line.key
          ? {
              ...entry,
              itemId: item.id,
              unit: keepMeasure && !bothCountUnits ? line.unit : item.unit,
              amount: keepMeasure ? line.amount : "",
            }
          : entry,
      ),
    );
  }

  function savePreset(kind, message) {
    const name = prompt(message);
    if (!name) return;
    save(saveRecipePreset(data, kind, { name, lines: presetLines[kind] }));
  }

  return (
    <>
      <div className="recipe-identity">
        <label>
          Recipe name
          <input
            name="name"
            defaultValue={r.name}
            required
            placeholder="e.g. Tres leches cups"
          />
        </label>
        <label>
          Category
          <input
            name="category"
            defaultValue={r.category || "Desserts"}
            required
          />
        </label>
        <label>
          Sellable portions
          <input
            name="yield"
            type="number"
            min="1"
            step="1"
            value={yieldN}
            onChange={(e) => setYield(+e.target.value)}
            required
          />
        </label>
      </div>
      <section
        className="recipe-materials"
        aria-labelledby="recipe-materials-title"
      >
        <div className="recipe-materials-heading">
          <h3 id="recipe-materials-title">Ingredients &amp; packaging</h3>
          {!!lines.length && (
            <span>
              {lines.length} {lines.length === 1 ? "line" : "lines"}
            </span>
          )}
        </div>
        <p className="hint">
          Enter amounts for the whole batch. Fractions such as 1/2 and 1 1/2
          work alongside decimals.
        </p>
        <div className="recipe-preset-tools">
          {[
            ...(data.recipeComponents || []).map((preset) => ({
              ...preset,
              kind: "component",
            })),
            ...(data.packagingPresets || []).map((preset) => ({
              ...preset,
              kind: "packaging",
            })),
          ].map((preset) => (
            <button
              type="button"
              className="preset-chip"
              key={preset.id}
              onClick={() =>
                changeStructure([
                  ...lines,
                  ...preset.lines.map((line) => ({ ...line, key: uid() })),
                ])
              }
            >
              + {preset.name}{" "}
              <small>
                {preset.kind === "component" ? "sub-recipe" : "packaging"}
              </small>
            </button>
          ))}
        </div>
        {rows.map(({ line, item, details, error, hint }, index) => {
          const update = (patch) =>
            setLines(
              lines.map((entry, n) =>
                n === index ? { ...entry, ...patch } : entry,
              ),
            );
          return (
            <div className="recipe-line" data-line key={line.key}>
              <select
                name="itemId"
                aria-label="Recipe ingredient or packaging"
                value={line.itemId}
                required
                autoFocus={line.key === newLineKey && !line.itemId}
                onChange={(event) => {
                  const selected = itemsById.get(event.target.value);
                  if (selected) changeLineItem(line, selected);
                }}
              >
                {!item && (
                  <option value={line.itemId} disabled>
                    {line.itemId
                      ? "Item no longer in the catalog"
                      : "Choose an item"}
                  </option>
                )}
                {items.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}{" "}
                    {entry.type === "packaging" ? "(packaging)" : ""}
                  </option>
                ))}
              </select>
              <div className="line-amount">
                <input
                  aria-label="Recipe quantity"
                  name="quantity"
                  type="text"
                  inputMode="decimal"
                  value={line.amount}
                  onChange={(event) => update({ amount: event.target.value })}
                  placeholder="e.g. 1/2"
                  required
                  autoFocus={line.key === newLineKey && Boolean(line.itemId)}
                />
                <RecipeUnitSelect
                  item={item}
                  value={line.unit}
                  onChange={(event) => update({ unit: event.target.value })}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Remove recipe item"
                  onClick={() =>
                    changeStructure(lines.filter((_, n) => n !== index))
                  }
                >
                  <Trash2 size={17} />
                </button>
              </div>
              <small className={error ? "error" : "hint"}>
                {details
                  ? `${money(details.cost)} used (${Number(details.needed.toFixed(3))} ${details.unit === "cookie" && details.needed !== 1 ? "cookies" : details.unit}) · ${details.packs} package(s) to buy (${money(details.purchase)})`
                  : error || hint}
              </small>
            </div>
          );
        })}
        <RecipeIngredientEntry
          items={items}
          foodTax={data.taxRates.food}
          createIngredient={onCreateIngredient}
          onAdd={addItem}
        />
        {!!lines.length && (
          <div className="preset-save-actions">
            <span>Reuse these lines in other recipes:</span>
            <button
              type="button"
              className="text-button"
              disabled={!measurementsReady || !presetLines.component.length}
              onClick={() =>
                savePreset(
                  "component",
                  "Name this sub-recipe (for example, Vanilla buttercream)",
                )
              }
            >
              Save ingredients as sub-recipe
            </button>
            <button
              type="button"
              className="text-button"
              disabled={!measurementsReady || !presetLines.packaging.length}
              onClick={() =>
                savePreset(
                  "packaging",
                  "Name this packaging preset (for example, Market box kit)",
                )
              }
            >
              Save packaging preset
            </button>
          </div>
        )}
        {costsReady ? (
          <div className="cost-summary">
            <span>
              Ingredients <b>{money(ingredientTotal)}</b>
            </span>
            <span>
              Packaging <b>{money(packagingTotal)}</b>
            </span>
            <span>
              Materials total <b>{money(materialsTotal)}</b>
            </span>
            <span>
              Per portion{" "}
              <b>{yieldN > 0 ? money(materialsTotal / yieldN) : "—"}</b>
            </span>
          </div>
        ) : (
          !!lines.length && (
            <p className="hint" role="status">
              Complete the recipe quantities, unit conversions, and purchase
              prices to see the batch material cost.
            </p>
          )
        )}
      </section>
      <div className="conversion-box recipe-selling-box">
        <h3>Selling format</h3>
        <p>
          Choose how the customer buys this dessert. Bakery Ledger still tracks
          finished stock by individual sellable portions.
        </p>
        <div className="form-row">
          <label>
            Sold as
            <select
              name="saleFormat"
              value={saleFormat}
              onChange={(event) => {
                const format = event.target.value;
                setSaleFormat(format);
                if (format === "dozen") setSaleQuantity(12);
                if (["individual", "slice"].includes(format))
                  setSaleQuantity(1);
              }}
            >
              <option value="individual">Individual dessert</option>
              <option value="slice">Slice</option>
              <option value="box">Box</option>
              <option value="tray">Tray</option>
              <option value="dozen">Dozen</option>
              <option value="custom">Custom selling unit</option>
            </select>
          </label>
          <label>
            Desserts / portions in one selling unit
            <input
              name="saleQuantity"
              type="number"
              min="1"
              max={yieldN}
              step="1"
              value={saleQuantity}
              disabled={["individual", "slice", "dozen"].includes(saleFormat)}
              onChange={(event) => setSaleQuantity(+event.target.value)}
              required
            />
          </label>
        </div>
        {["individual", "slice", "dozen"].includes(saleFormat) && (
          <input name="saleQuantity" type="hidden" value={saleQuantity} />
        )}
        <label>
          Customer price for one{" "}
          {saleFormat === "individual"
            ? "dessert"
            : saleFormat === "custom"
              ? "selling unit"
              : saleFormat}{" "}
          ($)
          <input
            name="salePrice"
            type="number"
            min="0"
            step="0.01"
            value={salePrice}
            onChange={(event) => setSalePrice(event.target.value)}
            required
          />
        </label>
        <div className="price-equivalent">
          <span>Equivalent price per dessert / portion</span>
          <b>{money((Number(salePrice) || 0) / Math.max(1, saleQuantity))}</b>
        </div>
        <p className="hint">
          Batch costs include ingredients, packaging, labor, utilities and
          overhead. The yield sets the cost per portion.
        </p>
      </div>
      <label>
        Allergens
        <input
          name="allergens"
          defaultValue={r.allergens || ""}
          placeholder="e.g. Milk, eggs, wheat, peanuts"
        />
      </label>
      <div className="conversion-box">
        <h3>Method & timing</h3>
        <div className="form-row">
          <label>
            Prep minutes
            <input
              name="prepMinutes"
              type="number"
              min="0"
              step="1"
              defaultValue={r.prepMinutes || 0}
            />
          </label>
          <label>
            Bake minutes
            <input
              name="bakeMinutes"
              type="number"
              min="0"
              step="1"
              defaultValue={r.bakeMinutes || 0}
            />
          </label>
          <label>
            Cooling minutes
            <input
              name="coolingMinutes"
              type="number"
              min="0"
              step="1"
              defaultValue={r.coolingMinutes || 0}
            />
          </label>
        </div>
        <div className="form-row">
          <label>
            Bake temperature
            <input
              name="bakeTemperature"
              defaultValue={r.bakeTemperature || ""}
              placeholder="e.g. 350°F / 175°C"
            />
          </label>
          <label>
            Equipment
            <input
              name="equipment"
              defaultValue={r.equipment || ""}
              placeholder="Mixer, 2 sheet pans"
            />
          </label>
        </div>
        <label>
          Step-by-step method
          <textarea
            name="method"
            defaultValue={r.method || ""}
            placeholder={"1. Prepare pans\n2. Mix batter\n3. Bake and cool"}
          />
        </label>
        <h3>Finished-product shelf life</h3>
        <div className="form-row">
          <label>
            Best within (days)
            <input
              name="shelfLifeDays"
              type="number"
              min="0"
              step="1"
              defaultValue={r.shelfLifeDays || 0}
            />
          </label>
          <label>
            Storage instructions
            <input
              name="storageInstructions"
              defaultValue={r.storageInstructions || ""}
              placeholder="Refrigerate at or below 40°F"
            />
          </label>
        </div>
        <p className="hint">
          A value of 0 leaves best-before dates unset. New production captures
          these details as a snapshot.
        </p>
      </div>
      <div className="conversion-box">
        <h3>Batch labor & overhead</h3>
        <p>
          Set wage and electricity rates in Settings → Production costs. These
          allocations are included in production cost.
        </p>
        <div className="form-row">
          <label>
            Labor minutes
            <input
              name="laborMinutes"
              type="number"
              min="0"
              step="any"
              defaultValue={r.laborMinutes || 0}
            />
          </label>
          <label>
            Electricity (kWh)
            <input
              name="electricityKwh"
              type="number"
              min="0"
              step="any"
              defaultValue={r.electricityKwh || 0}
            />
          </label>
          <label>
            Other overhead ($/batch)
            <input
              name="overheadPerBatch"
              type="number"
              min="0"
              step="0.01"
              defaultValue={r.overheadPerBatch || 0}
            />
          </label>
        </div>
      </div>
    </>
  );
}
