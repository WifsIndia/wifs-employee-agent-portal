/** Bulk import column definitions shared by templates, file parsing and server validation. */
export type ImportColumn = { key: string; header: string; required?: boolean; help: string; sample: string; list?: string };
export type ImportKind = "users" | "customers";

export const USER_COLUMNS: ImportColumn[] = [
  { key: "employee_code", header: "Employee Code", help: "Unique code, e.g. WIFS001. Must not already exist.", sample: "WIFS101" },
  { key: "full_name", header: "Full Name", required: true, help: "Person's full name.", sample: "Priya Sharma" },
  { key: "email", header: "Email", required: true, help: "Sign-in email. Must be unique.", sample: "priya.sharma@example.com" },
  { key: "username", header: "Username", help: "3–30 letters, numbers, dots, dashes or underscores. Left blank: made from the email.", sample: "priya.sharma" },
  { key: "phone", header: "Mobile Number", help: "Digits, may start with +. Must be unique.", sample: "+91 98765 43210" },
  { key: "joining_date", header: "Date of Joining", help: "YYYY-MM-DD or DD/MM/YYYY.", sample: "2026-01-15" },
  { key: "department", header: "Department", help: "Existing department name.", sample: "", list: "departments" },
  { key: "designation", header: "Designation", help: "Job title.", sample: "Relationship Manager" },
  { key: "employment_type", header: "Employment Type", help: "One of the listed employment types. Blank = Full Time.", sample: "Full Time", list: "employment" },
  { key: "managers", header: "Reporting Manager", help: "Email or Employee Code of an existing user. Several: separate with ;  The first is the primary manager.", sample: "" },
  { key: "role", header: "Role", required: true, help: "Admin, HR, Manager, ADO, Agent or Employee. Super Admin cannot be imported.", sample: "Employee", list: "roles" },
  { key: "companies", header: "Company", help: "Existing company names separated by ;  or All for every current company.", sample: "", list: "companies" },
  { key: "locations", header: "Office Location", help: "Existing office names separated by ;  The first is the primary office; all are allowed check-in places.", sample: "", list: "locations" },
  { key: "salary", header: "Salary", help: "Monthly basic salary (number). Only Super Admin can import salary.", sample: "" },
];

export const CUSTOMER_COLUMNS: ImportColumn[] = [
  { key: "full_name", header: "Customer Name", required: true, help: "Customer's full name. Customer ID is generated automatically.", sample: "Rahul Verma" },
  { key: "primary_mobile", header: "Mobile Number", required: true, help: "6–20 digits. Must not match an existing customer's mobile.", sample: "+91 91234 56789" },
  { key: "alternate_mobile", header: "Alternate Mobile Number", help: "Optional second number.", sample: "" },
  { key: "email", header: "Email", help: "Optional. Must not match an existing customer's email.", sample: "rahul.verma@example.com" },
  { key: "city", header: "City", help: "Optional.", sample: "Pune" },
];

export const MAX_IMPORT_ROWS = 500;
export type ImportRow = Record<string, string>;
export type RowResult = { row: number; status: "valid" | "duplicate" | "invalid" | "imported" | "failed"; errors: string[]; label: string };
export type ImportResult = { rows: RowResult[]; imported: number };

/** Accepts YYYY-MM-DD or DD/MM/YYYY (also DD-MM-YYYY); returns YYYY-MM-DD or null. */
export function parseDate(v: string): string | null {
  const s = v.trim();
  let y: string, m: string, d: string;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (iso) [, y, m, d] = iso as unknown as [string, string, string, string];
  else if (dmy) [, d, m, y] = dmy as unknown as [string, string, string, string];
  else return null;
  const out = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const t = new Date(`${out}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === out ? out : null;
}

/** Minimal RFC 4180 CSV parser. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let q = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && src[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Maps a grid (first row = headers) to keyed rows, dropping blank rows. */
export function gridToRows(grid: string[][], columns: ImportColumn[]): { rows: ImportRow[]; missing: string[] } {
  const clean = (h: string) => h.replace(/\*/g, "").replace(/\(.*?\)/g, "").trim().toLowerCase();
  const headers = (grid[0] ?? []).map(clean);
  const idx = columns.map((c) => headers.indexOf(c.header.toLowerCase()));
  const missing = columns.filter((c, i) => c.required && idx[i] === -1).map((c) => c.header);
  const rows = grid.slice(1).map((r) => Object.fromEntries(columns.map((c, i) => [c.key, idx[i] === -1 ? "" : String(r[idx[i]!] ?? "").trim()])))
    .filter((r) => Object.values(r).some((v) => v));
  return { rows, missing };
}

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export function errorReportCsv(columns: ImportColumn[], rows: ImportRow[], results: RowResult[]) {
  const bad = results.filter((r) => r.status !== "valid" && r.status !== "imported");
  const lines = [["Row", "Status", "Reasons", ...columns.map((c) => c.header)].map(csvCell).join(",")];
  for (const r of bad) lines.push([String(r.row + 2), r.status, r.errors.join("; "), ...columns.map((c) => rows[r.row]?.[c.key] ?? "")].map(csvCell).join(","));
  return lines.join("\r\n");
}
