import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import backups from "../device-backup-files.cjs";

const day = "2026-11-28";

test("device backup writes replace an existing file only after staging succeeds", async (context) => {
  const folder = await mkdtemp(join(tmpdir(), "bakery-ledger-backup-"));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const original = await backups.writeDeviceBackup(
    folder,
    day,
    Buffer.from("first encrypted file"),
  );
  await assert.rejects(backups.writeDeviceBackup(folder, day, null));
  assert.equal(await readFile(original.path, "utf8"), "first encrypted file");
  const updated = await backups.writeDeviceBackup(
    folder,
    day,
    Buffer.from("new encrypted file"),
  );
  assert.equal(updated.path, original.path);
  assert.equal(await readFile(updated.path, "utf8"), "new encrypted file");
  assert.deepEqual(await readdir(folder), [
    "Bakery-Ledger-device-2026-11-28.bkl-device",
  ]);
});

test("device backup cleans up an incomplete write when the destination is unavailable", async (context) => {
  const folder = await mkdtemp(join(tmpdir(), "bakery-ledger-backup-"));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const name = "Bakery-Ledger-device-2026-11-28.bkl-device";
  await mkdir(join(folder, name));
  await assert.rejects(
    backups.writeDeviceBackup(folder, day, Buffer.from("encrypted")),
  );
  assert.deepEqual(await readdir(folder), [name]);
});
