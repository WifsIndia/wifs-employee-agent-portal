import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, FileUp, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CUSTOMER_COLUMNS, MAX_IMPORT_ROWS, USER_COLUMNS, errorReportCsv, gridToRows, parseCsv, type ImportKind, type ImportResult, type ImportRow } from "@/lib/import";
import { importCustomers, importUsers } from "@/lib/import.functions";
import { EMPLOYMENT_TYPES } from "@/lib/employment";

const META = {
  users: { title: "Import users", columns: USER_COLUMNS, file: "WIFS_Employee_Import_Template.xlsx" },
  customers: { title: "Import customers", columns: CUSTOMER_COLUMNS, file: "WIFS_Customer_Import_Template.xlsx" },
};

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function buildTemplate(kind: ImportKind) {
  const { default: ExcelJS } = await import("exceljs");
  const { columns, file } = META[kind];
  const lists: Record<string, string[]> = { roles: ["Admin", "HR", "Manager", "ADO", "Agent", "Employee"], employment: EMPLOYMENT_TYPES.map(([, l]) => l) };
  if (kind === "users") {
    const [d, c, l] = await Promise.all([
      supabase.from("departments").select("name").order("name"),
      supabase.from("companies").select("name").eq("active", true).order("name"),
      supabase.from("office_locations").select("name").eq("active", true).order("name"),
    ]);
    lists["departments"] = (d.data ?? []).map((x) => x.name);
    lists["companies"] = ["All", ...(c.data ?? []).map((x) => x.name)];
    lists["locations"] = (l.data ?? []).map((x) => x.name);
  }
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Import");
  ws.columns = columns.map((c) => ({ header: c.required ? `${c.header} *` : c.header, key: c.key, width: Math.max(16, c.header.length + 6) }));
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F4E79" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.addRow(Object.fromEntries(columns.map((c) => [c.key, c.sample])));
  const listWs = wb.addWorksheet("Lists", { state: "veryHidden" });
  columns.forEach((c, ci) => {
    const values = c.list ? lists[c.list] : undefined;
    if (!values?.length) return;
    values.forEach((v, r) => { listWs.getCell(r + 1, ci + 1).value = v; });
    const col = listWs.getColumn(ci + 1).letter;
    for (let r = 2; r <= MAX_IMPORT_ROWS + 1; r++) {
      ws.getCell(r, ci + 1).dataValidation = { type: "list", allowBlank: true, showErrorMessage: c.list !== "companies" && c.list !== "locations", formulae: [`Lists!$${col}$1:$${col}$${values.length}`] };
    }
  });
  if (kind === "users") for (let r = 2; r <= MAX_IMPORT_ROWS + 1; r++) ws.getCell(r, columns.findIndex((c) => c.key === "joining_date") + 1).numFmt = "@";
  const info = wb.addWorksheet("Instructions");
  info.columns = [{ header: "Column", width: 26 }, { header: "Required", width: 12 }, { header: "How to fill", width: 90 }, { header: "Accepted values", width: 60 }];
  info.getRow(1).font = { bold: true };
  for (const c of columns) info.addRow([c.header, c.required ? "Required" : "Optional", c.help, c.list ? (lists[c.list] ?? []).join(", ") : ""]);
  info.addRow([]);
  info.addRow(["Notes", "", `Fill the Import sheet from row 2 (replace the sample row). Columns marked * are required. Dates: YYYY-MM-DD (e.g. 2026-01-15) or DD/MM/YYYY. Up to ${MAX_IMPORT_ROWS} rows per file. Duplicates are rejected and existing records are never overwritten.`]);
  if (kind === "users") info.addRow(["Passwords", "", "Passwords are not imported. Each account gets a random secret password; a Super Admin sets the real one from Edit user → sign-in details. Super Admin role cannot be imported."]);
  info.getColumn(3).alignment = { wrapText: true, vertical: "top" };
  const buf = await wb.xlsx.writeBuffer();
  save(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), file);
}

function cellText(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[] };
    if (o.richText) return o.richText.map((x) => x.text).join("");
    if (o.text !== undefined) return cellText(o.text);
    if (o.result !== undefined) return cellText(o.result);
  }
  return String(v);
}

async function readFile(file: File): Promise<string[][]> {
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text());
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.getWorksheet("Import") ?? wb.worksheets[0];
  if (!ws) return [];
  const grid: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = [];
    for (let c = 1; c <= ws.columnCount; c++) cells.push(cellText(row.getCell(c).value).trim());
    grid.push(cells);
  });
  return grid;
}

const STATUS: Record<string, { label: string; cls: string }> = {
  valid: { label: "Valid", cls: "bg-success/15 text-success" },
  imported: { label: "Imported", cls: "bg-success/15 text-success" },
  duplicate: { label: "Duplicate", cls: "bg-warning/20 text-warning-foreground" },
  invalid: { label: "Invalid", cls: "bg-destructive/15 text-destructive" },
  failed: { label: "Failed", cls: "bg-destructive/15 text-destructive" },
};

export function BulkImport({ kind, onDone }: { kind: ImportKind; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [done, setDone] = useState(false);
  const run = useServerFn(kind === "users" ? importUsers : importCustomers);
  const { title, columns } = META[kind];
  const preview = columns.slice(0, kind === "users" ? 5 : 5);
  const reset = () => { setRows([]); setResult(null); setDone(false); setFileName(""); };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    reset();
    try {
      const { rows: parsed, missing } = gridToRows(await readFile(file), columns);
      if (missing.length) { toast.error(`Missing required columns: ${missing.join(", ")}. Use the template.`); return; }
      if (!parsed.length) { toast.error("The file has no records."); return; }
      if (parsed.length > MAX_IMPORT_ROWS) { toast.error(`At most ${MAX_IMPORT_ROWS} rows per file; split the file.`); return; }
      setFileName(file.name); setRows(parsed);
      setResult(await run({ data: { rows: parsed, commit: false } }));
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not read the file."); }
  };

  const confirm = async () => {
    try {
      const r = await run({ data: { rows, commit: true } });
      setResult(r); setDone(true); onDone?.();
      toast.success(`${r.imported} ${kind === "users" ? "users" : "customers"} imported`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Import failed."); }
  };

  const count = (s: string[]) => result?.rows.filter((r) => s.includes(r.status)).length ?? 0;
  const valid = count(["valid"]);
  const hasProblems = result ? result.rows.some((r) => r.status !== "valid" && r.status !== "imported") : false;

  return (
    <>
      <Button variant="outline" onClick={() => { reset(); setOpen(true); }}><Upload />Import</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>1. Download the template · 2. Fill in records · 3. Upload Excel or CSV · 4. Review the preview · 5. Confirm</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => buildTemplate(kind).catch(() => { toast.error("Could not create the template."); })}><Download />Download template</Button>
            <Button asChild variant="outline"><label className="cursor-pointer"><FileUp />{fileName ? "Upload another file" : "Upload file"}<input type="file" accept=".xlsx,.csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; return onFile(f); }} /></label></Button>
            {fileName && <span className="self-center text-sm text-muted-foreground">{fileName}</span>}
          </div>
          {result && (
            <div className="min-w-0 space-y-3">
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <Stat label="Total rows" value={result.rows.length} />
                <Stat label={done ? "Imported" : "Valid"} value={done ? result.imported : valid} />
                <Stat label="Duplicates" value={count(["duplicate"])} />
                <Stat label={done ? "Invalid / failed" : "Invalid"} value={count(["invalid", "failed"])} />
              </div>
              <div className="max-h-[45vh] overflow-auto rounded-md border">
                <Table>
                  <TableHeader><TableRow><TableHead>Row</TableHead><TableHead>Status</TableHead>{preview.map((c) => <TableHead key={c.key}>{c.header}</TableHead>)}<TableHead>Problems</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {result.rows.map((r) => (
                      <TableRow key={r.row} className={r.status === "valid" || r.status === "imported" ? "" : "bg-destructive/5"}>
                        <TableCell>{r.row + 2}</TableCell>
                        <TableCell><Badge variant="outline" className={STATUS[r.status]?.cls}>{STATUS[r.status]?.label}</Badge></TableCell>
                        {preview.map((c) => <TableCell key={c.key} className="max-w-48 truncate">{rows[r.row]?.[c.key]}</TableCell>)}
                        <TableCell className="min-w-56 text-sm text-destructive">{r.errors.join("; ")}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex flex-wrap gap-2">
                {hasProblems && <Button variant="outline" onClick={() => save(new Blob(["\uFEFF" + errorReportCsv(columns, rows, result.rows)], { type: "text/csv" }), `WIFS_${kind}_import_errors.csv`)}><Download />Download error report</Button>}
                {!done && <Button disabled={!valid} onClick={confirm}>Import {valid} valid {valid === 1 ? "row" : "rows"}{hasProblems ? " and skip the rest" : ""}</Button>}
                {done && <Button onClick={() => setOpen(false)}>Close</Button>}
              </div>
              {!done && hasProblems && <p className="text-sm text-muted-foreground">Rows with problems are not imported. Fix them in your file and upload again, or import only the valid rows now.</p>}
              {done && kind === "users" && result.imported > 0 && <p className="text-sm text-muted-foreground">New accounts have a random password. A Super Admin can set each password from Edit user.</p>}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return <div className="rounded-md border p-2"><p className="text-xs text-muted-foreground">{label}</p><p className="text-lg font-semibold">{value}</p></div>;
}
