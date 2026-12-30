"use client";
import { useEffect, useState } from "react";
import { financeAPI } from "./AdminExports";
export type Book = {
  environment: string;
  period: string;
  month: number;
  year: number;
  gross: number;
  withdrawn: number;
  canRecord: boolean;
  rows: { period: string; income: number; draws: number }[];
  history: { withdrawnAt: string; reference: string; amount: number }[];
};
const money = (n: number) =>
  "₦" + n.toLocaleString("en-NG", { maximumFractionDigits: 2 });
export function useBooks() {
  const [book, set] = useState<Book>(),
    [issue, error] = useState(""),
    [version, update] = useState(0);
  useEffect(() => {
    let current = true;
    financeAPI("books")
      .then((d) => {
        if (current) set(d);
      })
      .catch((e) => {
        if (current) error(e.message);
      });
    return () => {
      current = false;
    };
  }, [version]);
  return {
    book,
    issue,
    reload: () => {
      set(undefined);
      error("");
      update((v) => v + 1);
    },
  };
}
export function Books({ book: b, reload }: { book: Book; reload: () => void }) {
  const [busy, set] = useState(false),
    [err, error] = useState("");
  return (
    <div className="cm3-books">
      <h3>
        Platform earnings ·{" "}
        {b.environment === "sandbox" ? "Test records" : "Live records"}
      </h3>
      <dl>
        {[
          [
            new Date(b.period + "-01").toLocaleDateString("en-GB", {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            }),
            b.month,
          ],
          [b.period.slice(0, 4) + " to date", b.year],
          ["Withdrawn to date", b.withdrawn],
          ["Remaining before costs", b.gross - b.withdrawn],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{money(+v)}</dd>
          </div>
        ))}
      </dl>
      <p>
        Periods follow Lagos time. Only withdrawals recorded here reduce the
        remaining figure. Check costs and cash reserves before any payout.
      </p>
      <details>
        <summary>Monthly totals and withdrawal history</summary>
        {b.rows.map((r) => (
          <p key={r.period}>
            {r.period} · Earned {money(r.income)} · Withdrawn {money(r.draws)}
          </p>
        ))}
        <h4>Latest 25 recorded withdrawals</h4>
        {!b.history.length && <p>None recorded.</p>}
        {b.history.map((r) => (
          <p key={r.reference}>
            {new Date(r.withdrawnAt).toLocaleString("en-GB", {
              timeZone: "Africa/Lagos",
            })}{" "}
            WAT · {r.reference} · {money(r.amount)}
          </p>
        ))}
      </details>
      {b.canRecord && (
        <details>
          <summary>
            Record {b.environment === "sandbox" ? "a simulated" : "a completed"}{" "}
            withdrawal
          </summary>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              if (
                busy ||
                !window.confirm(
                  "Record " +
                    money(Number(form.get("amount"))) +
                    " in " +
                    b.environment +
                    " history? This entry is permanent. No transfer will be initiated.",
                )
              )
                return;
              set(true);
              error("");
              try {
                await financeAPI("draws", {
                  ...Object.fromEntries(form),
                  environment: b.environment,
                  confirm: true,
                });
                reload();
              } catch (e) {
                error((e as Error).message);
              } finally {
                set(false);
              }
            }}
          >
            <label>
              Amount (₦)
              <input
                name="amount"
                type="number"
                min="0.01"
                step="0.01"
                required
              />
            </label>
            <label>
              Transfer reference
              <input name="reference" minLength={4} maxLength={90} required />
            </label>
            <label>
              When withdrawn (WAT)
              <input name="date" type="datetime-local" required />
            </label>
            <button disabled={busy} className="cm3-btn">
              Save record
            </button>
          </form>
          <p>This logs a completed withdrawal. It moves no funds.</p>
          {err && <p role="alert">{err}</p>}
        </details>
      )}
    </div>
  );
}
