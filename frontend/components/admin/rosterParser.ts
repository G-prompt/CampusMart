// Local preflight mirrors universityRoster.ts. Server preview and validation remain authoritative.
export function normalizeMatricNumber(value: string): string {
  return value.normalize("NFKC").trim().toUpperCase().replace(/\s+/g, "");
}

export const REQUIRED_ROSTER_HEADERS = [
  "matric_number",
  "full_name",
  "student_status",
] as const;

export const OPTIONAL_ROSTER_HEADERS = ["institutional_email"] as const;

const ALLOWED_ROSTER_HEADERS = new Set<string>([
  ...REQUIRED_ROSTER_HEADERS,
  ...OPTIONAL_ROSTER_HEADERS,
]);

export const MAX_ROSTER_DATA_ROWS = 50_000;

export type UniversityRosterPreparedRecord = {
  sourceRowNumber: number;

  matricNumber: string;

  normalizedMatricNumber: string;

  fullName: string;

  normalizedFullName: string;

  studentStatus: string;

  isActiveStudent: boolean;

  institutionalEmail: string | null;
};

export type UniversityRosterRejectedRow = {
  sourceRowNumber: number;

  code:
    | "COLUMN_COUNT_MISMATCH"
    | "MATRIC_NUMBER_REQUIRED"
    | "FULL_NAME_REQUIRED"
    | "INVALID_NAME"
    | "STUDENT_STATUS_REQUIRED"
    | "UNSUPPORTED_STUDENT_STATUS"
    | "INVALID_INSTITUTIONAL_EMAIL"
    | "DUPLICATE_MATRIC_NUMBER";

  message: string;

  matricNumber?: string | null;
};

export type UniversityRosterFileError = {
  code:
    | "EMPTY_FILE"
    | "HEADER_REQUIRED"
    | "DUPLICATE_HEADER"
    | "MISSING_REQUIRED_HEADER"
    | "UNSUPPORTED_HEADER"
    | "UNCLOSED_QUOTED_FIELD"
    | "TOO_MANY_ROWS";

  message: string;
};

export type UniversityRosterParseResult = {
  valid: boolean;

  headers: string[];

  totalDataRows: number;

  acceptedRecordCount: number;

  rejectedRowCount: number;

  activeRecordCount: number;

  inactiveRecordCount: number;

  records: UniversityRosterPreparedRecord[];

  rejectedRows: UniversityRosterRejectedRow[];

  fileErrors: UniversityRosterFileError[];
};

type ParsedCsv = {
  rows: string[][];

  error?: UniversityRosterFileError;
};

export function normalizeRosterHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_");
}

export function getNormalizedStudentNameTokens(value: string): string[] {
  const cleaned = value
    .normalize("NFKC")
    .trim()
    .toLowerCase()

    .replace(/['’`]/g, "")

    .replace(/[-‐-‒–—/]+/g, " ")

    .replace(/[^\p{L}\p{N}\s]/gu, " ")

    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) {
    return [];
  }

  return cleaned.split(" ").filter(Boolean);
}

export function normalizeStudentFullName(value: string): string {
  return getNormalizedStudentNameTokens(value)
    .sort((first, second) => first.localeCompare(second))
    .join(" ");
}

export function interpretRosterStudentStatus(value: string):
  | {
      valid: true;

      normalizedStatus: string;

      isActiveStudent: boolean;
    }
  | {
      valid: false;

      normalizedStatus: string;
    } {
  const normalizedStatus = value
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

  const activeStatuses = new Set([
    "active",
    "current",
    "registered",
    "enrolled",
  ]);

  const inactiveStatuses = new Set(["inactive", "graduated", "withdrawn"]);

  if (activeStatuses.has(normalizedStatus)) {
    return {
      valid: true,

      normalizedStatus,

      isActiveStudent: true,
    };
  }

  if (inactiveStatuses.has(normalizedStatus)) {
    return {
      valid: true,

      normalizedStatus,

      isActiveStudent: false,
    };
  }

  return {
    valid: false,

    normalizedStatus,
  };
}

export function normalizeInstitutionalEmail(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase();
}

export function isValidInstitutionalEmail(value: string): boolean {
  const normalized = normalizeInstitutionalEmail(value);

  if (!normalized) {
    return false;
  }

  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

export function parseCsv(csvText: string, delimiter = ","): ParsedCsv {
  const rows: string[][] = [];

  let row: string[] = [];

  let field = "";

  let insideQuotes = false;

  for (let index = 0; index < csvText.length; index += 1) {
    const character = csvText[index];

    if (character === '"') {
      if (insideQuotes && csvText[index + 1] === '"') {
        field += '"';

        index += 1;

        continue;
      }

      insideQuotes = !insideQuotes;

      continue;
    }

    if (!insideQuotes && character === delimiter) {
      row.push(field);

      field = "";

      continue;
    }

    if (!insideQuotes && (character === "\n" || character === "\r")) {
      if (character === "\r" && csvText[index + 1] === "\n") {
        index += 1;
      }

      row.push(field);

      field = "";

      if (!isBlankCsvRow(row)) {
        rows.push(row);
      }

      row = [];

      continue;
    }

    field += character;
  }

  if (insideQuotes) {
    return {
      rows,

      error: {
        code: "UNCLOSED_QUOTED_FIELD",

        message:
          "The CSV contains a quoted field that was not closed correctly.",
      },
    };
  }

  row.push(field);

  if (!isBlankCsvRow(row)) {
    rows.push(row);
  }

  return {
    rows,
  };
}

function isBlankCsvRow(row: string[]): boolean {
  return row.every((value) => value.trim().length === 0);
}

export type RosterImportOptions = {
  flexibleHeaders?: boolean;
  currentStudentsOnly?: boolean;
};

const HEADER_ALIASES: Record<string, string> = {
  matric_no: "matric_number",
  matric_num: "matric_number",
  matriculation_number: "matric_number",
  registration_number: "matric_number",
  reg_number: "matric_number",
  student_number: "matric_number",
  student_id: "matric_number",
  id_number: "matric_number",
  student_name: "full_name",
  name: "full_name",
  fullname: "full_name",
  full_names: "full_name",
  first_name: "first_name",
  firstname: "first_name",
  given_name: "first_name",
  middle_name: "middle_name",
  middlename: "middle_name",
  other_names: "middle_name",
  surname: "last_name",
  last_name: "last_name",
  lastname: "last_name",
  family_name: "last_name",
  status: "student_status",
  enrollment_status: "student_status",
  enrolment_status: "student_status",
  current_status: "student_status",
  active_status: "student_status",
  student_email: "institutional_email",
  school_email: "institutional_email",
  university_email: "institutional_email",
  institutional_email_address: "institutional_email",
  names: "full_name",
  student_full_name: "full_name",
  name_of_student: "full_name",
  full_name_of_student: "full_name",
  students_name: "full_name",
  full_name_s: "full_name",
  other_name: "middle_name",
  given_names: "first_name",
  sur_name: "last_name",
  registration_no: "matric_number",
  reg_no: "matric_number",
  student_no: "matric_number",
};

// Only map known labels. Never infer identity fields from sample cell values.
export const flexibleLabels = new Map<string, string>();
export const headerKey = (label: string) =>
  normalizeRosterHeader(label).replace(/[\s_./()#:'’‐-―*-]+/gu, "");
for (const key of ALLOWED_ROSTER_HEADERS)
  flexibleLabels.set(headerKey(key), key);
for (const [key, field] of Object.entries(HEADER_ALIASES))
  flexibleLabels.set(headerKey(key), field);
for (const prefix of [
  "mat",
  "matric",
  "matirc",
  "matriculation",
  "matriculaton",
]) {
  for (const suffix of ["no", "num", "number", "id"]) {
    flexibleLabels.set(prefix + suffix, "matric_number");
  }
}
for (const label of ["matric", "matirc", "matriculation"])
  flexibleLabels.set(label, "matric_number");

// Excel and Sheets exports sometimes use a semicolon or tab separator.
export function rosterDelimiter(text: string) {
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && [",", ";", "\t"].includes(ch)) return ch;
  }
  return ",";
}

export function parseUniversityRosterCsv(
  csvText: string,
  options: RosterImportOptions = {},
): UniversityRosterParseResult {
  const emptyResult: UniversityRosterParseResult = {
    valid: false,

    headers: [],

    totalDataRows: 0,

    acceptedRecordCount: 0,

    rejectedRowCount: 0,

    activeRecordCount: 0,

    inactiveRecordCount: 0,

    records: [],

    rejectedRows: [],

    fileErrors: [],
  };

  if (typeof csvText !== "string" || !csvText.trim()) {
    return {
      ...emptyResult,

      fileErrors: [
        {
          code: "EMPTY_FILE",

          message: "The roster CSV is empty.",
        },
      ],
    };
  }

  const parsed = parseCsv(
    csvText,
    options.flexibleHeaders ? rosterDelimiter(csvText) : ",",
  );

  if (parsed.error) {
    return {
      ...emptyResult,

      fileErrors: [parsed.error],
    };
  }

  if (parsed.rows.length === 0) {
    return {
      ...emptyResult,

      fileErrors: [
        {
          code: "EMPTY_FILE",

          message: "The roster CSV does not contain any rows.",
        },
      ],
    };
  }

  const rawHeaders = parsed.rows[0];

  if (rawHeaders.length === 0) {
    return {
      ...emptyResult,

      fileErrors: [
        {
          code: "HEADER_REQUIRED",

          message: "The roster CSV must contain a header row.",
        },
      ],
    };
  }

  const columns = rawHeaders
    .map((label, index) => ({
      field: options.flexibleHeaders
        ? flexibleLabels.get(headerKey(label)) || ""
        : normalizeRosterHeader(label),
      index,
    }))
    .filter((column) => !options.flexibleHeaders || column.field);
  const headers = columns.map((column) => column.field);

  const fileErrors: UniversityRosterFileError[] = [];

  const seenHeaders = new Set<string>();

  for (const header of headers) {
    if (!header) {
      fileErrors.push({
        code: "UNSUPPORTED_HEADER",

        message: "The roster contains an empty column header.",
      });

      continue;
    }

    if (seenHeaders.has(header)) {
      fileErrors.push({
        code: "DUPLICATE_HEADER",

        message: `The roster contains the duplicate column "${header}".`,
      });

      continue;
    }

    seenHeaders.add(header);

    if (!options.flexibleHeaders && !ALLOWED_ROSTER_HEADERS.has(header)) {
      fileErrors.push({
        code: "UNSUPPORTED_HEADER",

        message: `The column "${header}" is not part of the CampusMart roster format. Remove unrelated student data before importing the roster.`,
      });
    }
  }

  const requiredHeaders = options.flexibleHeaders
    ? ["matric_number"]
    : [...REQUIRED_ROSTER_HEADERS];
  if (options.flexibleHeaders) {
    if (
      !seenHeaders.has("full_name") &&
      !(seenHeaders.has("first_name") && seenHeaders.has("last_name"))
    ) {
      fileErrors.push({
        code: "MISSING_REQUIRED_HEADER",
        message: "Use a full_name column or first_name plus last_name.",
      });
    }
  }
  for (const requiredHeader of requiredHeaders) {
    if (!seenHeaders.has(requiredHeader)) {
      fileErrors.push({
        code: "MISSING_REQUIRED_HEADER",

        message: `The required column "${requiredHeader}" is missing from the roster.`,
      });
    }
  }

  if (fileErrors.length > 0) {
    return {
      ...emptyResult,

      headers,

      fileErrors,
    };
  }

  const dataRows = parsed.rows.slice(1);

  if (dataRows.length > MAX_ROSTER_DATA_ROWS) {
    return {
      ...emptyResult,

      headers,

      totalDataRows: dataRows.length,

      fileErrors: [
        {
          code: "TOO_MANY_ROWS",

          message: `This roster contains ${dataRows.length} data rows. CampusMart currently accepts a maximum of ${MAX_ROSTER_DATA_ROWS} rows in one import.`,
        },
      ],
    };
  }

  const headerIndex = new Map<string, number>();

  for (const { field, index } of columns) headerIndex.set(field, index);

  const matricIndex = headerIndex.get("matric_number")!;

  const fullNameIndex = headerIndex.get("full_name");
  const firstNameIndex = headerIndex.get("first_name");
  const middleNameIndex = headerIndex.get("middle_name");
  const lastNameIndex = headerIndex.get("last_name");

  const statusIndex = headerIndex.get("student_status");

  const emailIndex = headerIndex.get("institutional_email");

  const records: UniversityRosterPreparedRecord[] = [];

  const rejectedRows: UniversityRosterRejectedRow[] = [];

  const seenMatricNumbers = new Map<string, number>();

  for (let index = 0; index < dataRows.length; index += 1) {
    const row = dataRows[index];

    const sourceRowNumber = index + 2;

    // Ignore omitted trailing extras, never shift data to fill missing cells.
    if (options.flexibleHeaders) {
      while (row.length > rawHeaders.length && !row[row.length - 1].trim())
        row.pop();
    }
    const shortExtras =
      options.flexibleHeaders &&
      row.length < rawHeaders.length &&
      columns.every((column) => column.index < row.length);
    if (row.length !== rawHeaders.length && !shortExtras) {
      rejectedRows.push({
        sourceRowNumber,

        code: "COLUMN_COUNT_MISMATCH",

        message: `Row ${sourceRowNumber} contains ${row.length} columns but the header contains ${rawHeaders.length}.`,
      });

      continue;
    }

    const rawMatricNumber = (row[matricIndex] || "").trim();

    const normalizedMatricNumber = normalizeMatricNumber(rawMatricNumber);

    if (!normalizedMatricNumber) {
      rejectedRows.push({
        sourceRowNumber,

        code: "MATRIC_NUMBER_REQUIRED",

        message: `Row ${sourceRowNumber} does not contain a matric number.`,

        matricNumber: rawMatricNumber || null,
      });

      continue;
    }

    const previousRow = seenMatricNumbers.get(normalizedMatricNumber);

    if (previousRow !== undefined) {
      rejectedRows.push({
        sourceRowNumber,

        code: "DUPLICATE_MATRIC_NUMBER",

        message: `Row ${sourceRowNumber} contains the same normalized matric number as row ${previousRow}.`,

        matricNumber: rawMatricNumber,
      });

      continue;
    }

    const rawName =
      fullNameIndex !== undefined
        ? row[fullNameIndex]
        : [firstNameIndex, middleNameIndex, lastNameIndex]
            .filter((index): index is number => index !== undefined)
            .map((index) => row[index] || "")
            .filter(Boolean)
            .join(" ");
    const fullName = (rawName || "")
      .normalize("NFKC")
      .trim()
      .replace(/\s+/g, " ");

    if (!fullName) {
      rejectedRows.push({
        sourceRowNumber,

        code: "FULL_NAME_REQUIRED",

        message: `Row ${sourceRowNumber} does not contain a student name.`,

        matricNumber: rawMatricNumber,
      });

      continue;
    }

    const normalizedFullName = normalizeStudentFullName(fullName);

    const nameTokens = getNormalizedStudentNameTokens(fullName);

    if (!normalizedFullName || nameTokens.length < 2) {
      rejectedRows.push({
        sourceRowNumber,

        code: "INVALID_NAME",

        message: `Row ${sourceRowNumber} must contain at least two usable student name tokens.`,

        matricNumber: rawMatricNumber,
      });

      continue;
    }

    const unverified =
      options.flexibleHeaders &&
      statusIndex === undefined &&
      !options.currentStudentsOnly;
    const studentStatus = unverified
      ? "unverified"
      : (
          (statusIndex !== undefined ? row[statusIndex] : null) ||
          (statusIndex === undefined && options.currentStudentsOnly
            ? "active"
            : "")
        )
          .normalize("NFKC")
          .trim();

    if (!studentStatus) {
      rejectedRows.push({
        sourceRowNumber,

        code: "STUDENT_STATUS_REQUIRED",

        message: `Row ${sourceRowNumber} does not contain a student status.`,

        matricNumber: rawMatricNumber,
      });

      continue;
    }

    const interpretedStatus = unverified
      ? { valid: true, isActiveStudent: false }
      : interpretRosterStudentStatus(studentStatus);

    if (!interpretedStatus.valid) {
      rejectedRows.push({
        sourceRowNumber,

        code: "UNSUPPORTED_STUDENT_STATUS",

        message: `Row ${sourceRowNumber} uses the unsupported student status "${studentStatus}". CampusMart will not guess whether that status means active or inactive.`,

        matricNumber: rawMatricNumber,
      });

      continue;
    }

    let institutionalEmail: string | null = null;

    if (emailIndex !== undefined) {
      const rawEmail = (row[emailIndex] || "").trim();

      if (rawEmail) {
        if (!isValidInstitutionalEmail(rawEmail)) {
          rejectedRows.push({
            sourceRowNumber,

            code: "INVALID_INSTITUTIONAL_EMAIL",

            message: `Row ${sourceRowNumber} contains an invalid institutional email address.`,

            matricNumber: rawMatricNumber,
          });

          continue;
        }

        institutionalEmail = normalizeInstitutionalEmail(rawEmail);
      }
    }

    seenMatricNumbers.set(normalizedMatricNumber, sourceRowNumber);

    records.push({
      sourceRowNumber,

      matricNumber: rawMatricNumber,

      normalizedMatricNumber,

      fullName,

      normalizedFullName,

      studentStatus,

      isActiveStudent: interpretedStatus.isActiveStudent,

      institutionalEmail,
    });
  }

  const activeRecordCount = records.filter(
    (record) => record.isActiveStudent,
  ).length;

  const inactiveRecordCount = records.length - activeRecordCount;

  return {
    valid: rejectedRows.length === 0 && records.length > 0,

    headers,

    totalDataRows: dataRows.length,

    acceptedRecordCount: records.length,

    rejectedRowCount: rejectedRows.length,

    activeRecordCount,

    inactiveRecordCount,

    records,

    rejectedRows,

    fileErrors: [],
  };
}
