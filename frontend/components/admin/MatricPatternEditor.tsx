"use client";
import presets from "./matricSuggestions.json";
import { useState } from "react";
type Format = {
  label: string;
  pattern: string;
  enabled?: boolean;
  example?: string;
};
function read(value: string): Format[] {
  if (!value) return [];
  try {
    const data = JSON.parse(value);
    if (
      Array.isArray(data) &&
      data.every((x) => typeof x?.pattern === "string")
    )
      return data;
  } catch {}
  return [{ label: "Existing format", pattern: value }];
}
function shape(example: string, vary = false) {
  if (!/^[A-Z0-9./-]+$/.test(example) || !/[0-9]/.test(example)) return "";
  return example.replace(/[0-9]+|[A-Z]+|\./g, (s) =>
    s === "."
      ? "\\."
      : /^\d/.test(s)
        ? "\\d{" + s.length + "}"
        : vary && !/^(DE|PG|ND|HND|UG|NOU|KASU|FUDMA|BHU|FPE|CP|U|D)$/.test(s)
          ? "[A-Z]{" + s.length + "}"
          : s,
  );
}
const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
export default function MatricPatternEditor({
  campus = "",
  value,
  onChange,
}: {
  campus?: string;
  value: string;
  onChange: (s: string) => void;
}) {
  const rows = read(value),
    [test, setTest] = useState("");
  const suggested = presets.find((x) => key(campus).startsWith(key(x.name)));
  function save(data: Format[]) {
    onChange(data.length ? JSON.stringify(data) : "");
  }
  function edit(i: number, changes: Partial<Format>) {
    save(rows.map((r, n) => (n === i ? { ...r, ...changes } : r)));
  }
  const matches = rows.filter(
    (r) =>
      r.enabled !== false &&
      r.example &&
      r.pattern &&
      [shape(r.example), shape(r.example, true)].includes(r.pattern) &&
      new RegExp("^" + r.pattern + "$").test(test),
  );
  return (
    <div className="cm3-formats space-y-3 text-sm">
      <h3 className="font-bold">Accepted formats · {rows.length}/8</h3>
      <p>
        Use fictional numbers. Each digit can change. Letters and separators
        stay fixed unless you allow different letter codes. One enabled format
        must match.
      </p>
      {suggested && (
        <section className="rounded-lg bg-amber-50 p-3">
          <b>Suggested examples</b> ·{" "}
          <a
            className="underline"
            href={suggested.url}
            target="_blank"
            rel="noreferrer"
          >
            Check campus source
          </a>
          <p>
            Confirm current and transfer formats before enabling checks. These
            examples may cover only some courses or years.
          </p>
          {suggested.examples.map((example) => (
            <button
              type="button"
              key={example}
              className="cm3-btn"
              disabled={
                rows.length >= 8 || rows.some((x) => x.example === example)
              }
              onClick={() =>
                save([
                  ...rows,
                  {
                    label: "Campus format " + (rows.length + 1),
                    example,
                    enabled: true,
                    pattern: shape(example, true),
                  },
                ])
              }
            >
              + {example}
            </button>
          ))}
        </section>
      )}
      {rows.map((r, i) => {
        const varying =
          !!r.example &&
          r.pattern.includes("[A-Z]") &&
          shape(r.example, true) === r.pattern;
        return (
          <section key={i} className="space-y-2 rounded-lg border p-3">
            <div className="flex justify-between">
              <label>
                <input
                  type="checkbox"
                  checked={r.enabled !== false}
                  onChange={(e) => edit(i, { enabled: e.target.checked })}
                />{" "}
                Accept format
              </label>
              <button
                type="button"
                className="text-red-800"
                onClick={() => save(rows.filter((_, n) => n !== i))}
              >
                Remove
              </button>
            </div>
            <label>
              Format name
              <input
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={r.label}
                onChange={(e) => edit(i, { label: e.target.value })}
              />
            </label>
            <label>
              Example number
              <input
                type="text"
                maxLength={60}
                placeholder={
                  r.pattern ? "Saved rule · type to replace" : "DE.2021/12345"
                }
                value={r.example || ""}
                onChange={(e) => {
                  const example = e.target.value
                    .toUpperCase()
                    .replace(/\s/g, "");
                  edit(i, { example, pattern: shape(example, varying) });
                }}
              />
            </label>
            {!r.pattern && (
              <p role="alert">
                Enter digits, optionally with letters, dots, slashes or hyphens.
              </p>
            )}
            {r.example && shape(r.example) !== shape(r.example, true) && (
              <label>
                <input
                  type="checkbox"
                  checked={varying}
                  onChange={(e) =>
                    edit(i, { pattern: shape(r.example!, e.target.checked) })
                  }
                />{" "}
                Allow different letters of the same length
              </label>
            )}
            {r.example && r.pattern === shape(r.example, varying) && (
              <p>
                Accepts{" "}
                {r.pattern
                  .replace(/\\d\{(\d+)\}/g, (_, n) => "#".repeat(+n))
                  .replace(/\[A-Z\]\{(\d+)\}/g, (_, n) => "A".repeat(+n))
                  .replace(/\\\./g, ".")}{" "}
                · # means any digit
              </p>
            )}
          </section>
        );
      })}
      <button
        type="button"
        disabled={rows.length >= 8}
        className="cm3-btn"
        onClick={() =>
          save([
            ...rows,
            {
              label: !rows.length
                ? "Regular"
                : rows.length === 1
                  ? "Transfer"
                  : "Format " + (rows.length + 1),
              pattern: "",
            },
          ])
        }
      >
        + Add format
      </button>
      {!rows.some((r) => r.enabled !== false) && (
        <p role="alert">
          Enable at least one format or turn off checking above.
        </p>
      )}
      <label>
        Try an example before saving
        <input
          type="text"
          maxLength={90}
          value={test}
          onChange={(e) =>
            setTest(e.target.value.toUpperCase().replace(/\s/g, ""))
          }
        />
      </label>
      {test && (
        <p aria-live="polite">
          {matches.length
            ? "Matches " + matches.map((m) => m.label).join(", ")
            : "No matching example. Older custom rules are only checked on the server."}
        </p>
      )}
    </div>
  );
}
