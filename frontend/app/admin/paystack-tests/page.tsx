"use client";
import ShortRef from "@/components/common/ShortRef";

import WalletLookup from "@/components/admin/WalletLookup";
import { useCallback, useEffect, useState } from "react";
import AdminShell from "@/components/admin/AdminShell";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const TOKEN = "campusmart-admin-token";

type Test = {
  id: string; reference: string; amountNaira: number; status: string; providerStatus: string | null;
  createdAt: string; verifiedAt: string | null;
  user: { id: string; name: string; email: string };
};
type Event = {
  id: string; eventType: string; reference: string | null; status: string; detail: string | null;
  receivedAt: string; processedAt: string | null;
};
const money = (n: number) => `₦${n.toLocaleString("en-NG")}`;
const when = (s: string | null) => s ? new Date(s).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "—";
const badgeStyle = (status: string) => status === "verified" || status === "verified_paid"
  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
  : status === "review_required" || status === "unmatched"
    ? "bg-rose-50 text-rose-700 border-rose-200"
    : status === "pending" || status === "checkout_ready" || status === "received"
      ? "bg-amber-50 text-amber-800 border-amber-200"
      : "bg-slate-100 text-slate-700 border-slate-200";
function Status({ value }: { value: string }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-bold ${badgeStyle(value)}`}>
    {value.replace(/_/g, " ")}
  </span>;
}
export default function PaystackTests() {
  const [tab, setTab] = useState<"payments" | "events">("payments");
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Test[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({ verified: 0, pending: 0, review: 0 });
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (applied) params.set("q", applied);
      if (status && tab === "payments") params.set("status", status);
      const url = `${API}/api/admin/paystack-tests${tab === "events" ? "/events" : ""}?${params}`;
      const response = await fetch(url, { headers: { Authorization: `Bearer ${sessionStorage.getItem(TOKEN) || ""}` }, cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Cannot load Paystack test records.");
      if (tab === "payments") { setItems(data.items || []); setSummary(data.totals || { verified: 0, pending: 0, review: 0 }); }
      else setEvents(data.items || []);
      setTotal(data.total || 0);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Cannot load test payments."); }
    finally { setLoading(false); }
  }, [applied, page, status, tab]);
  useEffect(() => { void load(); }, [load]);
  async function reconcile(reference: string) {
    if (running) return;
    setRunning(reference); setMessage(""); setError("");
    try {
      const response = await fetch(`${API}/api/admin/paystack-tests/${encodeURIComponent(reference)}/reconcile`, {
        method: "POST", headers: { Authorization: `Bearer ${sessionStorage.getItem(TOKEN) || ""}` },
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to reconcile test.");
      setMessage(`${reference}: ${data.result.detail}`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to reconcile test."); }
    finally { setRunning(null); }
  }
  const totalPages = Math.max(1, Math.ceil(total / 25));
  return <AdminShell title="Paystack reconciliation">
    <main className="mx-auto max-w-6xl space-y-5 p-4 pb-14 sm:p-6">
      <WalletLookup />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[.16em] text-amber-700">Finance · Super Admin · Sandbox only</p>
          <h1 className="mt-1 text-2xl font-black text-slate-950">Paystack reconciliation</h1>
          <p className="mt-1 text-sm text-slate-600">Trace test payments, signed notifications and provider verification. No wallet funds move here.</p>
        </div>
        <button onClick={() => void load()} disabled={loading} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 shadow-sm hover:bg-slate-50 disabled:opacity-60">Refresh records</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Verified test payments", count: summary.verified, color: "text-emerald-700" },
          { label: "Awaiting verification", count: summary.pending, color: "text-amber-700" },
          { label: "Requires review", count: summary.review, color: "text-rose-700" },
        ].map(card => <section key={card.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-500">{card.label}</p>
          <p className={`mt-3 text-3xl font-black ${card.color}`}>{card.count.toLocaleString()}</p>
        </section>)}
      </div>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
          <button onClick={() => { setTab("payments"); setPage(1); }} className={`rounded-lg px-4 py-2 text-sm font-bold ${tab === "payments" ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-700"}`}>Payment tests</button>
          <button onClick={() => { setTab("events"); setPage(1); }} className={`rounded-lg px-4 py-2 text-sm font-bold ${tab === "events" ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-700"}`}>Webhook events</button>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); setPage(1); setApplied(query.trim()); }} className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
          <input aria-label="Search transaction reference or account" value={query} onChange={event => setQuery(event.target.value)} placeholder={tab === "payments" ? "Search reference, account name or email" : "Search reference, event or status"} className="min-w-48 flex-1 rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-offset-2" />
          {tab === "payments" && <select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm" aria-label="Payment status">
            <option value="">All statuses</option>
            { ["created", "checkout_ready", "verified_paid", "review_required", "failed"].map(s => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
          </select>}
          <button type="submit" className="rounded-lg bg-slate-950 px-5 py-2 text-sm font-bold text-white">Search</button>
        </form>
        {message && <p role="status" className="mx-4 mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
        {error && <p role="alert" className="mx-4 mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[750px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
              {tab === "payments" ? <tr><th className="p-4">Account & reference</th><th className="p-4">Amount</th><th className="p-4">Status</th><th className="p-4">Created</th><th className="p-4">Action</th></tr> :
                <tr><th className="p-4">Event</th><th className="p-4">Reference</th><th className="p-4">Status</th><th className="p-4">Received</th><th className="p-4">Details</th></tr>}
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && tab === "payments" && items.map(item => <tr key={item.id} className="align-top hover:bg-slate-50/80">
                <td className="p-4"><p className="font-bold text-slate-900">{item.user.name}</p><p className="text-xs text-slate-500">{item.user.email}</p><p className="mt-2 break-all font-mono text-[11px] text-slate-500"><ShortRef value={item.reference}/></p></td>
                <td className="p-4 font-bold text-slate-900">{money(item.amountNaira)}</td>
                <td className="p-4"><Status value={item.status} />{item.providerStatus && <p className="mt-2 text-xs text-slate-500">Provider: {item.providerStatus}</p>}</td>
                <td className="p-4 whitespace-nowrap text-xs text-slate-600">{when(item.createdAt)}</td>
                <td className="p-4"><button disabled={running !== null || item.status === "verified_paid"} onClick={() => void reconcile(item.reference)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40">{running === item.reference ? "Checking…" : "Reconcile"}</button></td>
              </tr>)}
              {!loading && tab === "events" && events.map(item => <tr key={item.id} className="align-top hover:bg-slate-50/80">
                <td className="p-4 font-semibold">{item.eventType}</td><td className="p-4 max-w-60 break-all font-mono text-xs text-slate-600">{item.reference?<ShortRef value={item.reference}/>:"—"}</td>
                <td className="p-4"><Status value={item.status} /></td><td className="p-4 whitespace-nowrap text-xs">{when(item.receivedAt)}</td>
                <td className="p-4 max-w-64 text-xs text-slate-600">{item.detail || "Not yet processed"}</td>
              </tr>)}
            </tbody>
          </table>
          {loading && <p className="p-10 text-center text-sm text-slate-500">Loading reconciliation records…</p>}
          {!loading && (tab === "payments" ? items.length === 0 : events.length === 0) && <p className="p-10 text-center text-sm text-slate-500">No matching sandbox records yet.</p>}
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 p-4 text-sm">
          <p className="text-slate-500">{total.toLocaleString()} records · Page {page} of {totalPages}</p>
          <div className="flex gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1 || loading} className="rounded-lg border px-3 py-2 font-semibold disabled:opacity-40">Previous</button>
            <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages || loading} className="rounded-lg border px-3 py-2 font-semibold disabled:opacity-40">Next</button>
          </div>
        </div>
      </section>
      <p className="text-xs leading-5 text-slate-500">This is a development ledger view, not settlement proof. Test charges never credit spendable wallets. Failed or delayed notifications may require reconciling the transaction with Paystack.</p>
    </main>
  </AdminShell>;
}
