"use client";
import ShortRef from "@/components/common/ShortRef";
import { useState, useEffect, useRef } from "react";
import { loadPopup } from "./PaystackSandboxPanel";
const fmt = (n: number) =>
  "₦" +
  n.toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
async function api(path: string, body?: unknown) {
  const r = await fetch(
    (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
      "/api/wallet/paystack/live/" +
      path,
    {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + localStorage.getItem("campusmart-token"),
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    },
  );
  if (!r.ok)
    throw Error(
      "Unable to confirm. Check recent requests before trying again.",
    );
  return r.json();
}
export function Fund({ refresh }: { refresh: () => void }) {
  const [digits, set] = useState(""),
    [quote, Q] = useState<number>(),
    [message, say] = useState(""),
    [busy, B] = useState(false);
  const lock = useRef(false),
    amount = Number(digits);
  async function start() {
    if (lock.current) return;
    lock.current = true;
    B(true);
    say("");
    function release() {
      lock.current = false;
      B(false);
    }
    try {
      if (!quote) {
        Q((await api("fund", { amount })).kobo);
        release();
        return;
      }
      const Popup = await loadPopup();
      const d = await api("fund", { amount, confirmedKobo: quote });
      const close = () => {
        say("Check recent requests for your payment status.");
        release();
        refresh();
      };
      new Popup().resumeTransaction(d.accessCode, {
        onCancel: close,
        onError: close,
        onSuccess: async () => {
          try {
            const v = await api("verify", { reference: d.reference });
            say(
              v.status === "success"
                ? fmt(amount) + " credited to your wallet."
                : "Verification pending. Check recent requests.",
            );
          } catch {
            say("Check recent requests before paying again.");
          } finally {
            release();
            refresh();
            Q(undefined);
            set("");
          }
        },
      });
    } catch {
      say("Payment unavailable. Check recent requests before retrying.");
      release();
    }
  }
  return (
    <section className="cmw-form">
      <p id="cmw-dialog-sandbox-info">
        Pay by bank transfer in Paystack. Use the bank details shown for this
        transaction only.
      </p>
      <label>
        Wallet credit (₦1,000 to ₦50,000)
        <input
          inputMode="numeric"
          disabled={busy}
          value={digits ? amount.toLocaleString("en-NG") : ""}
          onChange={(e) => {
            Q(undefined);
            set(e.target.value.replace(/\D/g, "").slice(0, 5));
            say("");
          }}
        />
      </label>
      {quote && (
        <p>
          Paystack processing fee {fmt(quote / 100 - amount)} · Wallet credit{" "}
          {fmt(amount)}
        </p>
      )}
      <button
        className="cmw-primary"
        disabled={busy || amount < 1000 || amount > 50000}
        onClick={start}
      >
        {busy
          ? "Please wait…"
          : quote
            ? "Pay " + fmt(quote / 100)
            : "Review fee"}
      </button>
      <p role="status">{message}</p>
    </section>
  );
}
type Item = {
  reference: string;
  kind: string;
  status: string;
  amount: number;
  feeKobo: number;
};
export function Requests({
  refresh,
  hidden,
}: {
  refresh: () => void;
  hidden: boolean;
}) {
  const [items, set] = useState<Item[]>([]),
    [msg, say] = useState("");
  useEffect(() => {
    let active = true;
    api("activity")
      .then((d) => {
        if (active) set(d.items);
      })
      .catch(() => say("Unable to load recent requests."));
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="cmw-panel">
      <h2>Recent Paystack requests</h2>
      <p role="status">{msg}</p>
      {!items.length && !msg && <p>No recent requests.</p>}
      {items.map((i) => (
        <div className="cmw-entry" key={i.reference}>
          <div className="cmw-entry-info">
            <strong>
              {i.kind} · {i.status}
            </strong>
            <small><ShortRef value={i.reference}/></small>
            {!hidden && (
              <small>
                {fmt(i.amount)} · Fee {fmt(i.feeKobo / 100)}
              </small>
            )}
          </div>
          {["pending", "review"].includes(i.status) && (
            <button
              className="cmw-light-button"
              onClick={async () => {
                try {
                  const v = await api("verify", { reference: i.reference });
                  if (v.status === i.status)
                    say("Still awaiting confirmation. Do not pay again.");
                  else refresh();
                } catch {
                  say("Unable to confirm this request yet.");
                }
              }}
            >
              Check status
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
