"use client";
import { type Summary, tiles } from "./summary";
import {useSearchParams} from "next/navigation";
import {ReceiptButton,Statement} from "./AdminExports";
import Earnings,{type Funds} from "./Earnings";
import ShortRef from "@/components/common/ShortRef";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AdminShell from "@/components/admin/AdminShell";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const TOKEN = "campusmart-admin-token";
const base = "/api/admin/operations";
const field = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-amber-600";
const money = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;
const pretty = (text: string) => text.replace(/_/g, " ").replace(/\b\w/g, char => char.toUpperCase());
const when = (date: string | null) => date ? new Date(date).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—";

async function request<T>(path: string, signal: AbortSignal): Promise<T> {
  const token = sessionStorage.getItem(TOKEN) || "";
  const response = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal,
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.message || "Unable to retrieve Admin records.");
  const queue=new URL(path,"http://localhost").searchParams.get("queue")
  if(queue&&(data.appliedQueue!==queue||data.orders.some((o:Order)=>["cancelled","completed"].includes(o.status))))throw Error("This API did not apply the late filter. Restart the updated backend and check NEXT_PUBLIC_API_URL.")
  return data as T;
}
function useAdminQuery<T>(path: string) {
  const [responsePath,track]=useState("");
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    track(path);setData(null);setLoading(true); setError("");
    request<T>(path, controller.signal)
      .then(value => { if (!controller.signal.aborted) setData(value); })
      .catch(cause => { if (!controller.signal.aborted) { setData(null); setError(cause instanceof Error ? cause.message : "Request failed."); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, revision]);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  return { data:responsePath===path?data:null, loading:loading||responsePath!==path, error, reload };
}
const PageHeading = ({ title, subtitle, onRefresh }: { title: string; subtitle: string; onRefresh: () => void }) => <div className="flex flex-wrap items-start justify-between gap-3">
  <div>
    <h1 className="mt-1 text-xl font-black text-slate-950 sm:text-2xl">{title}</h1><p className="mt-1 text-xs text-slate-600">{subtitle}</p></div>
  <button type="button" onClick={onRefresh} className={field}>Refresh</button>
</div>;
const Message = ({ loading, error }: { loading: boolean; error: string }) => loading
  ? <p role="status" className="rounded-xl border bg-white p-5 text-sm text-slate-500">Loading records…</p>
  : error ? <p role="alert" className="rounded-xl border border-red-200 bg-white p-5 text-sm text-red-700">{error}</p> : null;
function Pagination({ current, pages, total, onChange }: { current: number; pages: number; total: number; onChange: (page: number) => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t p-3 text-xs text-slate-600">
    <span>{total.toLocaleString()} {total===1?"record":"records"} · Page {current} of {Math.max(1, pages)}</span>
    <div className="flex gap-2"><button className={field} disabled={current <= 1} onClick={() => onChange(current - 1)}>Previous</button>
    <button className={field} disabled={current >= pages} onClick={() => onChange(current + 1)}>Next</button></div>
  </div>;
}

type Paging = { page: number; pages: number; pageSize: number; total: number };
type OrderItem = { id: string; vendorId: string; productTitle: string; quantity: number; lineTotal: number; status: string; selectedSize: string | null; selectedColor: string | null };
type Fulfillment = { vendorId: string; confirmedAt: string | null; deliveryDueAt: string | null; readyAt: string | null; verifiedAt: string | null };
type Hold = { vendorId: string; amount: number; status: string };
type Order = { sandbox?:boolean; id: string; status: string; paymentStatus: string; subtotal: number; fee: number; total: number; createdAt: string; updatedAt: string; buyer: { id: string; name: string }; items: OrderItem[]; vendorFulfillments: Fulfillment[]; walletHolds: Hold[] };
type OrdersResult = { success: boolean; orders: Order[]; pagination: Paging };
type OrderDetailResult = { success: boolean; order: Order; entries: { id: string; kind: string; amount: number; reference: string; createdAt: string }[]; sellers: { id: string; name: string; vendorProfile: { businessName: string } | null }[] };

function SellerProgress({ order, sellerNames }: { order: Order; sellerNames?: Record<string, string> }) {
  const vendors = Array.from(new Set(order.items.map(item => item.vendorId)));
  return <div className="space-y-2">{vendors.map(vendorId => {
    const items = order.items.filter(item => item.vendorId === vendorId);
    const fulfillment = order.vendorFulfillments.find(item => item.vendorId === vendorId);
    const hold = order.walletHolds.find(item => item.vendorId === vendorId);
    const delivered = !!fulfillment?.verifiedAt;
    const due = fulfillment?.deliveryDueAt;
    const lateConfirmation=order.paymentStatus==="paid"&&items.some(i=>i.status==="pending")&&Date.now()-Date.parse(order.createdAt)>86400000;
    const overdue = !["cancelled","completed"].includes(order.status) && (lateConfirmation|| (!!due&&!delivered&&Date.parse(due)<Date.now()));
    return <div key={vendorId} className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
      <div className="flex flex-wrap justify-between gap-2"><strong className="text-slate-900">{sellerNames?.[vendorId] || `Seller ${vendorId.slice(0, 8)}`}</strong>
      <span className={overdue ? "font-bold text-red-700" : "font-semibold text-slate-600"}>{delivered ? "Handed over" : fulfillment?.readyAt ? "Ready for pickup" : fulfillment?.confirmedAt ? "Confirmed" : pretty(items[0]?.status || "pending")}{overdue ? (lateConfirmation?" · Confirmation overdue":" · Handoff overdue") : ""}</span></div>
      <p className="mt-1 text-slate-600">{items.map(item => `${item.productTitle} × ${item.quantity}`).join(" · ")}</p>
      <div className="mt-2 grid gap-1 text-slate-600 sm:grid-cols-2">
        <span>Confirmed: {when(fulfillment?.confirmedAt || null)}</span><span>Due: {when(due || null)}</span>
        <span>Handoff: {when(fulfillment?.verifiedAt || null)}</span><span>Hold: {hold ? `${money(hold.amount)} · ${pretty(hold.status)}` : "No recorded hold"}</span>
      </div>
    </div>;
  })}</div>;
}
function OrderInspect({ orderId }: { orderId: string }) {
  const { data, loading, error } = useAdminQuery<OrderDetailResult>(`${base}/orders/${encodeURIComponent(orderId)}`);
  const names = Object.fromEntries((data?.sellers || []).map(seller => [seller.id, seller.vendorProfile?.businessName || seller.name]));
  return <div className="border-t bg-slate-50 p-4"><Message loading={loading} error={error}/>{data && <div className="space-y-3">
    <ReceiptButton order={data.order} names={names}/>
    <h3 className="text-sm font-black">Seller progress</h3>
    <SellerProgress order={data.order} sellerNames={names}/>
    <h3 className="text-sm font-black">Ledger entries</h3>
    {data.entries.length ? <div className="space-y-1">{data.entries.map(entry => <p key={entry.id} className="break-all text-xs text-slate-600">{when(entry.createdAt)} · {pretty(entry.kind)} · {money(entry.amount)} · <ShortRef value={entry.reference}/></p>)}</div> : <p className="text-xs text-slate-500">No ledger entries recorded for this order.</p>}
    <p className="text-[11px] text-slate-500">Seller handoff codes, contact information, private pickup locations and verification evidence are not disclosed.</p>
  </div>}</div>;
}
export function AdminOrders(){return <AdminShell title="Orders & Fulfilment"><OrderList/></AdminShell>}
function OrderList(){
  const initial=useSearchParams()
  const [queue,setQueue]=useState(initial.get("queue")||"");
  const [searchDraft,setSearchDraft]=useState(initial.get("search")||"");
  const [search,setSearch]=useState(searchDraft);
  const [status,setStatus]=useState(initial.get("status")||"");
  const [payment,setPayment]=useState(initial.get("payment")||"");
  const [page,setPage]=useState(1);
  const [expanded,setExpanded]=useState<string|null>(null);
  const params = new URLSearchParams({ page: String(page) });
  if(queue) params.set("queue",queue);
  if (search) params.set("search", search);
  if (status) params.set("status", status);
  if (payment) params.set("payment", payment);
  const { data, loading, error, reload } = useAdminQuery<OrdersResult>(`${base}/orders?${params}`);
  const submit = (e: FormEvent) => { e.preventDefault(); setPage(1); setExpanded(null); setSearch(searchDraft.trim()); };
  return <main className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
    <PageHeading title={queue==="handoff"?"Overdue handoffs":queue==="confirmation"?"Overdue confirmations":"All orders"} subtitle={queue==="handoff"?"Each order can have more than one late seller.":queue==="confirmation"?"Paid orders awaiting seller confirmation for over 24 hours.":"Select an order to check each seller’s progress."} onRefresh={reload}/>
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="cmx-tabs">{[["","All"],["handoff","Late handoffs"],["confirmation","Late confirmations"]].map(([value,label])=><button key={value} aria-pressed={queue===value} onClick={()=>{
 setQueue(value);setStatus("");setPayment("");setSearch("");setSearchDraft("");setPage(1);setExpanded(null);
 window.history.replaceState(null,"",value?"?queue="+value:window.location.pathname)
 }}>{label}</button>)}</div>
      <form onSubmit={submit} className="flex flex-wrap gap-2 border-b p-3">
        <input aria-label="Search order ID or buyer name" value={searchDraft} maxLength={80} onChange={e => setSearchDraft(e.target.value)} placeholder="Order ID or buyer name" className={`${field} min-w-48 flex-1`}/>
        <select aria-label="Order status" className={field} value={status} onChange={e => { setStatus(e.target.value); setPage(1); setExpanded(null); }}><option value="">Any status</option>{["pending","confirmed","completed","cancelled"].map(s => <option value={s} key={s}>{pretty(s)}</option>)}</select>
        <select aria-label="Payment status" className={field} value={payment} onChange={e => { setPayment(e.target.value); setPage(1); setExpanded(null); }}><option value="">Any payment</option>{["pending","paid","refunded"].map(s => <option value={s} key={s}>{pretty(s)}</option>)}</select>
        <button type="submit" className="rounded-lg bg-slate-950 px-4 py-2 text-xs font-bold text-white">Search</button>
      </form>
      <Message loading={loading} error={error}/>
      {data && !loading && <>{!data.orders.length && <p className="p-6 text-sm text-slate-500">No orders match these filters.</p>}
        <div className="divide-y divide-slate-100">{data.orders.map(order => <article key={order.id}>
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
            <div className="min-w-0 flex-1"><p className="font-black text-sm text-slate-900">{order.buyer.name}</p>
              <p className="mt-1 break-all text-xs text-slate-500"><ShortRef value={order.id}/></p><p className="mt-1 text-xs text-slate-500">{when(order.createdAt)}</p></div>
            <div><strong className="block text-slate-950">{order.sandbox?"TEST · ":""}{money(order.total)}</strong><span className="text-slate-600">Order: {pretty(order.status)}</span><span className="block text-slate-600">Payment: {pretty(order.paymentStatus)}</span></div>
            <button type="button" aria-expanded={expanded === order.id} onClick={() => setExpanded(expanded === order.id ? null : order.id)} className={field}>{expanded === order.id ? "Close" : "View details"}</button>
          </div>{expanded === order.id && <OrderInspect orderId={order.id}/>}</article>)}</div>
        <Pagination current={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} onChange={value => {setPage(value);setExpanded(null);}}/>
      </>}
    </section>
  </main>;
}

type FinanceSummary = Funds & { buyerFees?:number;commissions?:number; success: boolean; walletRecords: number; recordedWalletBalanceTotal: number; ledgerEntries: number;
  entryGroups: { kind: string; count: number; totalAmount: number }[];
  holdGroups: { status: string; count: number; totalAmount: number }[]; caveat: string };
type LedgerResult = { success: boolean; entries: { id: string; reference: string; kind: string; amount: number; orderId: string | null; vendorId: string | null; createdAt: string; user: { id: string; name: string; email: string } }[]; pagination: Paging };
type HoldsResult = { success: boolean; holds: { id: string; orderId: string; vendorId: string; amount: number; status: string; createdAt: string; updatedAt: string; order: { status: string; paymentStatus: string } }[]; sellers: { id: string; name: string }[]; pagination: Paging };
export function AdminFinance(){return <AdminShell title="Financial Records"><FinanceList/></AdminShell>}
function FinanceList(){
  const url=useSearchParams()
  const [account,pin]=useState(url.get("account")||"")
  const [tab, setTab] = useState<"ledger"|"holds">("ledger");
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [holdStatus, setHoldStatus] = useState("");
  const matches=useAdminQuery<{success:boolean;sandbox:boolean;accounts:{id:string;name:string;email:string;deposits:number;withdrawals:number;earned:number;available:number;pending:number}[]}>(base+"/finance/accounts?"+(account?"account=":"search=")+encodeURIComponent(account||search))
  const summary = useAdminQuery<FinanceSummary>(`${base}/finance/summary`);
  const entries = useAdminQuery<LedgerResult>(`${base}/finance/ledger?page=${page}${kind ? `&kind=${kind}` : ""}${account?`&account=${encodeURIComponent(account)}`:search ? `&search=${encodeURIComponent(search)}` : ""}`);
  const holds = useAdminQuery<HoldsResult>(`${base}/finance/holds?page=${page}${holdStatus ? `&status=${holdStatus}` : ""}`);
  const reload = () => { matches.reload(); summary.reload(); entries.reload(); holds.reload(); };
  useEffect(() => {
    const initial = url.get("search") || url.get("name") || "";
    if(url.get("holds")==="held"){setTab("holds");setHoldStatus("held")}
    setSearch(initial); setSearchDraft(initial);
  }, []);
  const current = tab === "ledger" ? entries : holds;
  const paging = current.data?.pagination;
  const sellerNames = Object.fromEntries((holds.data?.sellers || []).map(row => [row.id, row.name]));
  return <main className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
    <PageHeading title="Earnings & balances" subtitle="Order income and customer funds in naira." onRefresh={reload}/>
    <Message loading={summary.loading} error={summary.error}/>
    {summary.data && !summary.loading && <><Earnings data={summary.data}/>
      <div className="grid gap-3 md:grid-cols-2"><section className="rounded-xl border bg-white p-4"><h2 className="text-sm font-black">Ledger by event type</h2>{summary.data.entryGroups.length ? summary.data.entryGroups.map(row => <div key={row.kind} className="flex justify-between gap-4 border-b py-2 text-xs"><span>{pretty(row.kind)} ({row.count})</span><strong>{money(row.totalAmount)}</strong></div>) : <p className="mt-2 text-xs text-slate-500">No entries.</p>}</section>
      <section className="rounded-xl border bg-white p-4"><h2 className="text-sm font-black">Seller holds by recorded state</h2>{summary.data.holdGroups.length ? summary.data.holdGroups.map(row => <div key={row.status} className="flex justify-between gap-4 border-b py-2 text-xs"><span>{pretty(row.status)} ({row.count})</span><strong>{money(row.totalAmount)}</strong></div>) : <p className="mt-2 text-xs text-slate-500">No holds.</p>}</section></div></>}
    <section className="overflow-hidden rounded-xl border bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b p-3"><button onClick={() => { setTab("ledger");setPage(1); }} className={`${field} ${tab === "ledger" ? "!bg-slate-900 !text-white" : ""}`}>Ledger entries</button><button onClick={() => { setTab("holds");setPage(1); }} className={`${field} ${tab === "holds" ? "!bg-slate-900 !text-white" : ""}`}>Seller holds</button>
      {tab === "ledger" && <form className="flex min-w-[240px] flex-1 flex-wrap gap-2" onSubmit={event => { event.preventDefault();pin("");setPage(1);setSearch(searchDraft.trim()); }}>
        <input aria-label="Find user or transaction" className={`${field} min-w-40 flex-1`} value={searchDraft} maxLength={90} onChange={event => setSearchDraft(event.target.value)} placeholder="Name, shop, email or reference" />
        <button type="submit" className={`${field} font-bold`}>Find records</button>
        {search && <button type="button" className={field} onClick={() => { pin("");setSearchDraft(""); setSearch(""); setPage(1); }}>Clear</button>}
      </form>}
      {tab === "ledger" ? <select aria-label="Ledger kind" value={kind} className={field} onChange={e => { setKind(e.target.value);setPage(1); }}><option value="">All entry kinds</option>{["checkout_debit","seller_refund","service_fee_refund","seller_settlement","deposit","withdrawal_reserved","withdrawal_return"].map(s => <option key={s} value={s}>{pretty(s)}</option>)}</select> :
      <select aria-label="Hold status" value={holdStatus} className={field} onChange={e => {setHoldStatus(e.target.value);setPage(1);}}><option value="">All hold statuses</option>{["held","refunded","settled"].map(s => <option key={s} value={s}>{pretty(s)}</option>)}</select>}
      </div>
      {tab==="ledger"&&(search||account)&&<div className="bg-slate-50 p-3 space-y-2">
        <Message loading={matches.loading} error={matches.error}/>
        {matches.data&&<h2 className="text-xs font-bold">{matches.data.sandbox?"Test":"Live"} accounts · {matches.data.accounts.length===20?"Showing first 20. Narrow your search.":matches.data.accounts.length+" found"}</h2>}
        {matches.data?.accounts.map(a=><article key={a.id} className="rounded-xl border bg-white p-4">
          <button type="button" className="font-bold underline" onClick={()=>{pin(a.id);setSearchDraft(a.name);setSearch(a.name);setPage(1)}}>{a.name}</button> <span className="text-xs text-slate-600">{a.email}</span> <Statement id={a.id}/>
          <dl className="grid grid-cols-2 gap-3 mt-3 lg:grid-cols-5">{[["Net earnings",a.earned],["Deposited",a.deposits],["Withdrawn",a.withdrawals],["Held sales (gross)",a.pending],["Available",a.available]].map(([label,value])=><div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="font-bold">{money(Number(value))}</dd></div>)}</dl>
        </article>)}
      </div>}
      <Message loading={current.loading} error={current.error}/>
      {tab === "ledger" && entries.data && !entries.loading && <div className="divide-y">{entries.data.entries.map(entry => <div className="flex flex-wrap justify-between gap-2 p-3 text-xs" key={entry.id}>
        <div className="min-w-0"><p className="font-bold">{pretty(entry.kind)} · {entry.user.name}</p><p className="mt-1 text-slate-500">{entry.user.email}</p><p className="mt-1 break-all text-xs text-slate-500"><ShortRef value={entry.reference}/> · {when(entry.createdAt)}</p>{entry.orderId && <Link className="mt-1 block text-amber-800 underline" href={`/admin/orders?search=${encodeURIComponent(entry.orderId)}`}>Order {entry.orderId.slice(0, 8)} →</Link>}</div><strong>{money(entry.amount)}</strong></div>)}{!entries.data.entries.length && <p className="p-5 text-xs text-slate-500">No matching ledger entries.</p>}</div>}
      {tab === "holds" && holds.data && !holds.loading && <div className="divide-y">{holds.data.holds.map(hold => <div className="flex flex-wrap justify-between gap-2 p-3 text-xs" key={hold.id}>
        <div className="min-w-0"><p className="font-bold">{sellerNames[hold.vendorId] || `Seller ${hold.vendorId.slice(0, 8)}`} · {pretty(hold.status)}</p><p className="mt-1 text-slate-500">Order: {pretty(hold.order.status)} · Payment: {pretty(hold.order.paymentStatus)} · {when(hold.createdAt)}</p>
          <Link className="mt-1 block break-all text-amber-800 underline" href={`/admin/orders?search=${encodeURIComponent(hold.orderId)}`}>Review order {hold.orderId.slice(0, 8)} →</Link></div><strong>{money(hold.amount)}</strong></div>)}{!holds.data.holds.length && <p className="p-5 text-xs text-slate-500">No matching seller holds.</p>}</div>}
      {paging && <Pagination current={paging.page} pages={paging.pages} total={paging.total} onChange={setPage}/>}
    </section>
  </main>;
}

export function AdminOperationsSummary({ embedded = false }: { embedded?: boolean }) {
  const { data, loading, error, reload } = useAdminQuery<Summary>(`${base}/summary`);
  const contents = <section className="space-y-3">
    <PageHeading title={embedded ? "Operational attention" : "Work queues"} subtitle="Choose a queue to review its records." onRefresh={reload}/>
    {!embedded && <div className="flex justify-end">
      <Link href="/admin/notifications" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:border-amber-400 focus-visible:outline-amber-500">
        Notifications <span aria-hidden="true">→</span>
      </Link>
    </div>}
    <Message loading={loading} error={error}/>
    {data && <><p className="text-[11px] text-slate-500">As of {when(data.asOf)}</p>
      <div className="cmx-queues">{[["Orders & fulfilment",["overdueSellerHandoffs","ordersWithOverdueConfirmation","pendingOrders","orders","paidOrders","activeHolds"]],["Trust & access",["openCases","verificationQueue","pendingSellers","flaggedAccounts","suspendedAccounts"]]].map(([title,keys])=>{
 const rows=(keys as string[]).map(key=>tiles.find(t=>t.key===key)!).filter(t=>!data.grants||data.grants.includes(t.route.split("?")[0].slice(7)))
 return rows.length?<section key={String(title)}><h3>{title}</h3>{rows.map(t=><Link className="cma-line" key={t.key} href={t.route} data-alert={!!data.metrics[t.key]&&!["orders","paidOrders","suspendedAccounts"].includes(t.key)}>{t.label}<b>{data.metrics[t.key]?.toLocaleString()??"—"}</b></Link>)}</section>:null
 })}</div>
      {(!data.grants||data.grants.includes("orders"))&&<section className="rounded-xl border bg-white p-4"><h2 className="text-sm font-black">Recent orders</h2><div className="mt-2 divide-y">{data.recentOrders.map(order => <Link className="flex flex-wrap justify-between gap-2 py-3 text-xs hover:bg-slate-50" key={order.id} href={`/admin/orders?search=${encodeURIComponent(order.id)}`}><span><strong className="block">{order.buyer.name}</strong><span className="text-slate-500">{when(order.createdAt)} · {pretty(order.status)} · {pretty(order.paymentStatus)}</span></span><span className="font-bold">{money(order.total)} →</span></Link>)}{!data.recentOrders.length && <p className="py-3 text-xs text-slate-500">No orders recorded.</p>}</div></section>}
    </>}
  </section>;
  return embedded ? contents : <AdminShell title="Operations"><main className="mx-auto max-w-7xl p-4 sm:p-6">{contents}</main></AdminShell>;
}

type NotificationsResult = { success: boolean; total: number; unread: number; recent: { id: string; type: string; title: string; createdAt: string; readAt: string | null }[]; caveat: string };
export function AdminNotifications() {
  const { data, loading, error, reload } = useAdminQuery<NotificationsResult>(`${base}/notifications`);
  return <AdminShell title="Operations · Notification log"><main className="mx-auto max-w-6xl space-y-4 p-4 sm:p-6">
    <Link href="/admin/operations" className="inline-flex py-2 text-xs font-semibold text-slate-700 hover:underline">← Back to Operations</Link>
    <PageHeading title="In-app notification log" subtitle="Review recent account alerts and see how many are still unread." onRefresh={reload}/><Message loading={loading} error={error}/>
    {data && <><p className="text-xs text-slate-500">Read status applies only to in-app alerts. This log cannot confirm email or push delivery.</p>
      <div className="grid grid-cols-2 gap-3"><div className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">Total recorded</p><p className="text-2xl font-black">{data.total.toLocaleString()}</p></div><div className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">Unread</p><p className="text-2xl font-black">{data.unread.toLocaleString()}</p></div></div>
      <div className="divide-y rounded-xl border bg-white">{data.recent.map(row => <div key={row.id} className="flex flex-wrap justify-between gap-2 p-4 text-xs"><div><strong>{row.title}</strong><p className="mt-1 text-slate-500">{pretty(row.type)} · {when(row.createdAt)}</p></div><span>{row.readAt ? "Read" : "Unread"}</span></div>)}{!data.recent.length && <p className="p-4 text-xs text-slate-500">No notifications recorded.</p>}</div>
    </>}
  </main></AdminShell>;
}
