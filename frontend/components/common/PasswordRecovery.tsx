"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "./AuthContext";

const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const input =
  "mt-2 block w-full rounded-xl border border-slate-200 bg-white p-3 text-base text-slate-950";

export default function PasswordRecovery({
  reset = false,
}: {
  reset?: boolean;
}) {
  const { openAuth } = useAuth();
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!reset) return;
    const value = window.location.hash.slice(1);
    if (value) {
      setToken(value);
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname,
      );
    }
  }, [reset]);
  return (
    <main className="mx-auto max-w-md px-5 py-10">
      <div className="cm20-footer space-y-5 rounded-2xl border p-6 shadow-sm">
        <h1 className="text-2xl font-black">
          {message
            ? reset
              ? "Password updated"
              : "Check your inbox"
            : reset
              ? "Choose a new password"
              : "Forgot password?"}
        </h1>
        {message ? (
          <p role="status">{message}</p>
        ) : reset && !token ? (
          <p>Open the complete link in your email or request another one.</p>
        ) : (
          <form
            className="space-y-4 text-sm"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const form = new FormData(e.currentTarget);
              const password = String(form.get("password"));
              if (reset && password !== form.get("confirm"))
                return setError("Passwords don’t match.");
              setError("");
              setBusy(true);
              try {
                const r = await fetch(
                  api +
                    "/api/auth/" +
                    (reset ? "reset-password" : "forgot-password"),
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(
                      reset
                        ? { password, token }
                        : { email: form.get("email") },
                    ),
                  },
                );
                const data = await r.json();
                if (!r.ok || !data.success)
                  throw Error(data.message || "Try again later.");
                setToken("");
                setMessage(data.message);
              } catch (err) {
                setError(
                  err instanceof Error ? err.message : "Try again later.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {reset ? (
              <>
                <label className="block">
                  New password (8 characters minimum)
                  <input
                    className={input}
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={72}
                  />
                </label>
                <label className="block">
                  Confirm password
                  <input
                    className={input}
                    type="password"
                    name="confirm"
                    autoComplete="new-password"
                    required
                  />
                </label>
              </>
            ) : (
              <>
                <p>
                  Enter your CampusMart email. We’ll send a private link that
                  works for 15 minutes.
                </p>
                <label className="block">
                  Email address
                  <input
                    className={input}
                    type="email"
                    name="email"
                    required
                    autoComplete="email"
                  />
                </label>
              </>
            )}
            {error && (
              <p role="alert" className="text-red-600">
                {error}
              </p>
            )}
            <button
              disabled={busy}
              className="w-full rounded-xl bg-accent-400 p-3 font-bold text-black"
            >
              {busy
                ? "Please wait…"
                : reset
                  ? "Save password"
                  : "Send reset link"}
            </button>
          </form>
        )}
        <div className="flex justify-between text-sm font-bold">
          <button className="underline" onClick={() => openAuth("login")}>
            Sign in
          </button>
          {reset && !message && (
            <Link href="/auth/forgot-password">Request another link</Link>
          )}
        </div>
      </div>
    </main>
  );
}
