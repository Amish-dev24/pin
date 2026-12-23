"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Timestamp (ms) until which login is locked, or null if not locked.
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(0);

  // Tick the countdown once per second while locked.
  useEffect(() => {
    if (lockedUntil === null) return;
    const tick = () => {
      const left = lockedUntil - Date.now();
      if (left <= 0) {
        setLockedUntil(null);
        setRemaining(0);
        setError("");
      } else {
        setRemaining(left);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);

  const locked = lockedUntil !== null && remaining > 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (locked) return;
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Login failed.");
        if (data.lockedUntil) {
          const until = Date.parse(data.lockedUntil);
          if (!Number.isNaN(until)) {
            setLockedUntil(until);
            setRemaining(until - Date.now());
          }
        }
        setLoading(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Network error. Try again.");
      setLoading(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <div className="brand">
          <div className="logo">#</div>
          <div>
            <h1>PIN Vault</h1>
          </div>
        </div>
        <p className="sub">Sign in to your PIN checklist.</p>

        {error && <div className="error">{error}</div>}

        {locked && (
          <div className="lock-timer" role="timer" aria-live="polite">
            <span className="lock-timer-label">Locked — try again in</span>
            <span className="lock-timer-count">{formatRemaining(remaining)}</span>
          </div>
        )}

        <div className="field">
          <label htmlFor="u">Username</label>
          <input
            id="u"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={locked}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="p">Password</label>
          <input
            id="p"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={locked}
            required
          />
        </div>

        <button
          className="btn primary"
          style={{ width: "100%" }}
          disabled={loading || locked}
        >
          {locked
            ? `Locked (${formatRemaining(remaining)})`
            : loading
            ? "Signing in…"
            : "Sign in"}
        </button>
      </form>
    </div>
  );
}
