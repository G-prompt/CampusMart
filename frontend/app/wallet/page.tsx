"use client";
import ShortRef from "@/components/common/ShortRef";

import { useCallback, useEffect, useState, useRef, type FormEvent } from "react";
import {Fund,Requests} from "@/components/wallet/LiveMoney";
import {Withdraw,TestActivity} from "@/components/wallet/TestMoney";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useAuth } from "@/components/common/AuthContext";
import PaystackSandboxPanel from "@/components/wallet/PaystackSandboxPanel";
import "@/styles/wallet.css";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const TOKEN = "campusmart-token";
const fmt = (amount: number) => `₦${amount.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (value: string) => new Date(value).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
const names: Record<string, string> = {
  checkout_debit: "Purchase", seller_refund: "Order refund", service_fee_refund: "Checkout fee refunded",
  seller_settlement: "Seller earnings released", development_funding: "Development test funding",
};
type Summary = {live?:boolean; sandbox?:boolean; success: boolean; currency: string; availableBalance: number; pendingSellerEarnings: number; pendingSellerHolds: number; fundingEnabled: boolean; withdrawalsEnabled: boolean; caveat: string; message?: string };
type Entry = { fee?:number; id: string; reference: string; kind: string; amount: number; orderId: string | null; createdAt: string };
type History = { success: boolean; entries: Entry[]; pagination: { page: number; pages: number; total: number }; message?: string };
type PinStatus = { success: boolean; configured: boolean; pinSetAt: string | null; lockedUntil: string | null; setupAvailable: boolean; withdrawalsEnabled: boolean; message?: string };

type Direction = "all" | "in" | "out";

export default function WalletPage() {
  const { user, openAuth } = useAuth();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [balanceHidden, setBalanceHidden] = useState(false);
  const [activeAction, setActiveAction] = useState<"add" | "withdraw" | null>(null);
  const actionCloseRef = useRef<HTMLButtonElement>(null);
  const pinSectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    // Hosted checkout redirects back to /wallet; restore its payment review without adding wallet credit.
    if (new URLSearchParams(window.location.search).get("paystack_test") === "returned") {
      setActiveAction("add");
      window.history.replaceState(window.history.state, "", "/wallet");
    }
  }, []);
  useEffect(() => {
    if (!activeAction) return;
    // Freeze both root and body scroll while the wallet dialog (and Paystack's
    // overlaid iframe) are open. Restore the user's exact prior inline styles.
    const root = document.documentElement;
    const previousRootOverflow = root.style.overflow;
    const previousRootOverscroll = root.style.overscrollBehavior;
    const previousBodyOverflow = document.body.style.overflow;
    const previousBodyOverscroll = document.body.style.overscrollBehavior;
    root.style.overflow = "hidden";
    root.style.overscrollBehavior = "none";
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
    return () => {
      root.style.overflow = previousRootOverflow;
      root.style.overscrollBehavior = previousRootOverscroll;
      document.body.style.overflow = previousBodyOverflow;
      document.body.style.overscrollBehavior = previousBodyOverscroll;
    };
  }, [activeAction]);
  useEffect(() => {
    if (!activeAction) return;
    actionCloseRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setActiveAction(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeAction]);
  const prepareWithdrawalPin = () => {
    setActiveAction(null);
    requestAnimationFrame(() => pinSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  useEffect(() => {
    try { setBalanceHidden(localStorage.getItem("campusmart-wallet-visibility-v1") === "hidden"); } catch {}
  }, []);
  const toggleBalance = () => {
    const next = !balanceHidden;
    setBalanceHidden(next);
    try { localStorage.setItem("campusmart-wallet-visibility-v1", next ? "hidden" : "shown"); } catch {}
    window.dispatchEvent(new Event("campusmart:wallet-visibility"));
  };
  const [history, setHistory] = useState<History | null>(null);
  const [security, setSecurity] = useState<PinStatus | null>(null);
  const [page, setPage] = useState(1);
  const [direction, setDirection] = useState<Direction>("all");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [oldPin, setOldPin] = useState("");
  const [accountPassword, setAccountPassword] = useState("");
  const [savingPin, setSavingPin] = useState(false);
  const [pinMessage, setPinMessage] = useState("");

  const refresh = useCallback(() => {setRevision(v => v + 1);window.dispatchEvent(new Event("campusmart:wallet-updated"));}, []);
 useEffect(()=>{
 const sync=()=>setBalanceHidden(localStorage.getItem("campusmart-wallet-visibility-v1")==="hidden");
 window.addEventListener("campusmart:wallet-visibility",sync);
 return ()=>window.removeEventListener("campusmart:wallet-visibility",sync);
 },[]);
 useEffect(()=>{
 if(!user?.id||activeAction)return;
 const controller=new AbortController();
 const sync=async()=>{
 if(document.hidden)return;
 try{
 const res=await fetch(API+"/api/wallet/summary",{cache:"no-store",signal:controller.signal,headers:{Authorization:"Bearer "+localStorage.getItem(TOKEN)}});
 if(!res.ok)return;
 const s=await res.json();
 if(!controller.signal.aborted&&s.success&&summary&&(summary.availableBalance!==s.availableBalance||summary.pendingSellerEarnings!==s.pendingSellerEarnings||s.sandbox!==summary.sandbox))refresh();
 }catch{}
 };
 const timer=setInterval(sync,30000);window.addEventListener("focus",sync);
 return ()=>{controller.abort();clearInterval(timer);window.removeEventListener("focus",sync)};
 },[user?.id,summary,activeAction,refresh]);
  useEffect(() => {
    if (!user?.id) { setLoading(false); setSummary(null); setHistory(null); setSecurity(null); return; }
    const controller = new AbortController();
    setLoading(true); setError("");
    const token = localStorage.getItem(TOKEN) || "";
    async function get<T>(route: string): Promise<T> {
      const response = await fetch(`${API}${route}`, { signal: controller.signal, cache: "no-store", headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to load wallet records.");
      return data as T;
    }
    Promise.all([
      get<Summary>("/api/wallet/summary"),
      get<History>(`/api/wallet/transactions?page=${page}${direction === "all" ? "" : `&direction=${direction}`}`),
      get<PinStatus>("/api/wallet/security/status").catch(() => null),
    ]).then(([s, h, p]) => {
      if (!controller.signal.aborted) { setSummary(s); setHistory(h); setSecurity(p); if (!p) setPinMessage("PIN services are unavailable. Check the database migration and backend configuration."); }
    }).catch(cause => {
      if (!controller.signal.aborted) { setError(cause instanceof Error ? cause.message : "Unable to load wallet records."); setSummary(null); setHistory(null); setSecurity(null); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [user?.id, page, direction, revision]);

  async function submitPin(event: FormEvent) {
    event.preventDefault();
    if (savingPin || !security?.setupAvailable) return;
    // Mirror the API's public format checks for immediate guidance. The server
    // remains authoritative for password, PIN quality and attempt limits.
    if (!/^\d{6}$/.test(pin) || /^(\d)\1{5}$/.test(pin) ||
        ["123456", "654321", "012345", "987654"].includes(pin)) {
      setPinMessage("Choose six digits that aren't all identical or a simple sequence such as 123456.");
      return;
    }
    if (pin !== confirmPin) {
      setPinMessage("The two PIN entries don't match. Please re-enter them.");
      return;
    }
    setPinMessage(""); setSavingPin(true);
    try {
      const response = await fetch(`${API}/api/wallet/security/pin`, {
        method: security.configured ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem(TOKEN) || ""}` },
        body: JSON.stringify(security.configured
          ? { currentPassword: accountPassword, currentPin: oldPin, newPin: pin, confirmPin }
          : { currentPassword: accountPassword, pin, confirmPin }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to save PIN.");
      setPinMessage(data.message || "PIN saved.");
      setPin(""); setConfirmPin(""); setOldPin(""); setAccountPassword("");
      refresh();
    } catch (cause) { setPinMessage(cause instanceof Error ? cause.message : "PIN setup failed."); }
    finally { setSavingPin(false); }
  }

  if (!user) return <main className="cmw"><section className="cmw-panel cmw-login"><h1>Your CampusMart wallet</h1><p>Sign in to see your real wallet balance, transaction history and security settings.</p><button className="cmw-primary" type="button" onClick={() => openAuth("login", "client")}>Sign in</button></section></main>;

  return <>
  <main className="cmw">
    <header className="cmw-heading"><div><p className="cmw-eyebrow">CampusMart · Financial records</p><h1>My wallet</h1><p>One wallet for buying, selling and recorded transactions.</p></div><button type="button" className="cmw-light-button" onClick={refresh}>Refresh</button></header>
    {error && <p role="alert" className="cmw-error">{error} <button type="button" onClick={refresh}>Retry</button></p>}
    {loading && <p role="status" className="cmw-panel">Loading your actual wallet records…</p>}
    {!loading && summary && <>
      <div className="cmw-top">
        <section className="cmw-balance"><div className="cmw-balance-caption"><p>{summary.sandbox?"Available test balance":"Available balance"}</p><button type="button" aria-label={balanceHidden ? "Show balance" : "Hide balance"} aria-pressed={!balanceHidden} onClick={toggleBalance} className="cmw-eye" title="Toggle balance visibility">{balanceHidden ? "Show balance ◉" : "Hide balance ◉"}</button></div><strong>{balanceHidden ? "₦••••••" : fmt(summary.availableBalance)}</strong><p className="cmw-quiet">{summary.sandbox?"Sandbox · Simulated funds only.":"Amounts are in Nigerian naira (NGN)."}</p><div className="cmw-actions"><button type="button" className="cmw-fund" onClick={() => setActiveAction("add")} disabled={!(summary.sandbox||summary.fundingEnabled)}>{summary.sandbox?"Add test money":"Add money"}</button><button type="button" className="cmw-withdraw" onClick={() => setActiveAction("withdraw")} disabled={!(summary.sandbox||summary.withdrawalsEnabled)}>{summary.sandbox?"Test withdrawal":"Withdraw"}</button></div><p className="cmw-test-notice">{summary.sandbox?"Test funds only. No real payments or deliveries.":!summary.live?"Payments are paused.":!summary.fundingEnabled?"Deposits paused.":!summary.withdrawalsEnabled?"Bank withdrawals are paused.":"Payments in Nigerian naira."}</p></section>
        <section className="cmw-panel cmw-pending"><h2>{summary.sandbox?"Pending test earnings":"Pending seller earnings"}</h2><strong>{fmt(summary.pendingSellerEarnings)}</strong><p>{summary.pendingSellerHolds} held seller allocation{summary.pendingSellerHolds === 1 ? "" : "s"}. Funds release only after verified fulfilment.</p><p className="cmw-note">{summary.caveat}</p></section>
      </div>
      {summary.sandbox?<TestActivity sandbox key={user.id} hidden={balanceHidden} revision={revision}/>:summary.live?<Requests key={user.id+revision} hidden={balanceHidden} refresh={refresh}/>:null}
      <section className="cmw-panel"><div className="cmw-section-heading"><div><h2>{summary.sandbox?"Test order history":"Transaction history"}</h2><p>Wallet credits, purchases, refunds and released seller earnings.</p></div><span>{history?.pagination.total ?? 0} record(s)</span></div>
        <div className="cmw-filters">{(["all", "in", "out"] as const).map(filter => <button type="button" key={filter} className={filter === direction ? "selected" : ""} onClick={() => { setDirection(filter); setPage(1); }}>{filter === "all" ? "All activity" : filter === "in" ? "Money in" : "Money out"}</button>)}</div>
        {history && history.entries.length > 0 ? <div className="cmw-history">{history.entries.map(entry => <div className="cmw-entry" key={entry.id}>
          <div className="cmw-entry-symbol" aria-hidden="true">{entry.amount >= 0 ? "↙" : "↗"}</div>
          <div className="cmw-entry-info"><strong>{names[entry.kind] || entry.kind.replace(/_/g, " ")}</strong><small>{date(entry.createdAt)} · <ShortRef value={entry.reference}/></small>{!!entry.fee&&<small>{entry.kind==="seller_settlement"?"Commission deducted":"Buyer fee included"} · {fmt(entry.fee)}</small>}{entry.orderId && <Link href={`/buyer/orders`}>Related order</Link>}{entry.kind === "development_funding" && <em>Test ledger entry — not a verified bank deposit</em>}</div>
          <strong className={entry.amount >= 0 ? "cmw-in" : "cmw-out"}>{entry.amount > 0 ? "+" : entry.amount < 0 ? "−" : ""}{fmt(Math.abs(entry.amount))}</strong>
        </div>)}</div> : <p className="cmw-empty">No recorded transactions for this filter.</p>}
        {history && history.pagination.pages > 1 && <div className="cmw-pages"><button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button><span>Page {page} of {history.pagination.pages}</span><button disabled={page >= history.pagination.pages} onClick={() => setPage(p => p + 1)}>Next</button></div>}
      </section>
      <section className="cmw-panel cmw-security" ref={pinSectionRef} id="wallet-security"><div><h2>Withdrawal security</h2><p>A six-digit transaction PIN protects withdrawals. Never share your PIN.</p>{security?.configured && <p className="cmw-note">PIN created {security.pinSetAt ? date(security.pinSetAt) : "previously"}. {security.lockedUntil ? `Temporarily locked until ${date(security.lockedUntil)}.` : ""}</p>}</div>
        {!security && <p className="cmw-note">{pinMessage || "PIN service unavailable until database setup is complete."}</p>}
        {security && (security.setupAvailable ? <form onSubmit={submitPin} className="cmw-form">
          <h3>{security.configured ? "Change transaction PIN" : "Create transaction PIN"}</h3>
          {security.configured && <label>Current PIN <input required autoComplete="off" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={oldPin} onChange={e => setOldPin(e.target.value.replace(/\D/g, "").slice(0, 6))}/></label>}
          <label>{security.configured ? "New PIN" : "New six-digit PIN"}<input required autoComplete="new-password" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}/></label>
          <label>Confirm PIN <input required autoComplete="new-password" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={confirmPin} onChange={e => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))}/></label>
          <p className="cmw-note cmw-pin-hint">Choose six hard-to-guess digits. Repeated digits (111111) and simple sequences (123456) are not allowed.</p>
          <label>Current CampusMart password <input required autoComplete="current-password" type="password" value={accountPassword} onChange={e => setAccountPassword(e.target.value)}/></label>
          <button className="cmw-primary" disabled={savingPin || (security.lockedUntil !== null)} type="submit">{savingPin ? "Saving…" : security.configured ? "Change PIN" : "Create PIN"}</button>
          <p className="cmw-note">Forgotten PIN recovery will require an additional verified recovery process. It isn't enabled yet.</p>
          {pinMessage && <p role="status" className="cmw-note">{pinMessage}</p>}
        </form> : <p className="cmw-note">Withdrawal PIN setup is temporarily unavailable. Please contact CampusMart support.</p>)}
      </section>
    </>}
  </main>
    {activeAction && summary && typeof document !== "undefined" && createPortal(
      <div className="cmw-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setActiveAction(null); }}>
        <div className="cmw-action-dialog" role="dialog" aria-modal="true" aria-labelledby="cmw-action-title" aria-describedby={activeAction === "add" ? "cmw-dialog-sandbox-info" : undefined}>
          <div className="cmw-dialog-heading"><div><span className="cmw-dialog-kicker">CampusMart wallet</span><h2 id="cmw-action-title">{activeAction === "add" ? "Add money" : "Withdraw funds"}</h2></div><button type="button" ref={actionCloseRef} className="cmw-dialog-close" onClick={() => setActiveAction(null)} aria-label="Close dialog">×</button></div>
          <div className="cmw-dialog-body">
            {summary.live?(activeAction==="add"?<Fund refresh={refresh}/>:<Withdraw live ready={!!security?.configured} setup={prepareWithdrawalPin} refresh={refresh}/>):activeAction === "add" ? <><p id="cmw-dialog-sandbox-info" className="cmw-dialog-info">Paystack is connected for <strong>test checkout only</strong>. Verified deposits increase your test balance only.</p><PaystackSandboxPanel refresh={refresh} /></> : <Withdraw key={user.id} ready={!!security?.configured} setup={prepareWithdrawalPin} refresh={refresh}/>}
          </div>
        </div>
      </div>,
      document.body
    )}
  </>;
}
