export type VideoSource =
  | { kind: "iframe"; provider: string; embedUrl: string; thumbnail: string | null }
  | { kind: "file"; provider: "Video file"; src: string; thumbnail: null };

const ID = /^[A-Za-z0-9_-]{6,64}$/;

/** Turns a supported https video link into a safe embed address. Anything else returns null and is never embedded. */
export function parseVideoUrl(raw: string): VideoSource | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\.|^m\./, "");
  const parts = u.pathname.split("/").filter(Boolean);
  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "youtu.be") {
    const id = host === "youtu.be" ? parts[0] : u.searchParams.get("v") ?? (["embed", "shorts", "live"].includes(parts[0] ?? "") ? parts[1] : undefined);
    if (!id || !ID.test(id)) return null;
    return { kind: "iframe", provider: "YouTube", embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0`, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = parts.find((p) => /^\d{5,12}$/.test(p));
    if (!id) return null;
    return { kind: "iframe", provider: "Vimeo", embedUrl: `https://player.vimeo.com/video/${id}`, thumbnail: null };
  }
  if (host === "loom.com") {
    const id = ["share", "embed"].includes(parts[0] ?? "") ? parts[1] : undefined;
    if (!id || !ID.test(id)) return null;
    return { kind: "iframe", provider: "Loom", embedUrl: `https://www.loom.com/embed/${id}`, thumbnail: null };
  }
  if (host === "drive.google.com") {
    const i = parts.indexOf("d");
    const id = parts[0] === "file" && i >= 0 ? parts[i + 1] : undefined;
    if (!id || !ID.test(id)) return null;
    return { kind: "iframe", provider: "Google Drive", embedUrl: `https://drive.google.com/file/d/${id}/preview`, thumbnail: null };
  }
  if (/\.(mp4|webm|ogg)$/i.test(u.pathname)) return { kind: "file", provider: "Video file", src: u.toString(), thumbnail: null };
  return null;
}
