"use client";
import { useState } from "react";
import {
  displayField,
  report,
  type Correction,
  type Review,
} from "./rosterReview";
const outline =
  "rounded-lg bg-white border border-[#e2d9dd] px-3 py-2 text-xs font-bold text-[#5e1d37] hover:bg-[#faf5f7] disabled:opacity-50";
export function downloadIssues(r: Review) {
  const url = URL.createObjectURL(
    new Blob([report(r)], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "CampusMart-roster-review.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export default function RosterReview({
  review: r,
  busy,
  save,
  onEdit,
  official,
  confirmed,
  overlap,
}: {
  review: Review;
  busy: boolean;
  save: (n: number, v: Correction) => void;
  onEdit: (active: boolean) => void;
  official: boolean;
  confirmed: boolean;
  overlap?: { conflicts: number; alreadyInOtherSources: number };
}) {
  const [page, setPage] = useState(0),
    [edit, setEdit] = useState<number | null>(null),
    [values, setValues] = useState<Correction>({});
  const size = 8,
    count = r.issues.length,
    current = Math.min(page, Math.max(0, Math.ceil(count / size) - 1));
  const close = () => {
    setEdit(null);
    onEdit(false);
  };
  return (
    <div className="mt-5 space-y-4">
      <div className="rounded-xl border border-[#e9e2e5] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-extrabold text-[#331524]" role="status">
            {busy
              ? "Checking roster…"
              : !r.ready
                ? "No rows ready yet"
                : confirmed
                  ? r.ready + " of " + r.total + " ready to import"
                  : "Review the file before importing"}
          </h3>
          <span className="text-xs text-stone-600">
            {r.total} rows · {count} held for review
          </span>
        </div>
        <div className="my-3 h-2 overflow-hidden rounded-full bg-[#f8c653]">
          <div
            className="h-full bg-[#16755c]"
            style={{ width: (100 * r.ready) / r.total + "%" }}
          />
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-stone-600">
          <span>{r.active} active students</span>
          <span>{r.ready - r.active} inactive or unverified</span>
          {overlap && (
            <span>{overlap.alreadyInOtherSources} in other sources</span>
          )}
        </div>
        <p className="mt-3 text-xs text-stone-600">
          Fields · {r.columns.map((c) => displayField(c.field)).join(" · ")}
        </p>
        {!official && !r.columns.some((c) => c.field === "student_status") && (
          <p className="mt-2 text-xs font-medium text-[#704515]">
            No status column. Approve this CSV under Verification to enable full-name and matric matching.
          </p>
        )}
        {!!overlap?.conflicts && (
          <p className="mt-2 text-xs text-amber-900">
            {overlap.conflicts} conflicts with existing sources. These records
            require review before automatic verification.
          </p>
        )}
      </div>
      {count > 0 && (
        <div className="overflow-hidden rounded-xl border border-[#e9e2e5]">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#fcf8ef] px-4 py-3">
            <div>
              <h3 className="text-sm font-extrabold text-[#462936]">
                Needs review · {count}
              </h3>
              <p className="mt-1 text-xs text-stone-600">
                These rows stay out of the import. Download them to fix later.
              </p>
            </div>
            <button
              type="button"
              className={outline}
              onClick={() => downloadIssues(r)}
            >
              ↓ Download rejected CSV
            </button>
          </div>
          {r.issues.slice(current * size, current * size + size).map((row) => (
            <div key={row.n} className="border-t border-[#ede7e9] px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="shrink-0 rounded-md bg-stone-100 px-2 py-1 text-xs font-semibold text-stone-600">
                  Row {row.n}
                </span>
                <div className="min-w-0 flex-1 break-words">
                  <div className="flex flex-wrap items-baseline gap-x-3">
                    <b className="text-sm">{row.name || "Missing name"}</b>
                    <span className="font-mono text-xs text-stone-600">
                      {row.matric || "Missing matric"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#8a4618]">{row.reason}</p>
                </div>
                {row.code !== "COLUMN_COUNT_MISMATCH" && edit !== row.n && (
                  <button
                    type="button"
                    className={outline}
                    disabled={busy || edit !== null}
                    aria-label={"Edit row " + row.n}
                    onClick={() => {
                      setEdit(row.n);
                      setValues({ ...row.values });
                      onEdit(true);
                    }}
                  >
                    Edit
                  </button>
                )}
              </div>
              {edit === row.n && (
                <div className="mt-3 rounded-lg bg-[#faf7f8] p-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {r.columns.map(({ field, i }) => (
                      <label key={i} className="text-xs font-semibold">
                        {displayField(field)}
                        <input
                          value={values[i] || ""}
                          disabled={busy}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.preventDefault();
                          }}
                          onChange={(e) =>
                            setValues({ ...values, [i]: e.target.value })
                          }
                          className="mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-sm"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <button type="button" className={outline} onClick={close}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={
                        busy || !Object.values(values).some((v) => v.trim())
                      }
                      onClick={() => {
                        close();
                        save(row.n, values);
                      }}
                      className="rounded-lg bg-[#601e38] px-3 py-2 text-xs font-bold text-white"
                    >
                      Apply & recheck
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {count > size && (
            <div className="flex items-center justify-between border-t p-3 text-xs">
              <button
                type="button"
                disabled={current === 0 || edit !== null}
                className={outline}
                onClick={() => setPage(current - 1)}
              >
                Previous
              </button>
              Page {current + 1} of {Math.ceil(count / size)}
              <button
                type="button"
                className={outline}
                disabled={(current + 1) * size >= count || edit !== null}
                onClick={() => setPage(current + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
