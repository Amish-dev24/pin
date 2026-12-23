"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Tag = "repeated" | "sequential" | "common" | "keypad";
type Item = { pin: string; checked: boolean; notes: string; tags: Tag[] };
type Stats = { total: number; checked: number; remaining: number };

const PAGE_SIZE = 100;

export default function Home() {
  const router = useRouter();

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "checked" | "unchecked">("all");
  const [category, setCategory] = useState<
    "any" | "common" | "keypad" | "repeated" | "sequential"
  >("any");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<Item[]>([]);
  const [stats, setStats] = useState<Stats>({ total: 10000, checked: 0, remaining: 10000 });
  const [totalPages, setTotalPages] = useState(1);
  const [totalMatches, setTotalMatches] = useState(0);
  const [loading, setLoading] = useState(true);

  const [addValue, setAddValue] = useState("");
  // Signal that bumps each time a PIN is marked tried, so the lockout timer can arm itself.
  const [lockArm, setLockArm] = useState<{ pin: string; n: number }>({ pin: "", n: 0 });
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((msg: string, err = false) => {
    setToast({ msg, err });
    window.clearTimeout((showToast as any)._t);
    (showToast as any)._t = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      query,
      status,
      category,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    try {
      const res = await fetch(`/api/pins?${params.toString()}`);
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await res.json();
      setItems(data.items);
      setStats(data.stats);
      setTotalPages(data.totalPages);
      setTotalMatches(data.totalMatches);
      if (data.page !== page) setPage(data.page);
    } catch {
      showToast("Could not load PINs.", true);
    } finally {
      setLoading(false);
    }
  }, [query, status, category, page, router, showToast]);

  // Debounced reload when filters/search change.
  useEffect(() => {
    const t = setTimeout(load, query ? 220 : 0);
    return () => clearTimeout(t);
  }, [load]);

  // Reset to page 1 when a filter/search changes.
  useEffect(() => {
    setPage(1);
  }, [query, status, category]);

  async function toggle(pin: string, checked: boolean) {
    // optimistic
    setItems((prev) =>
      prev.map((it) => (it.pin === pin ? { ...it, checked } : it))
    );
    setStats((s) => ({
      ...s,
      checked: s.checked + (checked ? 1 : -1),
      remaining: s.remaining + (checked ? -1 : 1),
    }));
    try {
      const res = await fetch("/api/pins/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin, checked }),
      });
      if (!res.ok) throw new Error();
      // Arm the lockout timer after a PIN is tried (marked checked).
      if (checked) setLockArm((a) => ({ pin, n: a.n + 1 }));
      // If we're filtering by status, the row may need to drop out.
      if (status !== "all") load();
    } catch {
      showToast("Save failed — reverting.", true);
      load();
    }
  }

  async function saveNote(pin: string, notes: string) {
    try {
      await fetch("/api/pins/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin, notes }),
      });
    } catch {
      showToast("Note not saved.", true);
    }
  }

  async function addPin(e: React.FormEvent) {
    e.preventDefault();
    const v = addValue.trim();
    if (!/^[0-9]{1,4}$/.test(v)) {
      showToast("Enter 1–4 digits.", true);
      return;
    }
    const pin = v.padStart(4, "0");
    try {
      const res = await fetch("/api/pins/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin, checked: true }),
      });
      if (!res.ok) throw new Error();
      setAddValue("");
      setLockArm((a) => ({ pin, n: a.n + 1 }));
      showToast(`Marked ${pin} as checked.`);
      load();
    } catch {
      showToast("Could not add PIN.", true);
    }
  }

  async function onImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    showToast("Reading spreadsheet…");
    try {
      const XLSX = await import("xlsx");
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, raw: false });

      // Find the header row containing "PIN".
      let headerIdx = aoa.findIndex(
        (r) => Array.isArray(r) && r.some((c) => String(c).trim().toLowerCase() === "pin")
      );
      if (headerIdx < 0) headerIdx = 4; // fallback to original layout
      const header = (aoa[headerIdx] || []).map((c) => String(c).trim().toLowerCase());
      const pinCol = header.indexOf("pin");
      const checkedCol = header.indexOf("checked");
      const notesCol = header.indexOf("notes");

      const rows: { pin: string; checked: boolean; notes: string }[] = [];
      for (let i = headerIdx + 1; i < aoa.length; i++) {
        const r = aoa[i];
        if (!r) continue;
        const rawPin = String(r[pinCol >= 0 ? pinCol : 1] ?? "").trim();
        if (!/^[0-9]{1,4}$/.test(rawPin)) continue;
        const checkedRaw =
          checkedCol >= 0 ? String(r[checkedCol] ?? "").trim() : "";
        const checked =
          checkedRaw === "\u2713" ||
          /^(x|yes|true|1|done|checked)$/i.test(checkedRaw);
        const notes = notesCol >= 0 ? String(r[notesCol] ?? "").trim() : "";
        rows.push({ pin: rawPin.padStart(4, "0"), checked, notes });
      }

      if (rows.length === 0) {
        showToast("No PIN rows found in that file.", true);
        return;
      }

      const res = await fetch("/api/pins/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows, mode: "merge" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast(`Imported ${data.imported} rows · ${data.checked} checked.`);
      load();
    } catch (err: any) {
      showToast(err?.message || "Import failed.", true);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const pct = stats.total ? Math.round((stats.checked / stats.total) * 100) : 0;

  return (
    <div className="container">
      <div className="topbar">
        <div className="brand">
          <div className="logo">#</div>
          <div>
            <h1>PIN Vault</h1>
            <p>Track every 4-digit PIN you&apos;ve tried</p>
          </div>
        </div>
        <button className="btn ghost" onClick={logout}>
          Sign out
        </button>
      </div>

      <div className="stats">
        <div className="stat">
          <div className="label">Total PINs</div>
          <div className="value">{stats.total.toLocaleString()}</div>
        </div>
        <div className="stat green">
          <div className="label">Checked</div>
          <div className="value">{stats.checked.toLocaleString()}</div>
          <div className="progress">
            <span style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="stat">
          <div className="label">Remaining</div>
          <div className="value">{stats.remaining.toLocaleString()}</div>
        </div>
      </div>

      <LockoutTimer
        armPin={lockArm.pin}
        armTick={lockArm.n}
        onDone={() => showToast("Lockout over — you can try again.")}
      />


      <div className="toolbar">
        <div className="search">
          <input
            type="search"
            inputMode="numeric"
            placeholder="Search PIN digits… e.g. 258 or 0000"
            value={query}
            onChange={(e) =>
              setQuery(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))
            }
          />
        </div>

        <div className="filters">
          <select value={status} onChange={(e) => setStatus(e.target.value as any)}>
            <option value="all">All status</option>
            <option value="checked">Checked only</option>
            <option value="unchecked">Unchecked only</option>
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as any)}
          >
            <option value="any">Any type</option>
            <option value="common">Common / weak</option>
            <option value="keypad">Keypad-easy</option>
            <option value="repeated">Repeated (1111)</option>
            <option value="sequential">Sequential (1234)</option>
          </select>
        </div>

        <form className="addform" onSubmit={addPin}>
          <input
            type="text"
            inputMode="numeric"
            placeholder="Add tried PIN"
            value={addValue}
            onChange={(e) =>
              setAddValue(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))
            }
          />
          <button className="btn" type="submit">
            + Add
          </button>
        </form>

        <div className="actions">
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Import
          </button>
          <a className="btn" href="/api/export">
            Export
          </a>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden-file"
          onChange={onImportFile}
        />
      </div>

      <div className="muted" style={{ marginBottom: 12, fontSize: 13 }}>
        {loading
          ? "Loading…"
          : `${totalMatches.toLocaleString()} match${totalMatches === 1 ? "" : "es"}`}
      </div>

      {items.length === 0 && !loading ? (
        <div className="empty">No PINs match your filters.</div>
      ) : (
        <div className="pin-grid">
          {items.map((it) => (
            <PinCard key={it.pin} item={it} onToggle={toggle} onSaveNote={saveNote} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="pager">
          <button
            className="btn"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ‹ Prev
          </button>
          <span className="info">
            Page {page} of {totalPages}
          </span>
          <button
            className="btn"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next ›
          </button>
        </div>
      )}

      {toast && <div className={`toast ${toast.err ? "err" : ""}`}>{toast.msg}</div>}
    </div>
  );
}

const LOCK_STORE_KEY = "pinvault.lockoutEndsAt";

function fmtClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function LockoutTimer({
  armPin,
  armTick,
  onDone,
}: {
  armPin: string;
  armTick: number;
  onDone: () => void;
}) {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [minutes, setMinutes] = useState("");
  const [armedFor, setArmedFor] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Restore a running lockout after a refresh.
  useEffect(() => {
    const raw =
      typeof window !== "undefined" ? localStorage.getItem(LOCK_STORE_KEY) : null;
    if (raw) {
      const t = Number(raw);
      if (Number.isFinite(t) && t > Date.now()) setEndsAt(t);
      else localStorage.removeItem(LOCK_STORE_KEY);
    }
  }, []);

  // Tick down once per second.
  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => {
      const left = endsAt - Date.now();
      if (left <= 0) {
        setEndsAt(null);
        setRemaining(0);
        localStorage.removeItem(LOCK_STORE_KEY);
        onDone();
      } else {
        setRemaining(left);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [endsAt, onDone]);

  // Arm the prompt after each PIN try (skip the initial mount, tick 0).
  useEffect(() => {
    if (armTick === 0) return;
    if (endsAt !== null) return; // already counting down
    setArmedFor(armPin);
    // focus the minutes field so the user can type right away
    setTimeout(() => inputRef.current?.focus(), 0);
  }, [armTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const running = endsAt !== null && remaining > 0;

  function start(e?: React.FormEvent) {
    e?.preventDefault();
    const mins = parseFloat(minutes);
    if (!Number.isFinite(mins) || mins <= 0) return;
    const until = Date.now() + Math.round(mins * 60000);
    setEndsAt(until);
    setRemaining(until - Date.now());
    localStorage.setItem(LOCK_STORE_KEY, String(until));
    setMinutes("");
    setArmedFor(null);
  }

  function clear() {
    setEndsAt(null);
    setRemaining(0);
    localStorage.removeItem(LOCK_STORE_KEY);
    setArmedFor(null);
  }

  if (running) {
    return (
      <div className="lockout running">
        <div className="lockout-info">
          <span className="lockout-title">Device locked</span>
          <span className="lockout-hint">Wait before trying the next PIN</span>
        </div>
        <span className="lockout-count">{fmtClock(remaining)}</span>
        <button className="btn ghost" onClick={clear}>
          Reset
        </button>
      </div>
    );
  }

  return (
    <form className="lockout" onSubmit={start}>
      <div className="lockout-info">
        <span className="lockout-title">Lockout timer</span>
        <span className="lockout-hint">
          {armedFor
            ? `Tried ${armedFor}. If the device locked you out, enter the wait:`
            : "Set a wait after a device lockout"}
        </span>
      </div>
      <div className="lockout-controls">
        {[1, 5, 15, 30, 60].map((m) => (
          <button
            key={m}
            type="button"
            className="btn"
            onClick={() => {
              const until = Date.now() + m * 60000;
              setEndsAt(until);
              setRemaining(until - Date.now());
              localStorage.setItem(LOCK_STORE_KEY, String(until));
              setArmedFor(null);
            }}
          >
            {m}m
          </button>
        ))}
        <input
          ref={inputRef}
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          placeholder="min"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          className="lockout-mins"
        />
        <button className="btn primary" type="submit">
          Start
        </button>
      </div>
    </form>
  );
}

function PinCard({
  item,
  onToggle,
  onSaveNote,
}: {
  item: Item;
  onToggle: (pin: string, checked: boolean) => void;
  onSaveNote: (pin: string, notes: string) => void;
}) {
  const [note, setNote] = useState(item.notes);
  useEffect(() => setNote(item.notes), [item.notes, item.pin]);

  return (
    <div className={`pin-card ${item.checked ? "checked" : ""}`}>
      <div className="pin-head">
        <span className="pin-digits">{item.pin}</span>
        <button
          className={`toggle ${item.checked ? "on" : ""}`}
          title={item.checked ? "Mark as not checked" : "Mark as checked"}
          onClick={() => onToggle(item.pin, !item.checked)}
        >
          {item.checked ? "\u2713" : ""}
        </button>
      </div>
      {item.tags.length > 0 && (
        <div className="tags">
          {item.tags.map((t) => (
            <span key={t} className={`tag ${t}`}>
              {t}
            </span>
          ))}
        </div>
      )}
      <input
        className="note-input"
        type="text"
        placeholder="note…"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => {
          if (note !== item.notes) onSaveNote(item.pin, note);
        }}
      />
    </div>
  );
}
