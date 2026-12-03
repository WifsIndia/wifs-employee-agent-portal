import { RequireModule } from "@/components/AppShell";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth";
import { pageHead } from "@/lib/meta";
import { formatDate } from "@/lib/format";
import { Empty, Loading, PageHeader } from "@/components/AppShell";
import { AudienceFields, audienceError, audienceSummary, useCompanyNames, type Audience } from "@/components/AudienceFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/announcements")({
  head: () => pageHead("Announcements", "Company announcements for WiFS employees."),
  component: () => <RequireModule module="announcements"><Page /></RequireModule>,
});

type Ann = Database["public"]["Tables"]["announcements"]["Row"];
const audienceOf = (a: Partial<Ann>): Audience => ({ all_roles: a.all_roles ?? true, roles: a.target_roles ?? [], all_companies: a.all_companies ?? true, company_ids: a.company_ids ?? [] });

function Page() {
  const { hasRole } = useAuth();
  const canPost = hasRole("admin", "hr");
  const qc = useQueryClient();
  const companies = useCompanyNames();
  const [edit, setEdit] = useState<Partial<Ann> | null>(null);
  const q = useQuery({
    queryKey: ["announcements"],
    queryFn: async () =>
      (await supabase.from("announcements").select("*").order("published_at", { ascending: false }).limit(100)).data ?? [],
  });

  const toggle = async (id: string, active: boolean) => {
    const { error } = await supabase.from("announcements").update({ active }).eq("id", id);
    if (error) toast.error("Could not update announcement.");
    qc.invalidateQueries({ queryKey: ["announcements"] });
  };

  const items = (q.data ?? []).filter((a) => canPost || a.active);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Announcements" description="Latest news from WiFS INDIA."
        action={canPost && <Button onClick={() => setEdit({ all_roles: true, all_companies: true, target_roles: [], company_ids: [] })}><Plus className="size-4" /> New announcement</Button>} />
      {q.isLoading ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty>No announcements yet.</Empty>
      ) : (
        items.map((a) => (
          <div key={a.id} className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-lg font-semibold">{a.title}</h3>
                <p className="text-xs text-muted-foreground">{formatDate(a.published_at)}{!a.active && " · hidden"}</p>
                {canPost && <p className="mt-1 text-xs text-muted-foreground">Visible to: {audienceSummary(audienceOf(a), companies.data)}</p>}
              </div>
              {canPost && (
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" variant="ghost" aria-label="Edit announcement" onClick={() => setEdit(a)}><Pencil className="size-4" /></Button>
                  <Button size="sm" variant="outline" onClick={() => toggle(a.id, !a.active)}>{a.active ? "Hide" : "Show"}</Button>
                </div>
              )}
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm">{a.message}</p>
          </div>
        ))
      )}
      {edit && <AnnDialog init={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); qc.invalidateQueries({ queryKey: ["announcements"] }); }} />}
    </div>
  );
}

function AnnDialog({ init, onClose, onSaved }: { init: Partial<Ann>; onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth();
  const [title, setTitle] = useState(init.title ?? "");
  const [message, setMessage] = useState(init.message ?? "");
  const [aud, setAud] = useState<Audience>(audienceOf(init));
  const save = async () => {
    if (!title.trim() || !message.trim()) return toast.error("Title and message are required.");
    const bad = audienceError(aud);
    if (bad) return toast.error(bad);
    const row = {
      title: title.trim(), message: message.trim(),
      all_roles: aud.all_roles, target_roles: aud.all_roles ? [] : aud.roles,
      all_companies: aud.all_companies, company_ids: aud.all_companies ? [] : aud.company_ids,
    };
    const { error } = init.id
      ? await supabase.from("announcements").update(row).eq("id", init.id)
      : await supabase.from("announcements").insert({ ...row, created_by: user!.id });
    if (error) return toast.error("Could not save announcement.");
    toast.success(init.id ? "Announcement updated" : "Announcement published");
    onSaved();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader><DialogTitle>{init.id ? "Edit announcement" : "New announcement"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label>Title</Label><Input value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="space-y-1"><Label>Message</Label><Textarea value={message} maxLength={2000} rows={4} onChange={(e) => setMessage(e.target.value)} /></div>
          <AudienceFields value={aud} onChange={setAud} />
          {!init.id && <p className="text-xs text-muted-foreground">Each matching employee gets one notification.</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>{init.id ? "Save" : "Publish"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
