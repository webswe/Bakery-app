import { applyPurchaseTaxRates, purchaseTax, taxRate } from "./taxation.js";
import Operations, { SaleFields } from "./InventoryWorkspace.jsx";
import { addPresets, sellMany, fullCost } from "./operations.js";
import Dashboard from "./Dashboard.jsx";
import { inReportMonth, migrateData } from "./analytics.js";
import BakeryTools from "./BakeryTools.jsx";
import {
  parseWorkspaceBackup,
  persistWorkspace,
  readStoredWorkspace,
  validateWorkspaceBackup,
} from "./backupStorage.js";
import PlanningWorkspace from "./PlanningWorkspace.jsx";
import OwnerWorkspace from "./OwnerWorkspace.jsx";
import TutorialWorkspace, { GuidedTutorial } from "./TutorialWorkspace.jsx";
import CustomerWorkspace from "./CustomerWorkspace.jsx";
import DocumentWorkspace, {
  BusinessProfileWorkspace,
} from "./DocumentWorkspace.jsx";
import TraceabilityWorkspace from "./TraceabilityWorkspace.jsx";
import CatalogWorkspace from "./CatalogWorkspace.jsx";
import OwnerEnhancements from "./OwnerEnhancements.jsx";
import QuickSearch from "./QuickSearch.jsx";
import UpdateWorkspace, { UpdateStatusBadge } from "./UpdateWorkspace.jsx";
import AppCustomizationWorkspace from "./AppCustomizationWorkspace.jsx";
import OwnerCommandCenter from "./OwnerCommandCenter.jsx";
import OwnerDecisionWorkspace from "./OwnerDecisionWorkspace.jsx";
import HomeBakeryLaunchWorkspace from "./HomeBakeryLaunchWorkspace.jsx";
import SupportWorkspace from "./SupportWorkspace.jsx";
import DataCleanupWorkspace from "./DataCleanupWorkspace.jsx";
import ExpenseWorkspace from "./ExpenseWorkspace.jsx";
import ExpenseFields from "./ExpenseFields.jsx";
import { saveExpense } from "./expenses.js";
import PricingDeskWorkspace from "./PricingDeskWorkspace.jsx";
import { removeRecipe, saveRecipeRevision } from "./bakeryOperations.js";
import {
  NotificationCenter,
  PinnedShortcuts,
  QuickActionMenu,
  UndoToast,
} from "./WorkspaceUtilities.jsx";
import { readRecentPages, rememberPage } from "./qol.js";
import { resolveAppearance } from "./appearanceThemes.js";
import {
  readOptionalStorage,
  writeOptionalStorage,
  removeOptionalStorage,
  readWorkspaceDraft,
} from "./optionalWorkspaceStorage.js";
import { normalizeDashboardConfig } from "./dashboardConfig.js";
import { ensureCustomer } from "./customerOps.js";
import { parseQuantity } from "./quantity.js";
import { removeInventoryItem } from "./inventoryCatalog.js";
import { restoreProductLots } from "./productLots.js";
import {
  sections,
  pages,
  sectionFor,
  workspaceMenu,
  readRoute,
  routeHash,
  ownerToolkitPages,
  bakeryOperationsPages,
  businessIntelligencePages,
} from "./workspaceNavigation.js";
import { withChangeLog } from "./businessIntelligence.js";
import React, {
  lazy,
  Suspense,
  useState,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  BookOpen,
  Package,
  ShoppingBasket,
  Plus,
  ArrowUpRight,
  Download,
  Upload,
  Trash2,
  ChefHat,
  TrendingUp,
  Settings,
  Star,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { lineCost, convertItem } from "./costing.js";
import { localDay, money } from "./uiFormatters.js";
import AppErrorBoundary from "./AppErrorBoundary.jsx";
import { readWorkspaceLock, workspaceLockKey } from "./security.js";
import { ItemFields, RecipeFields } from "./CatalogEditorFields.jsx";
import LockScreen from "./WorkspaceLockScreen.jsx";
import "./style.css";
import "./StabilityPolish.css";
import "./TypographySystem.css";
const OwnerToolkitWorkspace = lazy(() => import("./OwnerToolkitWorkspace.jsx"));
const BakeryOperationsWorkspace = lazy(
  () => import("./BakeryOperationsWorkspace.jsx"),
);
const BusinessIntelligenceWorkspace = lazy(
  () => import("./BusinessIntelligenceWorkspace.jsx"),
);
const HomeBakeryToolsWorkspace = lazy(
  () => import("./HomeBakeryToolsWorkspace.jsx"),
);
const UserGuideWorkspace = lazy(() => import("./UserGuideWorkspace.jsx"));
const uid = () => crypto.randomUUID();
const tutorialKey = "bakery-ledger-tutorial-v1";
const sidebarCollapsedKey = "bakery-ledger-sidebar-collapsed-v1";
const modalDraftKey = (type, value) =>
  `bakery-ledger-${type}-draft-${value?.id || "new"}-v1`;
const nonTextInputTypes = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);
function recoverTextFieldFocus(event) {
  if (event.button !== 0) return;
  const field = event.target.closest?.(
    "input, textarea, [contenteditable='true']",
  );
  if (
    !field ||
    field.disabled ||
    field.readOnly ||
    (field instanceof HTMLInputElement && nonTextInputTypes.has(field.type))
  )
    return;
  const focus = () => {
    if (
      document.hasFocus() &&
      field.isConnected &&
      document.activeElement !== field
    )
      field.focus({ preventScroll: true });
  };
  focus();
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) focus();
  });
}
const today = () => localDay();
const initial = {
  tax: 7,
  taxRates: { food: 0, other: 7 },
  items: [
    {
      id: "milk",
      name: "Condensed milk",
      amount: 397,
      unit: "g",
      price: 1.79,
      taxIncluded: false,
      tax: 7,
      density: 1.3,
      gramsPerCan: 397,
      type: "ingredient",
    },
    {
      id: "flour",
      name: "All-purpose flour",
      amount: 2,
      unit: "kg",
      price: 5,
      taxIncluded: true,
      tax: 0,
      gramsPerCup: 120,
      type: "ingredient",
    },
    {
      id: "butter",
      name: "Unsalted butter",
      amount: 454,
      unit: "g",
      price: 4.5,
      taxIncluded: true,
      tax: 0,
      type: "ingredient",
    },
    {
      id: "box",
      name: "Kraft dessert box",
      amount: 25,
      unit: "each",
      price: 12,
      taxIncluded: true,
      tax: 0,
      type: "packaging",
    },
    {
      id: "fork",
      name: "Wooden fork",
      amount: 100,
      unit: "each",
      price: 5,
      taxIncluded: true,
      tax: 0,
      type: "packaging",
    },
  ],
  recipes: [
    {
      id: "cookies",
      name: "Butter cookie box",
      category: "Cookies",
      yield: 6,
      price: 12,
      lines: [
        { itemId: "milk", amount: 100, unit: "g" },
        { itemId: "flour", amount: 300, unit: "g" },
        { itemId: "butter", amount: 200, unit: "g" },
        { itemId: "box", amount: 6, unit: "each" },
      ],
    },
  ],
  sales: [],
  expenses: [],
};
function App() {
  const [workspace, setWorkspace] = useState(() => {
    const { data, raw } = readStoredWorkspace(localStorage);
    return { data: migrateData(data || addPresets(initial)), raw };
  });
  const { data } = workspace;
  const currentWorkspace = useRef(workspace);
  const [lockConfig, setLockState] = useState(() =>
    readWorkspaceLock(localStorage),
  );
  const [locked, setLocked] = useState(() => Boolean(lockConfig));
  const [showTutorial, setShowTutorial] = useState(
    () => !readOptionalStorage(localStorage, tutorialKey),
  );
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => readOptionalStorage(localStorage, sidebarCollapsedKey) === "true",
  );
  const [savedAt, setSavedAt] = useState(null);
  const [visibleActivity, setVisibleActivity] = useState(50);
  const [undo, setUndo] = useState(null);
  const [recentPages, setRecentPages] = useState(() =>
    readRecentPages(localStorage),
  );
  const quickNav = useRef(null);
  const backupRequest = useRef(null);
  const [route, setRoute] = useState(() => readRoute(window.location.hash));
  const { page, context: routeContext } = route;
  const routeKey = routeHash(page, routeContext);
  const [modal, setModal] = useState(null),
    [modalDirty, setModalDirty] = useState(false),
    [modalDraftSaved, setModalDraftSaved] = useState(null),
    [error, setError] = useState(""),
    [month, setMonth] = useState(today().slice(0, 7));
  const section = sectionFor(page),
    info = pages[page];
  const { primary: sectionTabs, grouped: toolGroups } = workspaceMenu(section);
  const activeTool = sectionTabs.includes(page) ? "" : page;
  function navigate(nextPage, context = {}) {
    if (
      modalDirty &&
      !confirm(
        modalDraftSaved
          ? "Leave this form? Its draft will be available to recover later."
          : "Leave this form? Recent changes could not be autosaved.",
      )
    )
      return;
    setModal(null);
    setModalDirty(false);
    const hash = routeHash(nextPage, context);
    if (window.location.hash !== hash) window.history.pushState(null, "", hash);
    setRoute(readRoute(hash));
    setError("");
  }
  useEffect(() => {
    const handle = () => {
      const route = readRoute(window.location.hash);
      setModal(null);
      setModalDirty(false);
      setRoute(route);
      setError("");
    };
    window.addEventListener("hashchange", handle);
    return () => window.removeEventListener("hashchange", handle);
  }, []);
  useEffect(() => {
    document.getElementById("workspace-title")?.focus({ preventScroll: true });
    document
      .querySelector('.workspace-tabs [aria-current="page"]')
      ?.scrollIntoView({ block: "nearest", inline: "center" });
    window.scrollTo(0, 0);
  }, [routeKey]);
  useEffect(() => {
    writeOptionalStorage(
      localStorage,
      sidebarCollapsedKey,
      String(sidebarCollapsed),
    );
  }, [sidebarCollapsed]);
  useEffect(() => {
    setRecentPages((current) => rememberPage(localStorage, current, page));
  }, [page]);
  useEffect(() => {
    const key = `bakery-ledger-table-widths-${page}`;
    const apply = setTimeout(() => {
      try {
        const widths = JSON.parse(localStorage.getItem(key)) || [];
        document
          .querySelectorAll(".content table")
          .forEach((table, tableIndex) =>
            table.querySelectorAll("th").forEach((cell, cellIndex) => {
              if (widths[tableIndex]?.[cellIndex])
                cell.style.width = `${widths[tableIndex][cellIndex]}px`;
            }),
          );
      } catch {
        /* use natural table widths */
      }
    });
    const remember = (event) => {
      if (!event.target.closest(".content th")) return;
      const widths = [...document.querySelectorAll(".content table")].map(
        (table) =>
          [...table.querySelectorAll("th")].map((cell) =>
            Math.round(cell.getBoundingClientRect().width),
          ),
      );
      writeOptionalStorage(localStorage, key, JSON.stringify(widths));
    };
    document.addEventListener("pointerup", remember);
    return () => {
      clearTimeout(apply);
      document.removeEventListener("pointerup", remember);
    };
  }, [page]);
  const appearance = resolveAppearance(data.settings?.appearance);
  const dashboardConfig = normalizeDashboardConfig(data.settings?.dashboard);
  const bakeryName = data.businessProfile?.name || "My bakery";
  const bakeryInitial = bakeryName.trim().charAt(0).toUpperCase() || "B";
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--app-accent",
      appearance.theme.accent,
    );
    document.documentElement.style.setProperty(
      "--app-sidebar",
      appearance.theme.sidebar,
    );
    document.documentElement.style.setProperty(
      "--app-canvas",
      appearance.theme.canvas,
    );
    document.documentElement.style.setProperty(
      "--app-soft",
      appearance.theme.soft,
    );
    document.documentElement.dataset.density = appearance.density;
    document.documentElement.dataset.textSize = appearance.textSize;
    document.title = `${bakeryName} · Bakery Ledger`;
    return () => {
      document.documentElement.style.removeProperty("--app-accent");
      document.documentElement.style.removeProperty("--app-sidebar");
      document.documentElement.style.removeProperty("--app-canvas");
      document.documentElement.style.removeProperty("--app-soft");
      delete document.documentElement.dataset.density;
      delete document.documentElement.dataset.textSize;
    };
  }, [
    appearance.theme.id,
    appearance.theme.accent,
    appearance.theme.sidebar,
    appearance.theme.canvas,
    appearance.theme.soft,
    appearance.density,
    appearance.textSize,
    bakeryName,
  ]);
  useEffect(() => {
    const scroll = () => setShowBackToTop(window.scrollY > 500);
    const shortcut = (event) => {
      if (document.querySelector('[aria-modal="true"]')) return;
      if (event.key === "F1") {
        event.preventDefault();
        navigate("User guide");
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        quickNav.current?.focus();
      }
    };
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("keydown", shortcut);
    };
  }, []);
  useEffect(() => {
    if (!lockConfig || locked) return;
    let timer;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => setLocked(true),
        Math.max(1, Number(lockConfig.minutes) || 5) * 60_000,
      );
    };
    const events = ["pointerdown", "keydown", "touchstart"];
    events.forEach((name) => window.addEventListener(name, reset));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, reset));
    };
  }, [lockConfig, locked]);
  useEffect(() => {
    const desktop = window.bakeryDesktop;
    if (!desktop?.createDeviceBackup || workspace.raw === null) return;
    const day = today();
    const key = "bakery-ledger-device-backup-day-v1";
    if (
      backupRequest.current?.day === day ||
      readOptionalStorage(localStorage, key) === day
    )
      return;
    const request = { day };
    backupRequest.current = request;
    const retryOnNextSave = () => {
      if (backupRequest.current === request) backupRequest.current = null;
    };
    desktop
      .createDeviceBackup(workspace.data, day)
      .then((result) => {
        if (result?.available) writeOptionalStorage(localStorage, key, day);
        else retryOnNextSave();
      })
      .catch(retryOnNextSave);
  }, [workspace]);
  function setLockConfig(next) {
    if (next) localStorage.setItem(workspaceLockKey, JSON.stringify(next));
    else localStorage.removeItem(workspaceLockKey);
    setLockState(next);
    setLocked(false);
  }
  function closeTutorial() {
    writeOptionalStorage(localStorage, tutorialKey, "complete");
    setShowTutorial(false);
  }
  function commitWorkspace(next, restoring = false) {
    if (currentWorkspace.current !== workspace)
      throw Error(
        "The workspace was updated while this action was open. Review the latest records and try again.",
      );
    const savedData = restoring
      ? migrateData(validateWorkspaceBackup(next))
      : withChangeLog(data, next);
    const raw = persistWorkspace(
      localStorage,
      savedData,
      today(),
      restoring,
      workspace.raw,
    );
    const saved = { data: savedData, raw };
    currentWorkspace.current = saved;
    setWorkspace(saved);
    setUndo(null);
    setSavedAt(new Date());
    setError("");
  }

  function save(next, restoring = false) {
    try {
      commitWorkspace(next, restoring);
      return true;
    } catch (error) {
      setError(error.message);
      return false;
    }
  }

  function saveWithUndo(next, message) {
    if (!save(next)) return false;
    setUndo({ previous: data, after: currentWorkspace.current, message });
    return true;
  }
  const pinnedPages = data.settings?.qol?.pinnedPages || [];
  function togglePinnedPage(target) {
    const next = pinnedPages.includes(target)
      ? pinnedPages.filter((item) => item !== target)
      : [...pinnedPages, target].slice(-8);
    save({
      ...data,
      settings: {
        ...data.settings,
        qol: { ...data.settings?.qol, pinnedPages: next },
      },
    });
  }
  function open(type, value) {
    setError("");
    const draft = ["item", "recipe", "expense"].includes(type)
      ? readWorkspaceDraft(localStorage, modalDraftKey(type, value))
      : null;
    setModalDirty(false);
    setModalDraftSaved(null);
    setModal({
      type,
      value: draft ? { ...(value || {}), ...draft } : value,
      restoredDraft: Boolean(draft),
    });
  }
  function saveModalDraft(event) {
    if (!modal || !["item", "recipe", "expense"].includes(modal.type)) return;
    const form = event.currentTarget;
    const draft = Object.fromEntries(new FormData(form));
    if (modal.type === "recipe")
      draft.lines = [...form.querySelectorAll("[data-line]")].map((row) => ({
        itemId: row.querySelector('[name="itemId"]')?.value,
        amount: row.querySelector('[name="quantity"]')?.value,
        unit: row.querySelector('[name="lineUnit"]')?.value,
      }));
    const saved = writeOptionalStorage(
      localStorage,
      modalDraftKey(modal.type, modal.value),
      JSON.stringify(draft),
    );
    setModalDraftSaved(saved);
    setModalDirty(true);
  }
  function closeModal() {
    if (
      modalDirty &&
      !confirm(
        modalDraftSaved
          ? "Close this form? Its draft will remain saved on this device."
          : "Close this form? Recent changes could not be autosaved.",
      )
    )
      return;
    setModalDirty(false);
    setModal(null);
  }
  function deleteInventoryItem(item) {
    let next;
    try {
      next = removeInventoryItem(data, item.id);
    } catch (e) {
      setError(e.message);
      return;
    }
    if (
      !confirm(
        `Delete ${item.name} from the inventory catalog? Historical purchases and batch trace records will be retained.`,
      )
    )
      return;
    if (saveWithUndo(next, `${item.name} deleted from inventory.`)) {
      setModalDirty(false);
      setModal(null);
    }
  }
  function cost(r) {
    try {
      return fullCost(r, data.items, data.settings);
    } catch {
      return null;
    }
  }
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement;
    document.querySelector(".modal button")?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, [modal]);
  const sales = data.sales.filter((s) => inReportMonth(s, month)),
    expenses = data.expenses.filter((s) => inReportMonth(s, month));
  const monthActivity = useMemo(
    () =>
      [
        ...data.sales
          .filter((row) => inReportMonth(row, month))
          .map((row) => ({ ...row, type: "Sale" })),
        ...data.expenses
          .filter((row) => inReportMonth(row, month))
          .map((row) => ({ ...row, type: "Expense" })),
      ].sort((a, b) => b.date.localeCompare(a.date)),
    [data.sales, data.expenses, month],
  );
  useEffect(() => setVisibleActivity(50), [month]);
  function submit(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const persist = (next) => commitWorkspace(next);
    try {
      if (modal.type === "tax") {
        const taxRates = { food: taxRate(f.food), other: taxRate(f.other) };
        persist({
          ...data,
          taxRates,
          salesTaxRate: taxRate(f.salesTaxRate),
          items:
            f.applyPurchaseRates === "on"
              ? applyPurchaseTaxRates(data.items, taxRates)
              : data.items,
        });
      }
      if (modal.type === "item") {
        const item = {
          ...modal.value,
          needsPrice: false,
          id: modal.value?.id || uid(),
          name: f.name,
          amount: +f.amount,
          unit: f.unit,
          price: +f.price,
          taxMode: f.taxMode,
          taxIncluded: f.taxMode !== "added",
          tax: +f.tax || 0,
          taxCategory: f.taxCategory,
          gramsPerCup: +f.gramsPerCup || null,
          gramsPerTbsp: +f.gramsPerTbsp || null,
          gramsPerTsp: +f.gramsPerTsp || null,
          gramsPerEach: +f.gramsPerEach || null,
          gramsPerCan: +f.gramsPerCan || null,
          gramsPerStick: +f.gramsPerStick || null,
          supplier: f.supplier.trim(),
          minStock: +f.minStock || 0,
          expiryDate: f.expiryDate,
          density: +f.density || null,
          type: f.type,
        };
        if (modal.value?.stock && modal.value.unit !== item.unit)
          item.stock = convertItem(
            modal.value.stock,
            modal.value.unit,
            item.unit,
            { ...modal.value, ...item },
          );
        const inventoryLots =
          modal.value && modal.value.unit !== item.unit
            ? (data.inventoryLots || []).map((lot) =>
                lot.itemId === item.id
                  ? {
                      ...lot,
                      quantity: convertItem(
                        lot.quantity,
                        modal.value.unit,
                        item.unit,
                        { ...modal.value, ...item },
                      ),
                      remaining: convertItem(
                        lot.remaining,
                        modal.value.unit,
                        item.unit,
                        { ...modal.value, ...item },
                      ),
                      unit: item.unit,
                    }
                  : lot,
              )
            : data.inventoryLots;
        if (!(item.amount > 0) || item.price < 0 || item.tax < 0)
          throw Error("Enter valid quantities and prices.");
        purchaseTax(item);
        persist({
          ...data,
          items: [...data.items.filter((i) => i.id !== item.id), item],
          inventoryLots,
        });
      }
      if (modal.type === "recipe") {
        const lines = [...e.target.querySelectorAll("[data-line]")].map(
          (row) => ({
            itemId: row.querySelector('[name="itemId"]').value,
            amount: parseQuantity(row.querySelector('[name="quantity"]').value),
            unit: row.querySelector('[name="lineUnit"]').value,
          }),
        );
        if (!lines.length)
          throw Error("Add at least one ingredient or packaging item.");
        lines.forEach((l) => lineCost(l, data.items));
        const saleQuantity =
          f.saleFormat === "dozen" ? 12 : Number(f.saleQuantity) || 1;
        const salePrice = Number(f.salePrice);
        if (!(saleQuantity >= 1) || saleQuantity > +f.yield)
          throw Error(
            "Selling-unit quantity must be between 1 and the batch yield.",
          );
        if (!Number.isFinite(salePrice) || salePrice < 0)
          throw Error("Enter a valid selling price.");
        const previous = data.recipes.find(
          (recipe) => recipe.id === modal.value?.id,
        );
        const r = {
          ...previous,
          id: modal.value?.id || uid(),
          name: f.name,
          category: f.category,
          yield: +f.yield,
          price: salePrice / saleQuantity,
          saleFormat: f.saleFormat,
          saleQuantity,
          salePrice,
          allergens: f.allergens.trim(),
          equipment: f.equipment.trim(),
          method: f.method.trim(),
          prepMinutes: +f.prepMinutes || 0,
          bakeMinutes: +f.bakeMinutes || 0,
          coolingMinutes: +f.coolingMinutes || 0,
          bakeTemperature: f.bakeTemperature.trim(),
          shelfLifeDays: +f.shelfLifeDays || 0,
          storageInstructions: f.storageInstructions.trim(),
          lines,
          laborMinutes: +f.laborMinutes || 0,
          electricityKwh: +f.electricityKwh || 0,
          overheadPerBatch: +f.overheadPerBatch || 0,
        };
        const withRevision = saveRecipeRevision(data, previous, r);
        persist({
          ...withRevision,
          recipes: [...data.recipes.filter((x) => x.id !== r.id), r],
        });
      }
      if (modal.type === "sale") {
        const customerResult = ensureCustomer(data, f);
        const lines = JSON.parse(f.saleLines || "[]");
        persist(
          sellMany(customerResult.data, {
            ...f,
            customerId: customerResult.customerId,
            lines,
          }),
        );
      }
      if (modal.type === "expense")
        persist(saveExpense(data, { ...modal.value, ...f }));
      if (["item", "recipe", "expense"].includes(modal.type))
        removeOptionalStorage(
          localStorage,
          modalDraftKey(modal.type, modal.value),
        );
      setModalDirty(false);
      setModal(null);
    } catch (err) {
      setError(err.message);
    }
  }
  async function restore(event) {
    const file = event.currentTarget.files[0];
    event.currentTarget.value = "";
    if (!file) return;
    try {
      const backup = parseWorkspaceBackup(await file.text());
      if (
        confirm(
          "Restore this backup? The app will keep a copy of the current workspace before replacing it.",
        )
      )
        save(backup, true);
    } catch (error) {
      setError("Backup could not be imported: " + error.message);
    }
  }
  if (locked && lockConfig)
    return <LockScreen config={lockConfig} onUnlock={() => setLocked(false)} />;
  return (
    <div
      className={sidebarCollapsed ? "app sidebar-collapsed" : "app"}
      onPointerDownCapture={recoverTextFieldFocus}
    >
      <a
        className="skip-link"
        href="#workspace-title"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("workspace-title")?.focus();
        }}
      >
        Skip to workspace content
      </a>
      <aside>
        <div className="sidebar-brand-row">
          <a
            className="brand"
            href="#page=Overview"
            onClick={(e) => {
              e.preventDefault();
              navigate("Overview");
            }}
          >
            <span className="brand-icon">
              <ChefHat />
            </span>
            <span>
              {bakeryName}
              <small>A little clarity. A lot of growth.</small>
            </span>
          </a>
          <button
            type="button"
            className="sidebar-toggle"
            aria-label={
              sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
            }
            aria-pressed={sidebarCollapsed}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setSidebarCollapsed((current) => !current)}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </button>
        </div>
        <div className="sidebar-summary" aria-live="polite">
          <span className="status-dot" />
          <span>Working in</span>
          <b>{section.name}</b>
        </div>
        <div className="nav-label">MAIN MENU</div>
        <nav aria-label="Main workspace">
          {sections.map((group, index) => {
            const [landingPage] = workspaceMenu(group).primary;
            const Icon = [
              LayoutDashboard,
              BookOpen,
              ChefHat,
              ShoppingBasket,
              TrendingUp,
              Settings,
            ][index];
            return (
              <button
                key={group.name}
                className={section.name === group.name ? "active" : ""}
                aria-current={section.name === group.name ? "true" : undefined}
                title={group.name}
                onClick={() => navigate(landingPage)}
              >
                <Icon size={19} />
                {group.name}
              </button>
            );
          })}
        </nav>
        <div className="sidebar-footer">
          {appearance.showTips && (
            <p className="sidebar-tip">Quote · Produce · Fulfill</p>
          )}
          <span className="sidebar-saved">
            <span className="status-dot" /> Saved on this device
          </span>
          <div className="sidebar-utilities">
            <button className="text-button" onClick={() => navigate("Backups")}>
              Backups
            </button>
            <button
              className="text-button"
              onClick={() => setShowTutorial(true)}
            >
              Tutorial
            </button>
            <button
              className="text-button"
              onClick={() => navigate("User guide")}
            >
              Guide
            </button>
            {lockConfig && (
              <button className="text-button" onClick={() => setLocked(true)}>
                Lock
              </button>
            )}
          </div>
        </div>
      </aside>
      <main>
        <header>
          <span>
            Workspace <span className="slash">/</span> <b>{section.name}</b>
          </span>
          <div className="header-tools">
            <QuickSearch
              ref={quickNav}
              data={data}
              navigate={navigate}
              openAction={open}
              recentPages={recentPages}
            />
            <QuickActionMenu open={open} navigate={navigate} />
            <NotificationCenter data={data} navigate={navigate} />
            <UpdateStatusBadge />
            <span
              className="save-indicator"
              role="status"
              aria-live="polite"
              title={
                savedAt ? savedAt.toLocaleString() : "Loaded from this device"
              }
            >
              <span className="status-dot" />
              {savedAt ? "Saved just now" : "Saved locally"}
            </span>
            <span className="header-avatar">{bakeryInitial}</span>
          </div>
        </header>
        <div className="content">
          {error && !modal && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <div className="page-title">
            <div>
              <h1 id="workspace-title" tabIndex={-1}>
                {info.label}
              </h1>
              <p>{info.description}</p>
            </div>
            <div className="page-actions">
              <button
                className={
                  pinnedPages.includes(page) ? "pin-page pinned" : "pin-page"
                }
                onClick={() => togglePinnedPage(page)}
                aria-label={`${pinnedPages.includes(page) ? "Unpin" : "Pin"} ${info.label}`}
                title="Pin this page"
              >
                <Star
                  size={16}
                  fill={pinnedPages.includes(page) ? "currentColor" : "none"}
                />
              </button>
              {info.action && (
                <button
                  className="primary"
                  onClick={() =>
                    open(
                      info.modal,
                      page === "Packaging" ? { type: "packaging" } : undefined,
                    )
                  }
                >
                  <Plus size={17} />
                  {info.action}
                </button>
              )}
            </div>
          </div>
          {section.pages.length > 1 && (
            <nav
              className="workspace-tabs"
              aria-label={section.name + " pages"}
            >
              {sectionTabs.map((name) => (
                <button
                  key={name}
                  aria-current={page === name ? "page" : undefined}
                  className={page === name ? "active" : ""}
                  onClick={() => navigate(name)}
                >
                  {pages[name].label}
                </button>
              ))}
              {!!toolGroups.length && (
                <select
                  className={activeTool ? "active" : ""}
                  aria-label={`More ${section.name.toLowerCase()} pages`}
                  value={activeTool}
                  onChange={(event) => navigate(event.target.value)}
                >
                  <option value="" disabled>
                    More {section.name.toLowerCase()} tools…
                  </option>
                  {toolGroups.map(([label, names]) => (
                    <optgroup key={label} label={label}>
                      {names.map((name) => (
                        <option value={name} key={name}>
                          {pages[name].label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              )}
            </nav>
          )}
          <PinnedShortcuts
            pinned={pinnedPages}
            recent={recentPages}
            navigate={navigate}
            onUnpin={togglePinnedPage}
          />
          {info.next &&
            appearance.showTips &&
            (page !== "Orders" || !routeContext.orderId) && (
              <div className="workflow-handoff">
                <span>
                  {info.nextMessage || `Next in ${sectionFor(info.next).name}`}
                </span>
                <button
                  className="text-button"
                  onClick={() => navigate(info.next)}
                >
                  {info.nextLabel}
                  <ArrowUpRight size={15} />
                </button>
              </div>
            )}
          {page === "Tutorial" ? (
            <TutorialWorkspace
              navigate={navigate}
              startTour={() => setShowTutorial(true)}
            />
          ) : page === "User guide" ? (
            <Suspense fallback={<p className="panel empty">Opening guide…</p>}>
              <UserGuideWorkspace navigate={navigate} />
            </Suspense>
          ) : page === "Help & support" ? (
            <SupportWorkspace data={data} page={page} />
          ) : ownerToolkitPages.includes(page) ? (
            <Suspense
              fallback={<p className="panel empty">Opening owner tools…</p>}
            >
              <OwnerToolkitWorkspace
                data={data}
                save={save}
                page={page}
                navigate={navigate}
              />
            </Suspense>
          ) : page === "Customers" ? (
            <CustomerWorkspace data={data} save={save} navigate={navigate} />
          ) : page === "Documents" ? (
            <DocumentWorkspace data={data} context={routeContext} />
          ) : page === "Batch traceability" ? (
            <TraceabilityWorkspace data={data} />
          ) : page === "Business profile" ? (
            <BusinessProfileWorkspace data={data} save={save} />
          ) : page === "App customization" ? (
            <AppCustomizationWorkspace data={data} save={save} />
          ) : page === "Data cleanup" ? (
            <DataCleanupWorkspace data={data} save={save} navigate={navigate} />
          ) : page === "Expenses" ? (
            <ExpenseWorkspace data={data} save={save} open={open} />
          ) : [
              "Order fit",
              "Pickup windows",
              "Test batches",
              "Price preview",
            ].includes(page) ? (
            <HomeBakeryToolsWorkspace
              key={routeKey}
              page={page}
              data={data}
              save={save}
              navigate={navigate}
              context={routeContext}
            />
          ) : page === "Pricing desk" ? (
            <PricingDeskWorkspace
              key={routeKey}
              data={data}
              save={save}
              navigate={navigate}
              initialRecipeId={routeContext.recipeId}
            />
          ) : page === "Start a bakery" ? (
            <HomeBakeryLaunchWorkspace
              data={data}
              save={save}
              navigate={navigate}
            />
          ) : page === "Owner desk" ? (
            <OwnerDecisionWorkspace
              data={data}
              save={save}
              navigate={navigate}
            />
          ) : page === "Goals & tasks" ? (
            <OwnerCommandCenter data={data} save={save} />
          ) : page === "App updates" ? (
            <UpdateWorkspace />
          ) : businessIntelligencePages.includes(page) ? (
            <Suspense
              fallback={
                <p className="panel empty">Opening owner intelligence…</p>
              }
            >
              <BusinessIntelligenceWorkspace
                data={data}
                save={save}
                page={page}
                navigate={navigate}
                restoreData={(next) => save(next, true)}
              />
            </Suspense>
          ) : bakeryOperationsPages.includes(page) ? (
            <Suspense
              fallback={
                <p className="panel empty">Opening bakery operations…</p>
              }
            >
              <BakeryOperationsWorkspace
                data={data}
                save={save}
                page={page}
                open={open}
                navigate={navigate}
              />
            </Suspense>
          ) : [
              "Daily snapshot",
              "Use soon",
              "Packing",
              "Batch yields",
              "Seasonal plans",
            ].includes(page) ? (
            <OwnerEnhancements
              key={routeKey}
              data={data}
              save={save}
              page={page}
              navigate={navigate}
              orderId={routeContext.orderId}
            />
          ) : [
              "Calendar",
              "Prep sheets",
              "Inventory lots",
              "Supplier prices",
              "Payments",
              "Receivables",
              "Tax report",
              "Waste analysis",
              "Owner forecast",
              "Security",
            ].includes(page) ? (
            <OwnerWorkspace
              key={routeKey}
              navigate={navigate}
              context={routeContext}
              data={data}
              save={save}
              page={page}
              lockConfig={lockConfig}
              setLockConfig={setLockConfig}
              lockNow={() => setLocked(true)}
            />
          ) : page === "Tax settings" ? (
            <section className="panel planning-form">
              <h2>Purchase tax defaults</h2>
              <dl>
                <dt>Food</dt>
                <dd>{data.taxRates.food}%</dd>
                <dt>Other</dt>
                <dd>{data.taxRates.other}%</dd>
              </dl>
              <h2>Customer sales tax</h2>
              <p>
                Default for new quotes and direct sales:{" "}
                <b>{data.salesTaxRate}%</b>. Recipe selling prices are treated
                as before-tax prices for new direct sales.
              </p>
              <p>
                Purchase defaults apply to new items. Customer sales tax is
                separate. Existing items, quotes, orders and sales retain their
                saved treatment.
              </p>
              <button
                className="secondary"
                onClick={() => navigate("Ingredients")}
              >
                Manage purchase prices
              </button>
            </section>
          ) : [
              "Orders",
              "Shopping list",
              "Waste & expiry",
              "Recipe scaling",
              "Backups",
            ].includes(page) ? (
            <BakeryTools
              key={routeKey}
              data={data}
              save={save}
              page={page}
              open={open}
              navigate={navigate}
              context={routeContext}
              restore={restore}
            />
          ) : ["Inventory dashboard", "Quotes", "Daily planner"].includes(
              page,
            ) ? (
            <PlanningWorkspace
              key={routeKey}
              data={data}
              save={save}
              open={open}
              tab={page}
              navigate={navigate}
              context={routeContext}
            />
          ) : [
              "Inventory",
              "Product stock",
              "Can make",
              "Cost settings",
            ].includes(page) ? (
            <Operations data={data} save={save} open={open} tab={page} />
          ) : page === "Overview" ? (
            <>
              <div className="section-top">
                <h2>
                  Business overview <span className="pill">MONTHLY</span>
                </h2>
                <input
                  aria-label="Reporting month"
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                />
              </div>
              <Dashboard
                data={data}
                month={month}
                save={save}
                navigate={navigate}
              />
              {dashboardConfig.showRecent && (
                <section className="panel transactions">
                  <div className="panel-heading">
                    <div>
                      <h2>The latest in your bakery</h2>
                      <p>Your sales and expenses, all in one place.</p>
                    </div>
                    <button
                      className="secondary"
                      onClick={() => open("expense")}
                    >
                      <Plus size={16} />
                      Add expense
                    </button>
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th>DESCRIPTION</th>
                        <th>DATE</th>
                        <th>TYPE</th>
                        <th>AMOUNT</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {monthActivity.slice(0, visibleActivity).map((s) => (
                        <tr key={s.id}>
                          <td>
                            <b>{s.name}</b>
                            {s.quantity && (
                              <small>
                                {s.quantity} sold
                                {s.orderType ? ` · ${s.orderType}` : ""}
                                {["unpaid", "partial"].includes(s.paymentStatus)
                                  ? " · Payment due"
                                  : ""}
                              </small>
                            )}
                            {s.net != null && (
                              <small>
                                Before tax {money(s.net)} · Sales tax{" "}
                                {money(s.tax || 0)}
                              </small>
                            )}
                          </td>
                          <td>{s.date}</td>
                          <td>
                            <span
                              className={
                                "tag " + (s.type === "Sale" ? "sage" : "")
                              }
                            >
                              {s.type}
                            </span>
                          </td>
                          <td>{money(s.total ?? s.amount)}</td>
                          <td>
                            {s.type === "Sale" &&
                              ["unpaid", "partial"].includes(
                                s.paymentStatus,
                              ) && (
                                <button
                                  className="secondary"
                                  onClick={() => navigate("Receivables")}
                                >
                                  Collect
                                </button>
                              )}
                            {s.type === "Expense" && (
                              <button
                                className="secondary"
                                onClick={() => open("expense", s)}
                              >
                                Edit
                              </button>
                            )}
                            <button
                              aria-label="Delete transaction"
                              disabled={!!(s.orderId || s.wasteId)}
                              title={
                                s.orderId || s.wasteId
                                  ? "Linked order and waste records are retained for stock consistency"
                                  : "Delete transaction"
                              }
                              className="icon-button"
                              onClick={() => {
                                if (confirm("Delete this transaction?"))
                                  saveWithUndo(
                                    {
                                      ...data,
                                      products: s.stockTracked
                                        ? {
                                            ...data.products,
                                            [s.recipeId]: {
                                              quantity:
                                                (data.products[s.recipeId]
                                                  ?.quantity || 0) + s.quantity,
                                              value:
                                                (data.products[s.recipeId]
                                                  ?.value || 0) + s.cost,
                                            },
                                          }
                                        : data.products,
                                      productLots: s.stockTracked
                                        ? restoreProductLots(
                                            data.productLots || [],
                                            s.productLotUsage,
                                          )
                                        : data.productLots,
                                      sales: data.sales.filter(
                                        (x) => x.id !== s.id,
                                      ),
                                      expenses: data.expenses.filter(
                                        (x) => x.id !== s.id,
                                      ),
                                    },
                                    `${s.type} deleted.`,
                                  );
                              }}
                            >
                              <Trash2 size={15} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {monthActivity.length > visibleActivity && (
                    <div className="activity-load-more">
                      <button
                        className="secondary"
                        onClick={() =>
                          setVisibleActivity((count) => count + 50)
                        }
                      >
                        Show 50 more transactions
                      </button>
                      <small>
                        Showing {visibleActivity} of {monthActivity.length}
                      </small>
                    </div>
                  )}
                  {!sales.length && !expenses.length && (
                    <div className="empty">
                      <span>✧</span>
                      <h3>A fresh page for your business</h3>
                      <p>
                        Record your first sale or expense to see your month take
                        shape.
                      </p>
                    </div>
                  )}
                </section>
              )}
              <div className="footer-note">
                A pinch of planning. A whole lot of possibility.
              </div>
            </>
          ) : (
            <CatalogWorkspace
              key={page}
              data={data}
              navigate={navigate}
              page={page}
              open={open}
              recipeCost={cost}
              save={save}
              removeRecipe={(recipe) => {
                try {
                  saveWithUndo(
                    removeRecipe(data, recipe.id),
                    `${recipe.name} removed.`,
                  );
                } catch (err) {
                  setError(err.message);
                }
              }}
            />
          )}
        </div>
      </main>
      <UndoToast
        value={undo}
        onUndo={() => {
          if (undo?.after === currentWorkspace.current) save(undo.previous);
          else setUndo(null);
        }}
        onClose={() => setUndo(null)}
      />
      {modal && (
        <div className="overlay">
          <section
            className={`modal ${modal.type === "recipe" ? "recipe-modal" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            onKeyDown={(e) => {
              if (e.key === "Escape") closeModal();
              if (e.key === "Tab") {
                const nodes = e.currentTarget.querySelectorAll(
                  "button:not(:disabled), input:not([hidden]), select, textarea",
                );
                const first = nodes[0],
                  last = nodes[nodes.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                  e.preventDefault();
                  last?.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                  e.preventDefault();
                  first?.focus();
                }
              }
            }}
          >
            <div className="panel-heading">
              <h2 id="modal-title">
                {modal.type === "tax"
                  ? "Tax settings"
                  : modal.type === "item"
                    ? "Ingredient & packaging details"
                    : modal.type === "recipe"
                      ? "Recipe studio"
                      : modal.type === "sale"
                        ? "Record a sale"
                        : modal.value?.id
                          ? "Edit expense"
                          : "Record an expense"}
                {modalDirty ? " • Unsaved draft" : ""}
              </h2>
              <button
                className="icon-button"
                aria-label="Close"
                onClick={closeModal}
              >
                <X />
              </button>
            </div>
            <form onSubmit={submit} onInput={saveModalDraft}>
              {modalDraftSaved === false && (
                <p className="hint" role="status">
                  Draft autosave is unavailable. Save this form before closing
                  to keep your changes.
                </p>
              )}
              {modal.restoredDraft && modalDraftSaved !== false && (
                <p className="draft-status">Recovered your autosaved draft.</p>
              )}
              {modal.type === "tax" ? (
                <>
                  <p className="hint">
                    Saved defaults for new purchases. Existing items and sales
                    retain their rates; edit an item to change its purchase tax.
                  </p>
                  <h3>Purchase-tax defaults</h3>
                  <label>
                    Food purchase tax (%)
                    <input
                      name="food"
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      defaultValue={data.taxRates.food}
                      required
                    />
                  </label>
                  <label>
                    Other purchase tax (%)
                    <input
                      name="other"
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      defaultValue={data.taxRates.other}
                      required
                    />
                  </label>
                  <label className="tax-apply-check">
                    <input name="applyPurchaseRates" type="checkbox" />
                    <span>
                      Update the saved rate on existing inventory items
                      <small>
                        Each item keeps its current Added, Included, or Exempt
                        treatment. Exempt items remain exempt.
                      </small>
                    </span>
                  </label>
                  <div className="conversion-box">
                    <h3>Customer sales tax</h3>
                    <p>
                      Separate from tax paid on ingredients. Used for new quotes
                      and direct sales. Recipe selling prices are treated as
                      before-tax prices for new direct sales.
                    </p>
                    <label>
                      Default customer sales tax (%)
                      <input
                        name="salesTaxRate"
                        type="number"
                        min="0"
                        max="100"
                        step="any"
                        defaultValue={data.salesTaxRate}
                        required
                      />
                    </label>
                    <p className="hint">
                      This does not change saved quotes, accepted orders,
                      historical sales or finished-stock costs.
                    </p>
                  </div>
                </>
              ) : modal.type === "item" ? (
                <ItemFields item={modal.value} taxRates={data.taxRates} />
              ) : modal.type === "recipe" ? (
                <RecipeFields
                  recipe={modal.value}
                  items={data.items}
                  data={data}
                  save={save}
                />
              ) : modal.type === "sale" ? (
                <SaleFields data={data} />
              ) : (
                <ExpenseFields expense={modal.value} />
              )}
              {error && <div className="error">{error}</div>}
              <div className="modal-actions">
                {modal.type === "item" && modal.value?.id && (
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => deleteInventoryItem(modal.value)}
                  >
                    Delete item
                  </button>
                )}
                <button
                  type="button"
                  className="secondary"
                  onClick={closeModal}
                >
                  Cancel
                </button>
                <button className="primary" type="submit">
                  Save {modal.type === "item" ? "item" : modal.type}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {showTutorial && (
        <GuidedTutorial navigate={navigate} onClose={closeTutorial} />
      )}
      {showBackToTop && (
        <button
          className="back-to-top no-print"
          aria-label="Back to top"
          title="Back to top"
          onClick={() =>
            window.scrollTo({
              top: 0,
              behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                .matches
                ? "auto"
                : "smooth",
            })
          }
        >
          ↑
        </button>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
