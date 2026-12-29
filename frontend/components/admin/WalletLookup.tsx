"use client";
import ShortRef from "@/components/common/ShortRef";
import { useState, useRef } from "react";
const api =
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
  "/api/admin/paystack-tests";
type Person = {
  reference?: string;
  status?: string;
  amount?: number;
  id: string;
  name: string;
  email: string;
};
type RecordRow = {
  reference?: string;
  orderId?: string;
  amount?: number;
  amountNaira?: number;
  amountKobo?: number;
  status?: string;
  kind?: string;
  lastFour?: string;
  fee?: number;
  createdAt: string;
};
type Detail = {
  user: Person & { wallet?: { balance: number } };
  ledger: number;
  balance: number;
  more: boolean;
  testEntries?:RecordRow[]; testHolds?:RecordRow[]; entries: RecordRow[];
  payouts: RecordRow[];
  payments?:RecordRow[];funding: RecordRow[];
  holds: RecordRow[];
};
const fmt = (n: number) =>
  "₦" + n.toLocaleString("en-NG", { maximumFractionDigits: 2 });
export default function WalletLookup() {
  const [q, set] = useState(""),
    [people, show] = useState<Person[]>([]),
    [detail, view] = useState<Detail>(),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [selected, choose] = useState(""),
    [page, num] = useState(1),
    [more, next] = useState(false),
    [query, remember] = useState("");
  const running = useRef(false);
  async function call(path: string, method = "GET") {
    const r = await fetch(api + path, {
      method,
      cache: "no-store",
      headers: {
        Authorization:
          "Bearer " + sessionStorage.getItem("campusmart-admin-token"),
      },
    });
    const d = await r.json();
    if (!r.ok || !d.success) throw Error(d.message || "Cannot read records.");
    return d;
  }
  async function load(id: string, p = 1, search = query, ref?: string) {
    if (running.current) return;
    running.current = true;
    wait(true);
    warn("");
    try {
      if (ref)
        await call("/payouts/" + encodeURIComponent(ref) + "/check", "POST");
      const data = await call(
        (!id && search === "" ? "/payouts" : "/wallets") +
          (id ? "/" + encodeURIComponent(id) : "") +
          "?page=" +
          p +
          "&q=" +
          encodeURIComponent(search),
      );
      remember(search);
      choose(id);
      num(p);
      next(data.more);
      view(id ? data : undefined);
      show(id ? [] : data.items);
      if (!id && !data.items.length)
        warn(search ? "No matching accounts." : "No pending transfers.");
    } catch (e) {
      warn(e instanceof Error ? e.message : "Unable to load wallet.");
    } finally {
      wait(false);
      running.current = false;
    }
  }
  const button =
    "rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-40";
  return (
    <section className="rounded-2xl border bg-white p-5 text-slate-900 shadow-sm">
      <h2 className="text-lg font-bold">Wallet records</h2>
      <form
        className="my-3 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          load("", 1, q.trim());
        }}
      >
        <input
          aria-label="Search wallets"
          className="min-w-0 flex-1 rounded-xl border p-3"
          placeholder="Name, email or transaction reference"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <button
          className="rounded-xl bg-slate-900 px-5 py-3 text-white"
          disabled={!q.trim() || busy}
        >
          Search
        </button>
      </form>
      <button
        className={button}
        disabled={busy}
        onClick={() => {
          set("");
          load("", 1, "");
        }}
      >
        Pending requests
      </button>
      {busy && <p>Checking records…</p>}
      {error && (
        <p role="alert" className="text-rose-700">
          {error}
        </p>
      )}
      {people.map((u) => (
        <button
          className="flex w-full flex-wrap justify-between break-all border-t py-3 text-left"
          key={u.reference || u.id}
          onClick={() => load(u.id)}
        >
          <b>{u.name}</b>
          <span>
            {u.reference
              ? u.status + " · " + fmt(u.amount || 0) + " · " + "…" + u.reference.slice(-8)
              : u.email}{" "}
            · View history →
          </span>
        </button>
      ))}
      {detail && (
        <>
          <button className={button} onClick={() => load("")}>
            Back to matches
          </button>
          <h3 className="mt-4 font-bold">
            {detail.user.name} · {detail.user.email}<small className="block break-all font-normal">User · <ShortRef value={selected}/></small>
          </h3>
          <p>
            Live wallet {fmt(detail.user.wallet?.balance ?? 0)} · Net entries{" "}
            {fmt(detail.ledger)} · Test balance {fmt(detail.balance)}
          </p>
          {(detail.user.wallet?.balance ?? 0) !== detail.ledger && (
            <p className="text-rose-700">
              Balance differs from recorded entries. Check opening balances and
              adjustments.
            </p>
          )}
          {(
            [
              ["Live payment requests",detail.payments||[]],["Live wallet entries", detail.entries],
              ["Seller holds", detail.holds],
              ["Test orders",detail.testEntries||[]],["Test seller holds",detail.testHolds||[]],["Test deposits", detail.funding],
              ["Test withdrawals", detail.payouts],
            ] as const
          ).map(([title, rows]) => (
            <div key={title}>
              <h4 className="mt-4 font-bold">{title}</h4>
              {!rows.length && (
                <p className="text-sm text-slate-500">
                  No records on this page.
                </p>
              )}
              {rows.map((r) => (
                <div
                  className="flex flex-wrap items-center justify-between gap-3 border-t py-3 text-sm"
                  key={r.reference || r.orderId}
                >
                  <div className="min-w-0 break-all">
                    <b>
                      {r.kind || r.status}{" "}
                      {r.lastFour && " · ••••" + r.lastFour}
                    </b>{" "}
                    · {new Date(r.createdAt).toLocaleString("en-NG")}
                    <br />
                    <ShortRef value={r.reference || r.orderId}/>
                  </div>
                  <span>
                    {fmt(r.amount ?? r.amountNaira ?? 0)}{" "}
                    {r.amountKobo
                      ? " · Charged " + fmt(r.amountKobo / 100)
                      : r.fee
                        ? " · Fee " + fmt(r.fee)
                        : ""}
                  </span>
                  {(r.lastFour||title==="Live payment requests") && (
                    <button
                      className={button}
                      disabled={busy}
                      onClick={() => load(selected, page, query, r.reference)}
                    >
                      Verify transfer
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </>
      )}
      {(page > 1 || more) && (
        <div className="mt-4 flex items-center gap-3">
          <button
            className={button}
            disabled={busy || page <= 1}
            onClick={() => load(selected, page - 1)}
          >
            Previous
          </button>
          Page {page}
          <button
            className={button}
            disabled={busy || !more}
            onClick={() => load(selected, page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
