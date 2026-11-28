import { units } from "./costing.js";

export const storageKey = "bakery-ledger-v1";
export const unreadableWorkspaceKey = "bakery-ledger-unreadable-v1";
const backupKey = "bakery-ledger-backups-v1";
const unreadableBackupKey = "bakery-ledger-backups-unreadable-v1";
const beforeRestoreKey = "bakery-ledger-before-restore-v1";
const backupLimit = 14;
const backupBudget = 1_500_000;
const coreCollections = ["items", "recipes", "sales", "expenses"];
const historyCollections = [
  "orders",
  "quotes",
  "payments",
  "customers",
  "productionPlans",
  "productionBatches",
  "productLots",
  "inventoryLots",
  "purchaseHistory",
];
const isRecord = (value) =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));

function isWorkspace(value) {
  return (
    isRecord(value) &&
    coreCollections.some((key) => Array.isArray(value[key])) &&
    coreCollections.every(
      (key) =>
        value[key] === undefined ||
        (Array.isArray(value[key]) && value[key].every(isRecord)),
    ) &&
    historyCollections.every(
      (key) =>
        value[key] == null ||
        (Array.isArray(value[key]) && value[key].every(isRecord)),
    )
  );
}

function parseSavedWorkspace(raw) {
  if (raw === null) return null;
  const workspace = JSON.parse(raw);
  if (!isWorkspace(workspace)) throw Error("Unexpected workspace format.");
  return workspace;
}

export function readStoredWorkspace(storage) {
  try {
    const raw = storage.getItem(storageKey);
    return { data: parseSavedWorkspace(raw), raw };
  } catch (cause) {
    throw Error(
      "Saved workspace data could not be read. Choose a backup to recover it.",
      { cause },
    );
  }
}

function isSnapshot(value) {
  return (
    isRecord(value) &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.day || "") &&
    isWorkspace(value.data)
  );
}

function inspectHistory(raw) {
  if (raw === null) return { snapshots: [], damaged: false };
  try {
    const history = JSON.parse(raw);
    if (Array.isArray(history)) {
      const snapshots = history.filter(isSnapshot);
      return { snapshots, damaged: snapshots.length !== history.length };
    }
  } catch {
    // A damaged index must be isolated from the active workspace.
  }
  return { snapshots: [], damaged: true };
}

export function readBackups(storage) {
  const { snapshots } = inspectHistory(storage.getItem(backupKey));
  try {
    const checkpoint = JSON.parse(storage.getItem(beforeRestoreKey));
    if (isSnapshot(checkpoint))
      return [...snapshots, { ...checkpoint, beforeRestore: true }];
  } catch {
    // A damaged checkpoint does not invalidate other restore points.
  }
  return snapshots;
}

function compactBackups(list) {
  const next = list.slice(-backupLimit);
  while (next.length > 1 && JSON.stringify(next).length > backupBudget)
    next.shift();
  return next;
}

function saveDailyHistory(storage, data, day) {
  try {
    const raw = storage.getItem(backupKey);
    const { snapshots, damaged } = inspectHistory(raw);
    if (snapshots.some((backup) => backup.day === day)) return;
    if (damaged) storage.setItem(unreadableBackupKey, raw);
    const next = compactBackups([
      ...snapshots,
      { day, savedAt: new Date().toISOString(), data },
    ]);
    try {
      storage.setItem(backupKey, JSON.stringify(next));
    } catch {
      storage.setItem(backupKey, JSON.stringify(next.slice(-1)));
    }
  } catch {
    // History is best effort once the active workspace has been saved.
  }
}

export function persistWorkspace(
  storage,
  next,
  day,
  restoring = false,
  expectedRaw,
) {
  if (!isWorkspace(next)) throw Error("Could not save an invalid workspace.");
  const serialized = JSON.stringify(next);
  const previous = storage.getItem(storageKey);
  if (expectedRaw !== undefined && previous !== expectedRaw)
    throw Error(
      "The workspace changed in another window. Reload before saving or restoring.",
    );

  let old = null;
  try {
    old = parseSavedWorkspace(previous);
  } catch {
    if (!restoring)
      throw Error(
        "Saved workspace is unreadable. Restore a valid backup before saving.",
      );
  }

  let checkpointKey;
  let priorCheckpoint;
  if (restoring && previous !== null) {
    checkpointKey = old ? beforeRestoreKey : unreadableWorkspaceKey;
    try {
      priorCheckpoint = storage.getItem(checkpointKey);
      const checkpoint = old
        ? JSON.stringify({ day, savedAt: new Date().toISOString(), data: old })
        : previous;
      storage.setItem(checkpointKey, checkpoint);
    } catch (cause) {
      throw Error(
        "Restore paused because the current data could not be preserved. Download a copy and free space before trying again.",
        { cause },
      );
    }
  }

  try {
    storage.setItem(storageKey, serialized);
  } catch (cause) {
    if (checkpointKey) {
      try {
        if (priorCheckpoint === null) storage.removeItem(checkpointKey);
        else storage.setItem(checkpointKey, priorCheckpoint);
      } catch {
        // The active workspace remains the source of truth.
      }
    }
    throw Error(
      "Could not save the workspace. Check available storage and try again.",
      { cause },
    );
  }

  if (!restoring && old) saveDailyHistory(storage, old, day);
  return serialized;
}

const finiteAmount = (value) =>
  value !== null && value !== "" && Number.isFinite(Number(value));

export function validateWorkspaceBackup(backup) {
  if (!isWorkspace(backup))
    throw Error("This is not a valid Bakery Ledger backup.");
  for (const item of backup.items || []) {
    if (
      !item.id ||
      !item.name ||
      !Object.hasOwn(units, item.unit) ||
      !finiteAmount(item.amount) ||
      !(item.amount > 0) ||
      !finiteAmount(item.price) ||
      !(item.price >= 0)
    )
      throw Error("Invalid ingredient in this backup.");
  }
  for (const recipe of backup.recipes || []) {
    if (
      !finiteAmount(recipe.yield) ||
      !(recipe.yield > 0) ||
      !Array.isArray(recipe.lines) ||
      !recipe.lines.every(
        (line) =>
          isRecord(line) &&
          line.itemId &&
          Object.hasOwn(units, line.unit) &&
          finiteAmount(line.amount) &&
          line.amount > 0,
      )
    )
      throw Error("Invalid recipe in this backup.");
  }
  return backup;
}

export function parseWorkspaceBackup(text) {
  return validateWorkspaceBackup(JSON.parse(text));
}
