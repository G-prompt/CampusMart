"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/common/AuthContext";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const VISIBILITY_KEY = "campusmart-wallet-visibility-v1";
const money = (amount: number) => `₦${amount.toLocaleString("en-NG", {minimumFractionDigits:2,maximumFractionDigits:2})}`;

/** Read-only balance indicator. Never alters financial records. */
export default function WalletBalance({ variant = "profile" }: { variant?: "header" | "profile" }) {
  const {user} = useAuth();
  const [sandbox,setSandbox]=useState(false);
  const [amount, setAmount] = useState<number | null>(null);
  const [concealed, setConcealed] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!user?.id) { setAmount(null); setLoading(false); return; }
    const token = localStorage.getItem("campusmart-token");
    if (!token) { setAmount(null); setLoading(false); return; }
    try {
      const response = await fetch(`${API}/api/wallet/summary`, {cache:"no-store",signal,headers:{Authorization:`Bearer ${token}`}});
      const data = await response.json();
      if (!response.ok || !data.success || typeof data.availableBalance !== "number" || !Number.isFinite(data.availableBalance)) throw new Error("No verified wallet balance");
      if (!signal?.aborted){ setAmount(data.availableBalance);setSandbox(data.sandbox===true); }
    } catch {
      if (!signal?.aborted) setAmount(null);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    try { setConcealed(localStorage.getItem(VISIBILITY_KEY) === "hidden"); } catch { /* private browsing */ }
    const controller = new AbortController();
    void load(controller.signal);
    const onFocus = () => { if (document.visibilityState === "visible") void load(controller.signal); };
    const onUpdated = () => { try { setConcealed(localStorage.getItem(VISIBILITY_KEY) === "hidden"); } catch {} void load(controller.signal); };
    window.addEventListener("focus", onFocus);
    window.addEventListener("campusmart:wallet-updated", onUpdated);
    const onVisibility = () => {try {setConcealed(localStorage.getItem(VISIBILITY_KEY) === "hidden");} catch {}};
    window.addEventListener("campusmart:wallet-visibility", onVisibility);
    const timer=setInterval(onFocus,30000);
    return () => { clearInterval(timer); controller.abort();window.removeEventListener("focus", onFocus);window.removeEventListener("campusmart:wallet-updated", onUpdated);window.removeEventListener("campusmart:wallet-visibility", onVisibility); };
  }, [load]);

  if (!user) return null;
  const text = concealed ? "₦••••••" : loading ? "Loading…" : amount === null ? "Unavailable" : money(amount);
  const toggle = () => {
    const next = !concealed;
    setConcealed(next);
    try { localStorage.setItem(VISIBILITY_KEY, next ? "hidden" : "shown"); } catch {}
    window.dispatchEvent(new Event("campusmart:wallet-visibility"));
  };
  return (
    <div className={`cmx-balance-widget cmx-balance-${variant}`}>
      <div className="cmx-balance-copy">{variant==="profile" && <span>{sandbox?"Test":"Available"}</span>}<strong aria-live="polite">{variant==="header"&&sandbox&&<small>Test </small>}{text}</strong></div>
      <button type="button" onClick={toggle} aria-label={concealed ? "Show wallet balance" : "Hide wallet balance"} title={concealed ? "Show balance" : "Hide balance"} className="cmx-balance-eye" aria-pressed={!concealed}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" width="19" height="19"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>{concealed && <path d="M3 3 21 21" strokeWidth="2.2"/>}</svg>
      </button>
      {variant === "profile" && <Link href="/wallet" className="cmx-balance-link">Wallet & transactions →</Link>}
    </div>
  );
}
