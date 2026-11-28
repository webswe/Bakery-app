import React, { useState } from "react";
import { migrateData } from "./analytics.js";
import {
  persistWorkspace,
  readBackups,
  storageKey,
  validateWorkspaceBackup,
} from "./backupStorage.js";
import { readOptionalStorage } from "./optionalWorkspaceStorage.js";
import { decryptWorkspace } from "./secureBackup.js";
import { readWorkspaceLock } from "./security.js";
import { downloadBlob, localDay } from "./uiFormatters.js";
import WorkspaceLockScreen from "./WorkspaceLockScreen.jsx";

export default function WorkspaceRecovery({ message }) {
  const [lock] = useState(() => readWorkspaceLock(localStorage));
  const [unlocked, setUnlocked] = useState(false);
  if (lock && !unlocked)
    return (
      <WorkspaceLockScreen config={lock} onUnlock={() => setUnlocked(true)} />
    );
  return <RecoveryOptions message={message} />;
}

function RecoveryOptions({ message }) {
  const [raw] = useState(() => readOptionalStorage(localStorage, storageKey));
  const [snapshots] = useState(() => {
    try {
      return [...readBackups(localStorage)].reverse();
    } catch {
      return [];
    }
  });
  const [password, setPassword] = useState("");
  const [review, setReview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const desktop = window.bakeryDesktop;

  async function chooseBackup(read) {
    setBusy(true);
    setProblem("");
    setReview(null);
    try {
      const choice = await read();
      if (choice) {
        setReview({
          label: choice.label,
          data: validateWorkspaceBackup(choice.data),
        });
      }
    } catch (error) {
      setProblem(error.message);
    } finally {
      setBusy(false);
    }
  }

  function chooseFile(event) {
    const file = event.currentTarget.files[0];
    event.currentTarget.value = "";
    if (!file) return;
    chooseBackup(async () => {
      const source = await file.text();
      const data = file.name.toLowerCase().endsWith(".bkl")
        ? await decryptWorkspace(source, password)
        : JSON.parse(source);
      return { label: file.name, data };
    });
  }

  function restore() {
    if (!review) return;
    setProblem("");
    try {
      persistWorkspace(
        localStorage,
        migrateData(review.data),
        localDay(),
        true,
        raw,
      );
      window.location.reload();
    } catch (error) {
      setProblem(error.message);
    }
  }

  return (
    <main className="recovery-screen">
      <section
        className="panel planning-form recovery-card"
        aria-labelledby="recovery-title"
      >
        <span className="eyebrow">WORKSPACE RECOVERY</span>
        <h1 id="recovery-title">Recover your workspace</h1>
        <p>
          The app paused while opening your data. You can download the current
          file or open a backup.
        </p>
        <p className="error" role="alert">
          {message}
        </p>
        <div className="recovery-actions">
          <button
            className="secondary"
            onClick={() => window.location.reload()}
          >
            Retry opening workspace
          </button>
          {raw !== null && (
            <button
              className="secondary"
              onClick={() =>
                downloadBlob(
                  `bakery-ledger-recovery-${localDay()}.json`,
                  raw,
                  "application/json",
                )
              }
            >
              Download current data
            </button>
          )}
        </div>
        <fieldset>
          <legend>Choose a backup</legend>
          <label>
            Local restore point
            <select
              disabled={busy || !snapshots.length}
              value=""
              onChange={(event) => {
                const snapshot = snapshots[Number(event.target.value)];
                if (snapshot)
                  chooseBackup(() => ({
                    label: snapshotLabel(snapshot),
                    data: snapshot.data,
                  }));
              }}
            >
              <option value="">
                {snapshots.length
                  ? "Choose a restore point"
                  : "No local restore points"}
              </option>
              {snapshots.map((snapshot, index) => (
                <option key={index} value={index}>
                  {snapshotLabel(snapshot)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Password for a .bkl backup
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <label>
            Open a JSON or password-protected backup
            <input
              type="file"
              accept=".json,.bkl,application/json"
              onChange={chooseFile}
              disabled={busy}
            />
          </label>
          {desktop?.restoreDeviceBackup && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                chooseBackup(async () => {
                  const result = await desktop.restoreDeviceBackup();
                  return result
                    ? { label: "Daily device backup", data: result.workspace }
                    : null;
                })
              }
            >
              Open a daily device backup
            </button>
          )}
        </fieldset>
        {review && (
          <div className="conversion-box">
            <p>
              Ready to restore <strong>{review.label}</strong>.
            </p>
            <p className="hint">
              {review.data.recipes?.length ?? 0} recipes,{" "}
              {review.data.sales?.length ?? 0} sales, and{" "}
              {review.data.items?.length ?? 0} inventory items. The restore will
              replace the active workspace after preserving its current data.
            </p>
            <div className="planning-actions">
              <button className="primary" onClick={restore}>
                Restore selected backup
              </button>
              <button className="secondary" onClick={() => setReview(null)}>
                Cancel restore
              </button>
            </div>
          </div>
        )}
        {busy && <p role="status">Checking the backup…</p>}
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
      </section>
    </main>
  );
}

function snapshotLabel(snapshot) {
  return snapshot.beforeRestore
    ? "Before the last restore"
    : `Before changes on ${snapshot.day}`;
}
