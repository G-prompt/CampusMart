import {
  parseUniversityRosterCsv,
  parseCsv,
  normalizeMatricNumber,
  rosterDelimiter,
  flexibleLabels,
  headerKey,
} from "./rosterParser";

export type Correction = Record<number, string>;
export const displayField = (s: string) =>
  s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
function encode(rows: string[][]) {
  return rows
    .map((row) => row.map((v) => '"' + v.replace(/"/g, '""') + '"').join(","))
    .join("\r\n");
}
const labels: Record<string, string> = {
  INVALID_NAME: "Enter at least two parts of the student’s name.",
  FULL_NAME_REQUIRED: "Add the student’s full name.",
  MATRIC_NUMBER_REQUIRED: "Enter a matric number.",
  INVALID_INSTITUTIONAL_EMAIL: "Check the university email address.",
  COLUMN_COUNT_MISMATCH:
    "Column count differs from the header. Fix this row in the source CSV.",
  STUDENT_STATUS_REQUIRED: "Student status is missing.",
  UNSUPPORTED_STUDENT_STATUS:
    "Check the student status against the university record.",
};
export function reviewRoster(
  text: string,
  official: boolean,
  edits: Record<number, Correction> = {},
) {
  const { rows, error } = parseCsv(text, rosterDelimiter(text));
  if (error) throw Error(error.message);
  if (!rows.length)
    throw Error("Choose a CSV containing a header and student records.");
  const columns = rows[0]
    .map((label, i) => ({
      field: flexibleLabels.get(headerKey(label)) || "",
      i,
    }))
    .filter((c) => c.field);
  for (const [key, edit] of Object.entries(edits)) {
    const row = rows[Number(key) - 1];
    for (const { i } of columns) if (edit[i] !== undefined) row[i] = edit[i];
  }
  const result = parseUniversityRosterCsv(
    Object.keys(edits).length ? encode(rows) : text,
    { flexibleHeaders: true, currentStudentsOnly: official },
  );
  if (result.fileErrors.length)
    throw Error(result.fileErrors.map((e) => e.message).join(" "));
  if (!result.totalDataRows)
    throw Error("No student rows found under the headings.");
  const at = (row: string[], field: string) =>
    row[indices.get(field) ?? -1]?.trim() || "";
  const indices = new Map(columns.map((c) => [c.field, c.i]));
  const groups = new Map<string, number[]>();
  for (let i = 1; i < rows.length; i++) {
    const key = normalizeMatricNumber(at(rows[i], "matric_number"));
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(i + 1);
  }
  const rejected = new Map(
    result.rejectedRows.map((r) => [r.sourceRowNumber, r.code]),
  );
  for (const group of groups.values())
    if (group.length > 1)
      for (const n of group)
        if (!rejected.has(n)) rejected.set(n, "DUPLICATE_MATRIC_NUMBER");
  const issues = Array.from(rejected, ([n, code]) => {
    const row = rows[n - 1],
      matric = at(row, "matric_number");
    const name =
      at(row, "full_name") ||
      ["first_name", "middle_name", "last_name"]
        .map((k) => at(row, k))
        .filter(Boolean)
        .join(" ");
    const group = groups.get(normalizeMatricNumber(matric)) || [];
    const reason =
      group.length > 1
        ? "Shared matric number · rows " +
          group.slice(0, 5).join(", ") +
          (group.length > 5 ? " and " + (group.length - 5) + " more" : "")
        : "";
    return {
      n,
      code,
      matric,
      name,
      reason:
        [reason, labels[code]].filter(Boolean).join(". ") ||
        "Check this entry.",
      values: Object.fromEntries(
        columns.map(({ i }) => [i, row[i] || ""]),
      ) as Correction,
    };
  }).sort((a, b) => a.n - b.n);
  const good = result.records.filter((r) => !rejected.has(r.sourceRowNumber));
  if (good.length + issues.length !== result.totalDataRows)
    throw Error("Row counts changed. Check your source file.");
  // Retain only recognised fields. Missing status stays absent, even for attested sources.
  const csv = encode([
    columns.map((c) => c.field),
    ...good.map((r) =>
      columns.map(({ i }) => rows[r.sourceRowNumber - 1][i] || ""),
    ),
  ]);
  return {
    csv,
    columns,
    issues,
    total: result.totalDataRows,
    ready: good.length,
    active: good.filter((r) => r.isActiveStudent).length,
  };
}
export type Review = ReturnType<typeof reviewRoster>;
export function report(review: Review) {
  const safe = (s: string) =>
    /^[\s\u0000-\u001f]*[=+@\-＝＋＠－]/u.test(s) ? "'" + s : s;
  return (
    "\uFEFF" +
    encode([
      ["Source row", ...review.columns.map((c) => c.field), "Review reason"],
      ...review.issues.map((r) => [
        String(r.n),
        ...review.columns.map((c) => safe(r.values[c.i])),
        safe(r.reason),
      ]),
    ])
  );
}
