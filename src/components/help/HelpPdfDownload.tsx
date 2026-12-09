import { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { RoleGuide, TaskGuide } from "@/help/types";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function HelpPdfDownload({ guide, modules, task }: { guide: RoleGuide; modules: string[]; task?: TaskGuide }) {
  const key = `${guide.role}:${task?.id ?? "all"}:${[...modules].sort().join(",")}`;
  const [result, setResult] = useState<{ key: string; blob?: Blob; failed?: boolean }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    const allowed = new Set(modules);
    void import("@/help/pdf").then(({ buildHelpPdf }) => buildHelpPdf(guide, (m) => allowed.has(m), task)).then((bytes) => {
      if (current) setResult({ key, blob: new Blob([new Uint8Array(bytes)], { type: "application/pdf" }) });
    }).catch(() => { if (current) setResult({ key, failed: true }); });
    return () => { current = false; };
    // The key covers the selected role, task and every allowed module.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, retry]);
  const blob = result?.key === key ? result.blob : undefined;
  const failed = result?.key === key && result.failed;
  const filename = `WiFS-${guide.label.replace(/ /g, "-")}-${task?.id ?? "Help"}.pdf`;
  const deliver = async () => {
    if (!blob) return;
    const file = new File([blob], filename, { type: blob.type });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: filename }); return; }
      catch (e) { if (e instanceof DOMException && e.name === "AbortError") return; }
    }
    try { download(blob, filename); } catch { toast.error("The PDF could not be downloaded. Please try again."); }
  };
  return <div className="mb-5 flex min-w-0 flex-col items-start gap-2">
    {failed ? <Button variant="outline" className="min-h-12 text-base" onClick={() => setRetry((r) => r + 1)}><RefreshCw />Retry PDF</Button>
      : <Button variant="outline" className="min-h-12 max-w-full text-base" disabled={!blob} onClick={deliver}><Download />{blob ? "Download PDF" : "Preparing PDF…"}</Button>}
    {failed && <p className="text-base text-destructive" role="alert">The PDF could not be prepared. Please try again.</p>}
  </div>;
}