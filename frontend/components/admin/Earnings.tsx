"use client";
import {Books,useBooks} from "./Books";
import { useState } from "react";
export type Funds = {
  environment?: "live" | "sandbox" | "restricted";
  checksPass?: boolean;
  buyerFees?: number;
  commissions?: number;
  pendingWithdrawals?: number;
  openFees?: number;
  walletRecords: number;
  recordedWalletBalanceTotal: number;
  ledgerEntries: number;
  holdGroups: { count:number; status: string; totalAmount: number }[];
};
const money = (n: number) =>
  "₦" + n.toLocaleString("en-NG", { maximumFractionDigits: 2 });
const valid = (n: unknown): n is number =>
  typeof n === "number" && n >= 0 && Number.isSafeInteger(Math.round(n * 100));
const fields = [
  "Cleared cash in bank and provider accounts",
  "Costs incurred, including processing fees",
  "CampusMart earnings already withdrawn",
  "Extra reserve for refunds, disputes and unpaid bills",
];
export function estimate(gross: number, reserves: number, values: string[]) {
  if (
    values.length !== 4 ||
    values.some((v) => !/^\d{1,12}(\.\d{1,2})?$/.test(v)) ||
    !valid(gross) ||
    !valid(reserves)
  )
    return null;
  const [cash, costs, drawn, extra] = values.map((v) =>
    Math.round(Number(v) * 100),
  );
  const excess = cash - Math.round(reserves * 100) - extra;
  const income = Math.round(gross * 100) - costs - drawn;
  return {
    limit: Math.max(0, Math.min(excess, income)) / 100,
    shortfall: Math.max(0, -excess) / 100,
  };
}
function Check({ gross, reserves,drawn }: {drawn:number; gross: number; reserves: number }) {
  const [values, set] = useState(fields.map((_,i) => i===2?drawn.toFixed(2):""));
  const result = estimate(gross, reserves, values);
  return (
    <details className="cmx-check">
      <summary>Estimate a withdrawal limit</summary>
      <p>
        Match all amounts to the same ledger snapshot. Enter current cleared
        cash after previous payouts. Count each balance once and exclude
        unsettled receipts. Use lifetime costs and platform withdrawals. Include
        unpaid obligations in the extra reserve.
      </p>
      <div>
        {fields.map((f, i) => (
          <label key={f}>
            {f} (₦)
            <input
              inputMode="decimal" readOnly={i===2}
              placeholder="Enter amount"
              value={values[i]}
              onChange={(e) =>
                set(values.map((v, j) => (i === j ? e.target.value : v)))
              }
            />
          </label>
        ))}
      </div>
      <output>
        {!result
          ? "Enter all amounts, including any zeros. Use digits and up to two decimal places."
          : result.shortfall
            ? "Reserve shortfall " +
              money(result.shortfall) +
              " · Do not withdraw"
            : "Estimated upper limit " + money(result.limit)}
      </output>
      <p>
        Limited to the lower of remaining earnings and cleared cash above
        reserves. Verify statements and refresh before acting. Inputs stay on
        this page. No transfers are made.
      </p>
    </details>
  );
}
export default function Earnings({ data: d }: { data: Funds }) {
  const held = d.holdGroups.find((h) => h.status === "held")?.totalAmount ?? 0;
  const gross =
    valid(d.buyerFees) && valid(d.commissions)
      ? d.buyerFees + d.commissions
      : null;
  const live = d.environment === "live";
  const sandbox = d.environment === "sandbox";
  const parts = [
    d.recordedWalletBalanceTotal,
    held,
    d.pendingWithdrawals,
    d.openFees,
  ];
  const reserves = parts.every(valid) ? parts.reduce((a, n) => a + n, 0) : null;
  const {book,issue,reload}=useBooks()
  const synced=book&&book.environment===d.environment&&book.gross===gross
  const ready = synced&&live && d.checksPass && valid(gross) && valid(reserves);
  return (
    <section className="cmx-funds">
      <div>
        <small>
          {sandbox
            ? "Sandbox · Test funds"
            : live
              ? "Live ledger"
              : "Restricted · Check backend"}
        </small>
        <h3>CampusMart gross earnings</h3>
        <strong>
          {gross === null || d.checksPass === false
            ? "Review ledger"
            : money(gross)}
        </strong>
        <p>
          Buyer fees across completed orders{" "}
          <b>{valid(d.buyerFees) ? money(d.buyerFees) : "—"}</b>
        </p>
        <p>
          Seller commissions{" "}
          <b>{valid(d.commissions) ? money(d.commissions) : "—"}</b>
        </p>
        <small>All time, before expenses and withdrawals</small>
      </div>
      <div>
        <h3>Funds to keep aside</h3>
        {[
          "Wallet balances",
          "Open seller holds",
          "Reserved withdrawals",
          "Unsettled order fees",
        ].map((label, i) =>
          sandbox && i > 1 ? null : (
            <p key={label}>
              {label}
              <b>{valid(parts[i]) ? money(parts[i]!) : "—"}</b>
            </p>
          ),
        )}
        {live && reserves !== null && (
          <p>
            <b>Recorded reserves</b>
            <b>{money(reserves)}</b>
          </p>
        )}
        <small>
          {d.walletRecords} wallets · {d.ledgerEntries} ledger entries
        </small>
      </div>
      {synced?<Books book={book} reload={reload}/>:<aside>{issue||(book?"Earnings don’t match this ledger. Refresh and check the API.":"Checking earnings history…")}</aside>}
      {ready ? (
        <Check drawn={book.withdrawn} key={book.withdrawn} gross={gross} reserves={reserves} />
      ) : (
        <aside>
          {sandbox
            ? "Sandbox earnings cannot be withdrawn."
            : "Estimate unavailable. Check wallet mode, migration and backend release."}
        </aside>
      )}
    </section>
  );
}
