import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Boxes,
  ChartNoAxesCombined,
  ChefHat,
  ChevronDown,
  CircleDollarSign,
  PackageCheck,
  ReceiptText,
  Settings2,
  Wallet,
} from "lucide-react";
import { saleRevenue } from "./taxation.js";
import { monthlySummary, previousMonth } from "./analytics.js";
import { stockAlerts } from "./business.js";
import DashboardCustomizer from "./DashboardCustomizer.jsx";
import RevenueCostChart from "./RevenueCostChart.jsx";
import { normalizeDashboardConfig } from "./dashboardConfig.js";
import { normalizeOwnerGoals, taskSummary } from "./ownerPlanning.js";
import { localDay, money } from "./uiFormatters.js";
import {
  readOptionalStorage,
  writeOptionalStorage,
} from "./optionalWorkspaceStorage.js";
import { linkedPaymentTotal } from "./paymentLedger.js";
import { pickupIsDue } from "./pickupQueue.js";

export default function Dashboard({
  data,
  month,
  onMonthChange,
  save,
  navigate,
}) {
  const savedConfig = normalizeDashboardConfig(data.settings?.dashboard);
  const [customizing, setCustomizing] = useState(false);
  const [draft, setDraft] = useState(savedConfig);
  const config = customizing ? draft : savedConfig;
  const summary = monthlySummary(data, month);
  const previous = monthlySummary(data, previousMonth(month));
  const days = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate();
  const daily = useMemo(
    () =>
      Array.from({ length: days }, (_, index) => {
        const date = `${month}-${String(index + 1).padStart(2, "0")}`;
        const sales = summary.sales.filter((sale) => sale.date === date);
        const expenses = summary.expenses.filter(
          (expense) => expense.date === date,
        );
        return {
          day: index + 1,
          revenue: sales.reduce((total, sale) => total + saleRevenue(sale), 0),
          cost:
            sales.reduce((total, sale) => total + sale.cost, 0) +
            expenses.reduce((total, expense) => total + expense.amount, 0),
        };
      }),
    [data.sales, data.expenses, days, month],
  );
  const grouped = Object.values(
    summary.sales.reduce((groups, sale) => {
      const key = sale.recipeId || sale.name;
      groups[key] ??= { name: sale.name, quantity: 0, revenue: 0, cost: 0 };
      groups[key].quantity += sale.quantity;
      groups[key].revenue += saleRevenue(sale);
      groups[key].cost += sale.cost;
      return groups;
    }, {}),
  ).sort((a, b) => b.revenue - a.revenue);
  const maxRecipe = Math.max(1, ...grouped.map((item) => item.revenue));
  const alerts = stockAlerts(data);
  const outOfStock = data.items.filter((item) => (item.stock || 0) <= 0).length;
  const lowStock = alerts.filter((item) => (item.stock || 0) > 0).length;
  const healthyStock = Math.max(0, data.items.length - outOfStock - lowStock);
  const totalStock = Math.max(1, data.items.length);
  const day = localDay();
  const tasks = taskSummary(data, day);
  const duePickups = data.orders.filter((order) => pickupIsDue(order, day));
  const overduePickups = duePickups.filter(
    (order) => order.pickupDate < day,
  ).length;
  const receivables = data.sales.filter((sale) =>
    ["unpaid", "partial"].includes(sale.paymentStatus),
  );
  const receivableDue = receivables.reduce(
    (sum, sale) =>
      sum +
      Math.max(
        0,
        sale.total - linkedPaymentTotal(data.payments, "saleId", sale.id),
      ),
    0,
  );
  const goals = normalizeOwnerGoals(data.settings?.ownerGoals);
  const startOfWeek = new Date(`${day}T12:00:00`);
  startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
  const weekStart = localDay(startOfWeek);
  const completedBatches = data.productionPlans
    .filter(
      (plan) =>
        plan.status === "completed" &&
        plan.date >= weekStart &&
        plan.date <= day,
    )
    .reduce((total, plan) => total + (Number(plan.batches) || 0), 0);
  const closeCustomizer = () => {
    if (save({ ...data, settings: { ...data.settings, dashboard: draft } }))
      setCustomizing(false);
  };
  const visible = (id) => !config.hidden.includes(id);
  const dashboardAction = customizing
    ? "Save dashboard"
    : "Customize dashboard";
  const showFinancials = config.showSummary || config.showMetrics;
  const hasActivity = summary.orders > 0 || summary.expenses.length > 0;
  const monthLabel = new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
  }).format(new Date(`${month}-01T12:00:00`));
  const todayLabel = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(`${day}T12:00:00`));

  const cards = {
    trend: (
      <section className="panel dashboard-card dashboard-wide" key="trend">
        <PanelHeading title="Revenue & costs" text={monthLabel} />
        {hasActivity ? (
          <RevenueCostChart
            daily={daily}
            style={config.chartStyle}
            label={`Daily revenue and costs for ${monthLabel}. Revenue ${money(summary.revenue)}. Total costs ${money(summary.costs + summary.overhead)}.`}
          />
        ) : (
          <div className="dashboard-chart-empty">
            <ChartNoAxesCombined size={25} aria-hidden="true" />
            <p>Record sales or expenses to see your monthly trend.</p>
          </div>
        )}
      </section>
    ),
    profitLoss: (
      <section className="panel dashboard-card" key="profitLoss">
        <PanelHeading
          title="Profit & loss"
          text="Based on recorded transactions."
        />
        <div className="pl-table">
          {[
            ["Sales revenue", summary.revenue],
            ["Production costs", -summary.costs],
            ["Gross profit", summary.revenue - summary.costs],
            ["Operating expenses", -summary.overhead],
            ["Net profit / loss", summary.profit],
          ].map(([name, value], index) => (
            <div
              key={name}
              className={`${index === 2 ? "subtotal " : ""}${index === 4 ? "total " : ""}${value < 0 ? "negative" : ""}`}
            >
              <span>{name}</span>
              <b>{money(value)}</b>
            </div>
          ))}
        </div>
      </section>
    ),
    salesMix: (
      <section className="panel dashboard-card" key="salesMix">
        <PanelHeading
          title="Sales mix"
          text="Share of monthly product revenue."
        />
        <div className="sales-mix">
          {grouped.length ? (
            <>
              <div
                className="donut"
                style={{ background: salesMixGradient(grouped) }}
              >
                <span>
                  <b>{grouped.length}</b>products
                </span>
              </div>
              <div className="sales-mix-list">
                {grouped.slice(0, 5).map((item, index) => (
                  <div key={item.name}>
                    <i
                      style={{
                        background: mixColors[index % mixColors.length],
                      }}
                    />
                    <span>{item.name}</span>
                    <b>
                      {summary.revenue
                        ? `${((item.revenue / summary.revenue) * 100).toFixed(0)}%`
                        : "0%"}
                    </b>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="empty-inline">No product sales this month.</p>
          )}
        </div>
      </section>
    ),
    inventoryHealth: (
      <section className="panel dashboard-card" key="inventoryHealth">
        <PanelHeading
          title="Inventory health"
          text="Current ingredient and packaging status."
        />
        <div className="inventory-health">
          <div className="stock-bar">
            <i
              className="healthy"
              style={{ width: `${(healthyStock / totalStock) * 100}%` }}
            />
            <i
              className="low"
              style={{ width: `${(lowStock / totalStock) * 100}%` }}
            />
            <i
              className="out"
              style={{ width: `${(outOfStock / totalStock) * 100}%` }}
            />
          </div>
          <dl>
            <div>
              <dt>Healthy</dt>
              <dd>{healthyStock}</dd>
            </div>
            <div>
              <dt>Low / expiring</dt>
              <dd>{lowStock}</dd>
            </div>
            <div>
              <dt>Out of stock</dt>
              <dd>{outOfStock}</dd>
            </div>
          </dl>
          <button
            className="text-button"
            onClick={() => navigate("Inventory dashboard")}
          >
            Review inventory <ArrowUpRight size={14} />
          </button>
        </div>
      </section>
    ),
    productPerformance: (
      <section
        className="panel dashboard-card dashboard-wide"
        key="productPerformance"
      >
        <PanelHeading
          title="Product performance"
          text="Ranked by revenue; profit excludes operating expenses."
        />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>PRODUCT</th>
                <th>PORTIONS</th>
                <th>REVENUE</th>
                <th>GROSS PROFIT</th>
                <th>MARGIN</th>
              </tr>
            </thead>
            <tbody>
              {grouped.map((item) => (
                <tr key={item.name}>
                  <td>
                    <b>{item.name}</b>
                    <div className="performance-bar">
                      <i
                        style={{
                          width: `${(item.revenue / maxRecipe) * 100}%`,
                        }}
                      />
                    </div>
                  </td>
                  <td>{item.quantity}</td>
                  <td>{money(item.revenue)}</td>
                  <td>{money(item.revenue - item.cost)}</td>
                  <td>
                    {item.revenue
                      ? `${(((item.revenue - item.cost) / item.revenue) * 100).toFixed(1)}%`
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!grouped.length && (
          <p className="empty-inline">
            Record a sale to compare product performance.
          </p>
        )}
      </section>
    ),
    costingHealth: (
      <section className="panel dashboard-card" key="costingHealth">
        <PanelHeading
          title="Costing health"
          text="Keep recipe estimates complete."
        />
        <div className="health-list">
          <div>
            <span>Cup conversions</span>
            <b>
              {
                data.items.filter(
                  (item) =>
                    item.type === "ingredient" &&
                    (item.gramsPerCup || item.density),
                ).length
              }{" "}
              / {data.items.filter((item) => item.type === "ingredient").length}
            </b>
          </div>
          <div>
            <span>Recipes</span>
            <b>{data.recipes.length}</b>
          </div>
          <div>
            <span>Food tax default</span>
            <b>{data.taxRates.food}%</b>
          </div>
          <div>
            <span>Other tax default</span>
            <b>{data.taxRates.other}%</b>
          </div>
        </div>
      </section>
    ),
    ownerGoals: (
      <section className="panel dashboard-card" key="ownerGoals">
        <PanelHeading
          title="Owner goals"
          text="Working targets for this month and week."
        />
        <div className="goal-progress-list">
          {[
            ["Monthly revenue", summary.revenue, goals.monthlyRevenue, money],
            ["Monthly profit", summary.profit, goals.monthlyProfit, money],
            ["Weekly batches", completedBatches, goals.weeklyBatches, String],
          ].map(([label, value, target, format]) => (
            <div key={label}>
              <span>
                <b>{label}</b>
                <small>
                  {target
                    ? `${format(value)} of ${format(target)}`
                    : "Set a target in Goals & tasks"}
                </small>
              </span>
              <strong>
                {target
                  ? `${Math.min(999, Math.max(0, (value / target) * 100)).toFixed(0)}%`
                  : "—"}
              </strong>
              <i>
                <em
                  style={{
                    width: `${target ? Math.min(100, Math.max(0, (value / target) * 100)) : 0}%`,
                  }}
                />
              </i>
            </div>
          ))}
        </div>
        <button
          className="text-button dashboard-card-link"
          onClick={() => navigate("Goals & tasks")}
        >
          Edit goals <ArrowUpRight size={14} />
        </button>
      </section>
    ),
    ownerTasks: (
      <section className="panel dashboard-card" key="ownerTasks">
        <PanelHeading
          title="Owner tasks"
          text={`${tasks.overdue.length} overdue · ${tasks.today.length} due today`}
        />
        <div className="dashboard-task-list">
          {[...tasks.overdue, ...tasks.today, ...tasks.upcoming]
            .slice(0, 5)
            .map((task) => (
              <div key={task.id}>
                <i className={task.dueDate < day ? "overdue" : task.priority} />
                <span>
                  <b>{task.title}</b>
                  <small>
                    {task.category} · {task.dueDate}
                  </small>
                </span>
              </div>
            ))}
          {![...tasks.overdue, ...tasks.today, ...tasks.upcoming].length && (
            <p>Nothing waiting. Your owner list is clear.</p>
          )}
        </div>
        <button
          className="text-button dashboard-card-link"
          onClick={() => navigate("Goals & tasks")}
        >
          Manage tasks <ArrowUpRight size={14} />
        </button>
      </section>
    ),
  };

  const todayRows = [
    {
      page: "Orders",
      value: duePickups.length,
      title: "Pickups due",
      detail: overduePickups ? `${overduePickups} overdue` : "",
      icon: PackageCheck,
      context: { day },
    },
    {
      page: "Daily planner",
      value: data.productionPlans
        .filter((plan) => plan.status === "planned" && plan.date <= day)
        .reduce((total, plan) => total + plan.batches, 0),
      title: "Batches due",
      icon: ChefHat,
      context: { day },
    },
    {
      page: "Waste & expiry",
      value: alerts.length,
      title: "Stock alerts",
      icon: Boxes,
    },
    {
      page: "Receivables",
      value: money(receivableDue),
      title: "Payment due",
      detail: receivables.length
        ? `${receivables.length} unpaid sale${receivables.length === 1 ? "" : "s"}`
        : "",
      icon: Wallet,
    },
  ];
  const financials = [
    [
      "Total revenue",
      summary.revenue,
      "Excludes recorded tax",
      CircleDollarSign,
    ],
    ["Cost of goods", summary.costs, "Production costs", Boxes],
    ["Operating expenses", summary.overhead, "Business expenses", ReceiptText],
    ["Net profit", summary.profit, "After all costs", ChartNoAxesCombined],
  ];

  return (
    <div className="owner-dashboard">
      <div className="dashboard-period">
        <h2>Monthly performance</h2>
        <div className="dashboard-actions">
          <label className="reporting-period">
            <span>Month</span>
            <input
              aria-label="Reporting month"
              type="month"
              value={month}
              onChange={(event) => {
                if (event.target.value) onMonthChange(event.target.value);
              }}
            />
          </label>
          <button
            className="secondary dashboard-customize"
            aria-label={dashboardAction}
            title={dashboardAction}
            aria-expanded={customizing}
            onClick={() => {
              if (customizing) closeCustomizer();
              else {
                setDraft(savedConfig);
                setCustomizing(true);
              }
            }}
          >
            <Settings2 size={16} aria-hidden="true" />
            <span>{dashboardAction}</span>
          </button>
        </div>
      </div>
      {customizing && (
        <DashboardCustomizer
          value={draft}
          onChange={setDraft}
          onClose={closeCustomizer}
        />
      )}
      {(showFinancials || config.showToday) && (
        <div
          className={`dashboard-summary${showFinancials && config.showToday ? " with-queue" : ""}`}
        >
          {showFinancials && (
            <div className="dashboard-finances">
              {config.showSummary && (
                <div className="stats">
                  {financials.map(([title, value, hint, Icon], index) => (
                    <div
                      className={`stat${index === 3 ? " green" : ""}`}
                      key={title}
                    >
                      <div className="stat-heading">
                        <span>{title}</span>
                        <Icon size={17} aria-hidden="true" />
                      </div>
                      <strong className={value < 0 ? "negative" : undefined}>
                        {money(value)}
                      </strong>
                      <small>{hint}</small>
                    </div>
                  ))}
                </div>
              )}
              {config.showMetrics && (
                <div className="metric-strip">
                  {[
                    ["Sales recorded", summary.orders],
                    ["Portions sold", summary.portions],
                    [
                      "Average sale",
                      summary.orders
                        ? money(summary.revenue / summary.orders)
                        : "—",
                    ],
                    [
                      "Net margin",
                      summary.revenue
                        ? `${((summary.profit / summary.revenue) * 100).toFixed(1)}%`
                        : "—",
                    ],
                    [
                      "Revenue vs. prior month",
                      previous.revenue
                        ? `${(((summary.revenue - previous.revenue) / previous.revenue) * 100).toFixed(1)}%`
                        : "No prior sales",
                    ],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <span>{label}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {config.showToday && (
            <section
              className="panel today-board"
              aria-labelledby="overview-today-title"
            >
              <div className="today-heading">
                <h2 id="overview-today-title">Today’s work</h2>
                <time dateTime={day}>{todayLabel}</time>
              </div>
              <div className="today-grid">
                {todayRows.map(
                  ({ page, title, value, detail, icon: Icon, context }) => (
                    <button key={page} onClick={() => navigate(page, context)}>
                      <span className="today-icon">
                        <Icon size={16} aria-hidden="true" />
                      </span>
                      <span className="today-copy">
                        <span>{title}</span>
                        {detail && <small>{detail}</small>}
                      </span>
                      <strong>{value}</strong>
                      <ArrowUpRight
                        className="today-arrow"
                        size={15}
                        aria-hidden="true"
                      />
                    </button>
                  ),
                )}
              </div>
            </section>
          )}
        </div>
      )}
      <div className="custom-dashboard-grid">
        {config.order.filter(visible).map((id) => cards[id])}
      </div>
    </div>
  );
}

function PanelHeading({ title, text, badge }) {
  const key = `bakery-ledger-dashboard-collapse-${title.toLocaleLowerCase().replaceAll(" ", "-")}`;
  const [collapsed, setCollapsed] = useState(
    () => readOptionalStorage(localStorage, key) === "true",
  );
  const toggle = () => {
    writeOptionalStorage(localStorage, key, String(!collapsed));
    setCollapsed(!collapsed);
  };
  return (
    <div className="panel-heading" data-collapsed={collapsed}>
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      {badge && <span className="pill">{badge}</span>}
      <button
        className="icon-button collapse-card"
        onClick={toggle}
        aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`}
        aria-expanded={!collapsed}
      >
        <ChevronDown size={17} />
      </button>
    </div>
  );
}
const mixColors = ["#315e56", "#d49a62", "#6e8faa", "#a97086", "#91a66f"];
function salesMixGradient(rows) {
  const total = rows.reduce((sum, row) => sum + row.revenue, 0) || 1;
  let start = 0;
  const stops = rows.slice(0, 5).map((row, index) => {
    const end = start + (row.revenue / total) * 100;
    const stop = `${mixColors[index % mixColors.length]} ${start}% ${end}%`;
    start = end;
    return stop;
  });
  if (start < 100) stops.push(`#dfe7e9 ${start}% 100%`);
  return `conic-gradient(${stops.join(",")})`;
}
