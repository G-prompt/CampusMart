"use client";
import ShortRef from "@/components/common/ShortRef";
import { useEffect, useState, FormEvent, useRef } from "react";
const base =
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
  "/api/wallet/paystack/sandbox";
async function call(path: string, body?: unknown,live=false) {
  const r = await fetch((live?base.replace("/sandbox","/live"):base) + path, {
    cache: "no-store",
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + localStorage.getItem("campusmart-token"),
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json();
  if (!r.ok || !data.success)
    throw Error(data.message || "Check recent requests before retrying.");
  return data;
}
const money = (n: number) =>
  "₦" +
  n.toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
type Row = {
  reference: string;
  status: string;
  createdAt: string;
  amountNaira?: number;
  amountKobo?: number;
  amount?: number;
  fee?: number;
  lastFour?: string;
};
type Activity = {
  balance: number;
  enabled: boolean;
  more: boolean;
  funding: Row[];
  payouts: Row[];
};
const api=call;
export function TestActivity({sandbox,
  hidden,
  revision,
}: {
  sandbox:boolean;hidden: boolean;
  revision: number;
}) {
  const [data, set] = useState<Activity>(),
    [page, go] = useState(1),
    [error, warn] = useState("");
  useEffect(() => {
    let alive = true;
    const load = () =>
      api("/activity?page=" + page)
        .then((d) => {
          if (alive) {
            set(d);
            warn("");
          }
        })
        .catch((e) => {
          if (alive) warn(e.message);
        });
    load();
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 30000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [page, revision]);
  return (
    <section className="cmw-panel">
      <div className="cmw-section-heading">
        <h2>{sandbox?"Test deposits and withdrawals":"Paystack · Test balance"}</h2>
        {!sandbox&&<strong>{hidden ? "₦••••" : data ? money(data.balance) : "…"}</strong>}
      </div>
      <p className="cmw-note">
        Only verified test deposits count. Pending transfers reserve their
        amount and fee. {sandbox?"Test purchases and refunds appear in your order history below.":"This balance is for test orders only."}
      </p>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <div className="cmw-history">
            {[...data.funding, ...data.payouts]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .map((r) => (
                <div className="cmw-entry" key={r.reference}>
                  <div className="cmw-entry-info">
                    <strong>
                      {r.amountNaira
                        ? "Deposit"
                        : "Transfer to ••••" + r.lastFour}{" "}
                      · {r.status.replace(/_/g, " ")}
                    </strong>
                    <small>
                      {new Date(r.createdAt).toLocaleString("en-NG")} · Fee{" "}
                      {money(
                        r.fee ??
                          (r.amountKobo || 0) / 100 - (r.amountNaira || 0),
                      )}
                    </small>
                    <small style={{ overflowWrap: "anywhere" }}>
                      <ShortRef value={r.reference}/>
                    </small>
                  </div>
                  <strong>{money(r.amountNaira || r.amount || 0)}</strong>
                </div>
              ))}
          </div>
          {!data.funding.length && !data.payouts.length && (
            <p>No test transactions yet.</p>
          )}
          {(page > 1 || data.more) && (
            <div className="cmw-pages">
              <button disabled={page === 1} onClick={() => go(page - 1)}>
                Previous
              </button>
              Page {page}
              <button disabled={!data.more} onClick={() => go(page + 1)}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
export function Withdraw({live=false,
  ready,
  setup,
  refresh,
}: {
  live?:boolean;ready: boolean;
  setup: () => void;
  refresh: () => void;
}) {
  const api=(path:string,body?:unknown)=>call(path,body,live);
  const [banks, list] = useState<{ code: string; name: string }[]>([]),
    [balance, setBalance] = useState<number>(),
    [bank, B] = useState(""),
    [account, A] = useState(""),
    [amount, M] = useState(""),
    [pin, P] = useState(""),
    [quote, Q] = useState<{ name: string; fee: number; reference: string }>(),
    [message, say] = useState(""),
    [busy, wait] = useState(false),
    [done, finish] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    if (ready)
      Promise.all([api("/banks"), api("/activity")])
        .then(([b, a]) => {
          list(b.banks);
          setBalance(a.balance);
        })
        .catch((e) => say(e.message));
  }, [ready]);
  if (!ready)
    return (
      <button className="cmw-primary" onClick={setup}>
        Set up your transaction PIN
      </button>
    );
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    wait(true);
    say("");
    const body = { bank, account, amount: Number(amount) };
    try {
      if (!quote) {
        const q = await api("/preview", body);
        Q({
          name: q.name,
          fee: q.fee,
          reference: (live?"cm-out-":"cm-test-") + crypto.randomUUID(),
        });
      } else {
        const r = await api("/withdraw", { ...body, ...quote, pin });
        finish(true);
        say((live?"Bank transfer · ":"Test transfer · ") + r.status + " · " + r.reference);
        refresh();
      }
    } catch (e) {
      say(
        e instanceof Error ? e.message : "Check recent activity before retrying.",
      );
    } finally {
      P("");
      wait(false);
      lock.current = false;
    }
  }
  return (
    <form className="cmw-form" onSubmit={submit}>
      <p>
        {live?"Bank withdrawal ·":"Test money only ·"}{" "}
        {balance === undefined
          ? "Loading balance…"
          : money(balance) + " available"}
      </p>
      {!done && (
        <>
          <fieldset className="grid gap-3" disabled={busy || !!quote}>
            <label>
              Bank
              <select
                required
                className="w-full rounded-xl border bg-transparent p-3"
                value={bank}
                onChange={(e) => B(e.target.value)}
              >
                <option value="">Select a bank</option>
                {banks.map((b) => (
                  <option key={b.code + b.name} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Account number
              <input
                required
                inputMode="numeric"
                pattern="[0-9]{10}"
                maxLength={10}
                value={account}
                onChange={(e) => A(e.target.value)}
              />
            </label>
            <label>
              Amount in naira
              <input
                type="number"
                min="100"
                max="50000"
                required
                value={amount}
                onChange={(e) => M(e.target.value)}
              />
            </label>
          </fieldset>
          {quote && (
            <>
              <strong>{quote.name}</strong>
              <p>
                Recipient gets {money(+amount)} · Fee {money(quote.fee)} · Total{" "}
                {money(+amount + quote.fee)}
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  Q(undefined);
                  P("");
                  say("");
                }}
              >
                Edit details
              </button>
              <label>
                Six-digit transaction PIN
                <input
                  type="password"
                  autoComplete="off"
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={pin}
                  onChange={(e) => P(e.target.value)}
                />
              </label>
            </>
          )}
          <button
            className="cmw-primary"
            disabled={
              busy ||
              balance === undefined ||
              (!!quote && +amount + quote.fee > balance)
            }
          >
            {busy
              ? "Checking…"
              : !quote
                ? "Verify account"
                : +amount + quote.fee > (balance ?? 0)
                  ? "Insufficient funds"
                  : live?"Confirm bank transfer":"Confirm test transfer"}
          </button>
        </>
      )}
      <p style={{ overflowWrap: "anywhere" }} role="status">
        {message}
      </p>
    </form>
  );
}
