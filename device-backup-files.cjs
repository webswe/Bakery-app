const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

async function writeDeviceBackup(folder, day, encrypted) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error("Invalid backup date.");
  await fs.mkdir(folder, { recursive: true });
  const target = path.join(folder, `Bakery-Ledger-device-${day}.bkl-device`);
  const staged = `${target}.${randomUUID()}.tmp`;
  const file = await fs.open(staged, "wx");
  try {
    try {
      await file.writeFile(encrypted);
      await file.sync();
    } finally {
      await file.close();
    }
    await fs.rename(staged, target);
  } catch (error) {
    await fs.unlink(staged).catch(() => {});
    throw error;
  }

  let kept = 1;
  try {
    const files = (await fs.readdir(folder))
      .filter((name) =>
        /^Bakery-Ledger-device-\d{4}-\d{2}-\d{2}\.bkl-device$/.test(name),
      )
      .sort();
    kept = files.length;
    for (const old of files.slice(0, -30)) {
      if (path.join(folder, old) === target) continue;
      await fs.unlink(path.join(folder, old));
      kept -= 1;
    }
  } catch {
    // A rotation failure must not invalidate an already committed backup.
  }
  return { path: target, kept };
}

module.exports = { writeDeviceBackup };
