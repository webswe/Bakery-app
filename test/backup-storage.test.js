import assert from "node:assert/strict";
import test from "node:test";
import {
  parseWorkspaceBackup,
  persistWorkspace,
  readBackups,
  readStoredWorkspace,
  storageKey,
  unreadableWorkspaceKey,
  validateWorkspaceBackup,
} from "../src/backupStorage.js";

class MemoryStorage {
  constructor(values = {}, failKey = "") {
    this.values = new Map(Object.entries(values));
    this.failKey = failKey;
  }

  getItem(key) {
    return this.values.get(key) ?? null;
  }

  setItem(key, value) {
    if (key === this.failKey) throw Error("Storage quota exceeded");
    this.values.set(key, String(value));
  }

  removeItem(key) {
    this.values.delete(key);
  }
}

test("a damaged backup index does not block saving the active workspace", () => {
  const storage = new MemoryStorage({
    [storageKey]: JSON.stringify({ items: [{ id: "old" }] }),
    "bakery-ledger-backups-v1": "{not-json",
  });
  const next = { items: [{ id: "new" }] };
  persistWorkspace(storage, next, "2026-11-17");
  assert.deepEqual(JSON.parse(storage.getItem(storageKey)), next);
  assert.equal(
    storage.getItem("bakery-ledger-backups-unreadable-v1"),
    "{not-json",
  );
  assert.equal(readBackups(storage).length, 1);
});

test("backup quota failures do not discard the newly saved workspace", () => {
  const storage = new MemoryStorage(
    { [storageKey]: JSON.stringify({ items: [{ id: "old" }] }) },
    "bakery-ledger-backups-v1",
  );
  const next = { items: [{ id: "new" }] };
  persistWorkspace(storage, next, "2026-11-17");
  assert.deepEqual(JSON.parse(storage.getItem(storageKey)), next);
});

test("an unreadable active workspace still requires an explicit restore", () => {
  const storage = new MemoryStorage({ [storageKey]: "{broken" });
  assert.throws(
    () => persistWorkspace(storage, { items: [] }, "2026-11-17"),
    /restore a valid backup/i,
  );
  assert.equal(storage.getItem(storageKey), "{broken");
});

test("import validation keeps legacy fields and rejects unknown units", () => {
  const backup = {
    items: [{ id: "flour", name: "Flour", unit: "g", amount: 500, price: 2 }],
    recipes: [
      { yield: 8, lines: [{ itemId: "flour", amount: 100, unit: "g" }] },
    ],
    sales: [],
    expenses: [],
    legacyField: { keep: true },
  };
  assert.deepEqual(parseWorkspaceBackup(JSON.stringify(backup)), backup);
  backup.items[0].unit = "constructor";
  assert.throws(
    () => parseWorkspaceBackup(JSON.stringify(backup)),
    /Invalid ingredient/,
  );
});

const day = "2026-11-28";
const backupKey = "bakery-ledger-backups-v1";
const currentLedger = {
  items: [],
  recipes: [],
  sales: [],
  expenses: [],
  note: "working",
};
const restoredLedger = { ...currentLedger, note: "from backup" };

test("only a missing active workspace is treated as a new install", () => {
  assert.deepEqual(readStoredWorkspace(new MemoryStorage()), {
    data: null,
    raw: null,
  });
  for (const raw of [
    "",
    "{bad",
    "null",
    "[]",
    "{}",
    '{ "items": [null] }',
    '{ "items": [], "orders": {} }',
  ]) {
    const storage = new MemoryStorage({ [storageKey]: raw });
    assert.throws(() => readStoredWorkspace(storage), /could not be read/);
    assert.throws(
      () => persistWorkspace(storage, currentLedger, day),
      /restore a valid backup/i,
    );
    assert.equal(storage.getItem(storageKey), raw);
  }

  const legacy = JSON.stringify({ items: [], legacySetting: "keep" });
  assert.deepEqual(
    readStoredWorkspace(new MemoryStorage({ [storageKey]: legacy })),
    { data: JSON.parse(legacy), raw: legacy },
  );
});

test("mixed backup history cannot turn a successful active save into a failure", () => {
  const history = JSON.stringify([
    null,
    { day: "2026-11-27", data: currentLedger },
  ]);
  const storage = new MemoryStorage({
    [storageKey]: JSON.stringify(currentLedger),
    [backupKey]: history,
  });
  const raw = persistWorkspace(storage, restoredLedger, day);
  assert.equal(raw, storage.getItem(storageKey));
  assert.equal(storage.getItem("bakery-ledger-backups-unreadable-v1"), history);
  assert.deepEqual(
    readBackups(storage).map((snapshot) => snapshot.day),
    ["2026-11-27", day],
  );
});

test("restore preserves present work even when there is already a daily snapshot", () => {
  const raw = JSON.stringify(currentLedger);
  const storage = new MemoryStorage({
    [storageKey]: raw,
    [backupKey]: JSON.stringify([
      { day, data: { items: [], note: "earlier today" } },
    ]),
  });
  persistWorkspace(storage, restoredLedger, day, true, raw);
  assert.deepEqual(readStoredWorkspace(storage).data, restoredLedger);
  const snapshots = readBackups(storage);
  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[1].beforeRestore, true);
  assert.deepEqual(snapshots[1].data, currentLedger);
});

test("explicit recovery keeps the original unreadable bytes", () => {
  const raw = "{bad";
  const storage = new MemoryStorage({ [storageKey]: raw });
  persistWorkspace(storage, restoredLedger, day, true, raw);
  assert.equal(storage.getItem(unreadableWorkspaceKey), raw);
  assert.deepEqual(readStoredWorkspace(storage).data, restoredLedger);
});

test("stale windows cannot replace the active workspace or create new checkpoints", () => {
  const raw = JSON.stringify(currentLedger);
  const storage = new MemoryStorage({ [storageKey]: raw });
  const newer = persistWorkspace(
    storage,
    { ...currentLedger, note: "new save" },
    day,
    false,
    raw,
  );
  for (const restoring of [false, true])
    assert.throws(
      () => persistWorkspace(storage, restoredLedger, day, restoring, raw),
      /changed in another window/,
    );
  assert.equal(storage.getItem(storageKey), newer);
  assert.equal(
    readBackups(storage).some((snapshot) => snapshot.beforeRestore),
    false,
  );
});

test("a failed restore keeps the active data and the preceding restore point", () => {
  const storage = new MemoryStorage({
    [storageKey]: JSON.stringify(currentLedger),
  });
  const raw = persistWorkspace(storage, restoredLedger, day, true);
  storage.failKey = storageKey;
  assert.throws(
    () => persistWorkspace(storage, currentLedger, day, true, raw),
    /Could not save/,
  );
  assert.equal(storage.getItem(storageKey), raw);
  assert.deepEqual(
    readBackups(storage).find((snapshot) => snapshot.beforeRestore).data,
    currentLedger,
  );
});

test("a backup with a recipe that still needs a unit conversion is restorable", () => {
  const file = {
    ...currentLedger,
    items: [{ id: "flour", name: "Flour", unit: "g", amount: 1000, price: 4 }],
    recipes: [
      {
        id: "bread",
        yield: 6,
        lines: [{ itemId: "flour", amount: 2, unit: "cup" }],
      },
    ],
  };
  assert.deepEqual(validateWorkspaceBackup(file), file);
});
