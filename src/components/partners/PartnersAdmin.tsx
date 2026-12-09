import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, NativeSelect } from "@/components/settings/shared";
import { MultiSearchSelect } from "@/components/ui/search-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PARTNER_TYPES, label, type Catalog } from "@/lib/business";

const KEY = ["partner-catalog"];
function useCatalog() {
  return useQuery({ queryKey: KEY, queryFn: async (): Promise<Catalog> => {
    const [categories, companies, offers, products] = await Promise.all([
      supabase.from("product_categories").select("id, code, name, active, sort_order").order("sort_order").order("name"),
      supabase.from("companies").select("id, name, active, partner_type").eq("kind", "partner").order("name"),
      supabase.from("partner_company_categories").select("company_id, category_id"),
      supabase.from("products").select("id, name, active, category_id, company_id").order("name"),
    ]);
    for (const r of [categories, companies, offers, products]) if (r.error) throw r.error;
    return { categories: categories.data ?? [], companies: companies.data ?? [], offers: offers.data ?? [], products: products.data ?? [] };
  } });
}
const fail = (e: { message?: string; code?: string } | null) => {
  if (!e) return false;
  toast.error(e.code === "23505" ? "That name or code already exists." : "Could not save. Check the details and try again.");
  return true;
};

export function PartnersAdmin() {
  const { data } = useCatalog();
  const qc = useQueryClient();
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: KEY }), qc.invalidateQueries({ queryKey: ["partner-companies"] }), qc.invalidateQueries({ queryKey: ["business-activity"] })]);
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return <div className="space-y-8"><Companies data={data} refresh={refresh} /><Categories data={data} refresh={refresh} /><Products data={data} refresh={refresh} /></div>;
}

type P = { data: Catalog; refresh: () => Promise<unknown> };

function Companies({ data, refresh }: P) {
  const blank = { id: "", name: "", partner_type: "INSURER", categories: [] as string[] };
  const [f, setF] = useState(blank);
  const save = async () => {
    const row = { name: f.name.trim(), partner_type: f.partner_type, kind: "partner" };
    const r = f.id ? await supabase.from("companies").update(row).eq("id", f.id).select("id").single() : await supabase.from("companies").insert(row).select("id").single();
    if (fail(r.error) || !r.data) return;
    const id = r.data.id;
    const old = data.offers.filter((o) => o.company_id === id).map((o) => o.category_id);
    const add = f.categories.filter((c) => !old.includes(c)); const remove = old.filter((c) => !f.categories.includes(c));
    if (add.length && fail((await supabase.from("partner_company_categories").insert(add.map((category_id) => ({ company_id: id, category_id })))).error)) return;
    if (remove.length && fail((await supabase.from("partner_company_categories").delete().eq("company_id", id).in("category_id", remove)).error)) return;
    toast.success("Partner company saved"); setF(blank); await refresh();
  };
  const toggle = async (id: string, active: boolean) => { if (!fail((await supabase.from("companies").update({ active }).eq("id", id)).error)) await refresh(); };
  return <section className="space-y-3">
    <h2 className="text-lg font-semibold">Partner companies</h2>
    <Table><TableHeader><TableRow><TableHead>Company</TableHead><TableHead>Type</TableHead><TableHead>Categories</TableHead><TableHead>Active</TableHead><TableHead /></TableRow></TableHeader>
      <TableBody>{data.companies.map((c) => <TableRow key={c.id}>
        <TableCell className="font-medium">{c.name}</TableCell><TableCell>{c.partner_type ? label(c.partner_type) : "—"}</TableCell>
        <TableCell>{data.offers.filter((o) => o.company_id === c.id).map((o) => data.categories.find((x) => x.id === o.category_id)?.name).filter(Boolean).join(", ") || "—"}</TableCell>
        <TableCell><Switch aria-label={`${c.name} active`} checked={c.active} onCheckedChange={(v) => toggle(c.id, v)} /></TableCell>
        <TableCell><Button size="sm" variant="outline" onClick={() => setF({ id: c.id, name: c.name, partner_type: c.partner_type ?? "INSURER", categories: data.offers.filter((o) => o.company_id === c.id).map((o) => o.category_id) })}>Edit</Button></TableCell>
      </TableRow>)}</TableBody></Table>
    <div className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-3">
      <p className="text-sm font-medium sm:col-span-3">{f.id ? "Edit partner company" : "Add partner company"}</p>
      <Field label="Name"><Input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Type"><NativeSelect value={f.partner_type} onChange={(e) => setF({ ...f, partner_type: e.target.value })}>{PARTNER_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</NativeSelect></Field>
      <Field label="Categories offered"><MultiSearchSelect aria-label="Categories offered" value={f.categories} onChange={(v) => setF({ ...f, categories: v })} placeholder="Choose categories…" options={data.categories.map((c) => ({ value: c.id, label: c.name }))} /></Field>
      <div className="flex gap-2 sm:col-span-3"><Button size="sm" disabled={!f.name.trim()} onClick={save}>{f.id ? "Save company" : "Add company"}</Button>{f.id && <Button size="sm" variant="outline" onClick={() => setF(blank)}>Cancel</Button>}</div>
    </div>
  </section>;
}

function Categories({ data, refresh }: P) {
  const blank = { id: "", name: "", code: "" };
  const [f, setF] = useState(blank);
  const save = async () => {
    const code = (f.code || f.name).trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
    const row = { name: f.name.trim(), ...(f.id ? {} : { code, sort_order: data.categories.length + 1 }) };
    const r = f.id ? await supabase.from("product_categories").update(row).eq("id", f.id) : await supabase.from("product_categories").insert({ ...row, code });
    if (fail(r.error)) return; toast.success("Category saved"); setF(blank); await refresh();
  };
  const toggle = async (id: string, active: boolean) => { if (!fail((await supabase.from("product_categories").update({ active }).eq("id", id)).error)) await refresh(); };
  return <section className="space-y-3">
    <h2 className="text-lg font-semibold">Categories</h2>
    <Table><TableHeader><TableRow><TableHead>Category</TableHead><TableHead>Active</TableHead><TableHead /></TableRow></TableHeader>
      <TableBody>{data.categories.map((c) => <TableRow key={c.id}><TableCell className="font-medium">{c.name}</TableCell>
        <TableCell><Switch aria-label={`${c.name} active`} checked={c.active} onCheckedChange={(v) => toggle(c.id, v)} /></TableCell>
        <TableCell><Button size="sm" variant="outline" onClick={() => setF({ id: c.id, name: c.name, code: c.code })}>Rename</Button></TableCell></TableRow>)}</TableBody></Table>
    <div className="flex flex-wrap items-end gap-2"><Field label={f.id ? "Rename category" : "New category"}><Input value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Button size="sm" disabled={!f.name.trim()} onClick={save}>{f.id ? "Save" : "Add category"}</Button>{f.id && <Button size="sm" variant="outline" onClick={() => setF(blank)}>Cancel</Button>}</div>
  </section>;
}

function Products({ data, refresh }: P) {
  const blank = { id: "", name: "", company_id: "", category_id: "" };
  const [f, setF] = useState(blank);
  const save = async () => {
    const row = { name: f.name.trim(), company_id: f.company_id, category_id: f.category_id };
    const r = f.id ? await supabase.from("products").update(row).eq("id", f.id) : await supabase.from("products").insert(row);
    if (fail(r.error)) return; toast.success("Product saved"); setF(blank); await refresh();
  };
  const toggle = async (id: string, active: boolean) => { if (!fail((await supabase.from("products").update({ active }).eq("id", id)).error)) await refresh(); };
  const offered = data.offers.filter((o) => o.company_id === f.company_id).map((o) => o.category_id);
  return <section className="space-y-3">
    <h2 className="text-lg font-semibold">Products</h2>
    {data.products.length ? <Table><TableHeader><TableRow><TableHead>Product</TableHead><TableHead>Company</TableHead><TableHead>Category</TableHead><TableHead>Active</TableHead><TableHead /></TableRow></TableHeader>
      <TableBody>{data.products.map((p) => <TableRow key={p.id}><TableCell className="font-medium">{p.name}</TableCell>
        <TableCell>{data.companies.find((c) => c.id === p.company_id)?.name}</TableCell><TableCell>{data.categories.find((c) => c.id === p.category_id)?.name}</TableCell>
        <TableCell><Switch aria-label={`${p.name} active`} checked={p.active} onCheckedChange={(v) => toggle(p.id, v)} /></TableCell>
        <TableCell><Button size="sm" variant="outline" onClick={() => setF({ id: p.id, name: p.name, company_id: p.company_id, category_id: p.category_id })}>Edit</Button></TableCell></TableRow>)}</TableBody></Table>
      : <p className="text-sm text-muted-foreground">No products yet. Add the first one below.</p>}
    <div className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-3">
      <p className="text-sm font-medium sm:col-span-3">{f.id ? "Edit product" : "Add product"}</p>
      <Field label="Partner company"><NativeSelect value={f.company_id} onChange={(e) => setF({ ...f, company_id: e.target.value, category_id: "" })}><option value="">Choose…</option>{data.companies.filter((c) => c.active || c.id === f.company_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
      <Field label="Category"><NativeSelect value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}><option value="">Choose…</option>{data.categories.filter((c) => offered.includes(c.id) || c.id === f.category_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect></Field>
      <Field label="Product name"><Input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="flex gap-2 sm:col-span-3"><Button size="sm" disabled={!f.name.trim() || !f.company_id || !f.category_id} onClick={save}>{f.id ? "Save product" : "Add product"}</Button>{f.id && <Button size="sm" variant="outline" onClick={() => setF(blank)}>Cancel</Button>}</div>
      {f.company_id && !offered.length && <p className="text-xs text-muted-foreground sm:col-span-3">This company has no categories yet. Edit the company above to add them.</p>}
    </div>
  </section>;
}
