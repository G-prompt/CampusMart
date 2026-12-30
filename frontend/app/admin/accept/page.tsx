"use client";
import Link from "next/link";
import { useState, useEffect, useRef } from "react";
export default function Accept() {
  const token = useRef("");
  const [error, say] = useState(""),
    [busy, lock] = useState(false),
    [done, finish] = useState(false);
  useEffect(() => {
    if (location.hash) {
      token.current = location.hash.slice(1);
      history.replaceState(null, "", location.pathname);
    }
    if (!token.current)
      say("Open the complete link from your invitation email.");
  }, []);
  return (
    <main className="min-h-screen grid place-items-center p-5 bg-slate-100 text-slate-900">
      <section className="w-full max-w-md bg-white rounded-3xl shadow-sm p-7">
        <div className="font-black text-sm mb-6">
          CampusMart <span className="text-amber-700">Admin</span>
        </div>
        <h1 className="text-2xl font-black">
          {done ? "Password set" : "Set your password"}
        </h1>
        {done ? (
          <>
            <p className="my-4">
              Your access is ready. Sign in with the email that received this
              invitation.
            </p>
            <Link className="font-bold underline" href="/admin/login">
              Go to admin sign in
            </Link>
          </>
        ) : (
          <form
            className="grid gap-4 mt-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || !token.current) return;
              const f = new FormData(e.currentTarget),
                password = String(f.get("password"));
              if (password !== f.get("confirm"))
                return say("The passwords do not match.");
              if (
                password.trim().length < 14 ||
                new TextEncoder().encode(password).length > 72
              )
                return say(
                  "Use at least 14 characters and no more than 72 bytes.",
                );
              lock(true);
              say("");
              try {
                const r = await fetch(
                  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
                    "/api/admin/auth/accept-invite",
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ token: token.current, password }),
                  },
                );
                const d = await r.json();
                if (!r.ok || !d.success)
                  return say(d.message || "Could not accept invitation.");
                token.current = "";
                finish(true);
              } catch {
                say("Could not reach CampusMart. Please try again.");
              } finally {
                lock(false);
              }
            }}
          >
            <p className="text-sm text-slate-600">
              Choose a unique password of at least 14 characters. Your
              invitation expires after 24 hours.
            </p>
            {["password", "confirm"].map((k) => (
              <label key={k} className="text-sm font-bold">
                {k === "password" ? "New password" : "Confirm password"}
                <input
                  type="password"
                  name={k}
                  autoComplete="new-password"
                  required
                  minLength={14}
                  className="block w-full rounded-xl border p-3 mt-2"
                />
              </label>
            ))}
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button
              disabled={busy}
              className="bg-amber-400 rounded-xl font-bold py-3"
            >
              {busy ? "Saving…" : "Set password"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
