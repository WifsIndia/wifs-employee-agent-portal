import { RequireModule } from "@/components/AppShell";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { PlayCircle, Pencil, Plus, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { usePermission } from "@/lib/permissions";
import { pageHead } from "@/lib/meta";
import { parseVideoUrl, type VideoSource } from "@/lib/video";
import { Empty, Loading, PageHeader } from "@/components/AppShell";
import { AudienceFields, audienceError, audienceSummary, useCompanyNames, type Audience } from "@/components/AudienceFields";
import { ConfirmDelete, NativeSelect } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/tutorials")({
  head: () => pageHead("Tutorial Videos", "Short videos showing how to use the WIFS employee portal."),
  component: () => <RequireModule module="tutorials"><Page /></RequireModule>,
});

type Video = Database["public"]["Tables"]["tutorial_videos"]["Row"];

function Page() {
  const perm = usePermission("tutorials");
  const qc = useQueryClient();
  const companies = useCompanyNames();
  const [search, setSearch] = useState("");
  const [cat, setCat] = useState("");
  const [watch, setWatch] = useState<Video | null>(null);
  const [edit, setEdit] = useState<Partial<Video> | null>(null);
  const q = useQuery({
    queryKey: ["tutorials"],
    queryFn: async () => {
      const { data, error } = await supabase.from("tutorial_videos").select("*").order("display_order").order("title");
      if (error) throw error;
      return data ?? [];
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["tutorials"] });
  const remove = async (id: string) => {
    const { error } = await supabase.from("tutorial_videos").delete().eq("id", id);
    if (error) { toast.error("You are not allowed to delete this video."); return false; }
    toast.success("Video deleted");
    refresh();
  };
  const all = q.data ?? [];
  const categories = Array.from(new Set(all.map((v) => v.category))).sort();
  const term = search.trim().toLowerCase();
  const rows = all.filter((v) => (!cat || v.category === cat) && (!term || `${v.title} ${v.description ?? ""} ${v.category}`.toLowerCase().includes(term)));
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHeader title="Tutorial Videos" description="Learn how to use the WIFS portal, step by step."
        action={perm.create && <Button onClick={() => setEdit({ category: "General", display_order: 0, active: true, all_roles: true, all_companies: true, target_roles: [], company_ids: [] })}><Plus className="size-4" /> Add video</Button>} />
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search tutorials" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <NativeSelect aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)} className="w-full sm:w-52">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </NativeSelect>
      </div>
      {q.isLoading ? <Loading /> : q.isError ? <Empty>Tutorials could not be loaded.</Empty> : !rows.length ? (
        <div className="rounded-xl border border-border bg-card"><Empty>{all.length ? "No tutorials match your search." : "No tutorial videos are available for you yet."}</Empty></div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((v) => {
            const src = parseVideoUrl(v.video_url);
            return (
              <div key={v.id} className={`flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card ${v.active ? "" : "opacity-60"}`}>
                <button className="group relative aspect-video w-full bg-muted" onClick={() => setWatch(v)} aria-label={`Watch ${v.title}`}>
                  {src?.thumbnail ? <img src={src.thumbnail} alt="" loading="lazy" className="size-full object-cover" /> : null}
                  <span className="absolute inset-0 flex items-center justify-center bg-foreground/10 transition-colors group-hover:bg-foreground/25">
                    <PlayCircle className="size-12 text-primary-foreground drop-shadow" />
                  </span>
                </button>
                <div className="flex flex-1 flex-col p-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-primary">{v.category}{src ? ` · ${src.provider}` : ""}</p>
                  <h3 className="mt-1 break-words font-display font-semibold">{v.title}</h3>
                  {v.description && <p className="mt-1 line-clamp-3 break-words text-sm text-muted-foreground">{v.description}</p>}
                  {(perm.edit || perm.delete) && (
                    <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                      <span className="mr-auto min-w-0 break-words">{v.active ? "Active" : "Inactive"} · #{v.display_order} · {audienceSummary({ all_roles: v.all_roles, roles: v.target_roles, all_companies: v.all_companies, company_ids: v.company_ids }, companies.data)}</span>
                      {perm.edit && <Button size="sm" variant="outline" onClick={() => setEdit(v)}><Pencil className="size-4" /> Edit</Button>}
                      {perm.delete && <ConfirmDelete what={v.title} onConfirm={() => remove(v.id)} />}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {watch && <Player video={watch} onClose={() => setWatch(null)} />}
      {edit && <VideoDialog init={edit} categories={categories} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
    </div>
  );
}

function Embed({ src, title }: { src: VideoSource; title: string }) {
  if (src.kind === "file") return <video src={src.src} controls className="size-full bg-foreground" />;
  return (
    <iframe src={src.embedUrl} title={title} className="size-full" loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
      sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" allow="fullscreen; picture-in-picture; encrypted-media" allowFullScreen />
  );
}

function Player({ video, onClose }: { video: Video; onClose: () => void }) {
  const src = parseVideoUrl(video.video_url);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader><DialogTitle>{video.title}</DialogTitle></DialogHeader>
        <div className="aspect-video w-full overflow-hidden rounded-lg bg-muted">
          {src ? <Embed src={src} title={video.title} /> : <p className="p-6 text-sm text-muted-foreground">This video link can't be played here.</p>}
        </div>
        {video.description && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{video.description}</p>}
      </DialogContent>
    </Dialog>
  );
}

function VideoDialog({ init, categories, onClose, onSaved }: { init: Partial<Video>; categories: string[]; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState(init);
  const [aud, setAud] = useState<Audience>({ all_roles: init.all_roles ?? true, roles: init.target_roles ?? [], all_companies: init.all_companies ?? true, company_ids: init.company_ids ?? [] });
  const preview = v.video_url ? parseVideoUrl(v.video_url) : null;
  const save = async () => {
    const title = (v.title ?? "").trim();
    const url = (v.video_url ?? "").trim();
    const category = (v.category ?? "").trim() || "General";
    if (!title) return toast.error("Video title is required.");
    if (!parseVideoUrl(url)) return toast.error("Use an https link from YouTube, Vimeo, Loom, Google Drive or a direct .mp4/.webm file.");
    const bad = audienceError(aud);
    if (bad) return toast.error(bad);
    const row = {
      title, video_url: url, category, description: v.description?.trim() || null,
      display_order: Number.isFinite(Number(v.display_order)) ? Math.round(Number(v.display_order)) : 0, active: v.active ?? true,
      all_roles: aud.all_roles, target_roles: aud.all_roles ? [] : aud.roles,
      all_companies: aud.all_companies, company_ids: aud.all_companies ? [] : aud.company_ids,
    };
    const { error } = init.id
      ? await supabase.from("tutorial_videos").update(row).eq("id", init.id)
      : await supabase.from("tutorial_videos").insert(row);
    if (error) return toast.error("You are not allowed to save this video, or a detail is invalid.");
    toast.success("Video saved");
    onSaved();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{init.id ? "Edit video" : "Add video"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label>Video title</Label><Input maxLength={150} value={v.title ?? ""} onChange={(e) => setV({ ...v, title: e.target.value })} /></div>
          <div className="space-y-1"><Label>Short description</Label><Textarea maxLength={1000} value={v.description ?? ""} onChange={(e) => setV({ ...v, description: e.target.value })} /></div>
          <div className="space-y-1">
            <Label>Video link</Label>
            <Input type="url" maxLength={500} placeholder="https://www.youtube.com/watch?v=…" value={v.video_url ?? ""} onChange={(e) => setV({ ...v, video_url: e.target.value })} />
            <p className="text-xs text-muted-foreground">{v.video_url ? (preview ? `Recognised: ${preview.provider}` : "Not a supported video link yet.") : "YouTube, Vimeo, Loom, Google Drive or a direct .mp4/.webm file."}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <Label>Category</Label>
              <Input list="tutorial-categories" maxLength={60} value={v.category ?? ""} onChange={(e) => setV({ ...v, category: e.target.value })} />
              <datalist id="tutorial-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <div className="space-y-1"><Label>Display order</Label><Input type="number" value={v.display_order ?? 0} onChange={(e) => setV({ ...v, display_order: Number(e.target.value) })} /></div>
          </div>
          <AudienceFields value={aud} onChange={setAud} />
          <label className="flex items-center gap-2 text-sm"><Switch checked={v.active ?? true} onCheckedChange={(x) => setV({ ...v, active: x })} /> Active (shown to employees)</label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
