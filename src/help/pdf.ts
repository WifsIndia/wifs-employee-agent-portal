import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { RoleGuide, TaskGuide } from "./types";
import { APP_ADDRESS, WORDS } from "./shared";

// Document palette, separate from the application's interactive theme.
const ink = rgb(0.12, 0.17, 0.2);
const accent = rgb(0.04, 0.4, 0.36);
const muted = rgb(0.38, 0.43, 0.46);

/** Export precisely the role and page access shown in Help, never application records. */
export async function buildHelpPdf(guide: RoleGuide, canView: (module: string) => boolean, selectedTask?: TaskGuide): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`WiFS Help - ${guide.label}${selectedTask ? ` - ${selectedTask.title}` : ""}`);
  doc.setAuthor("WiFS INDIA");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const width = 595.28, height = 841.89, margin = 44, lineWidth = width - margin * 2;
  let page = doc.addPage([width, height]);
  let y = height - margin;
  const plain = (s: string) => s.replace(/₹/g, "Rs.").replace(/→/g, " > ").replace(/[—–]/g, " - ").replace(/…/g, "...").replace(/☰/g, "menu").replace(/⋮/g, "browser menu").replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "");
  const nextPage = () => { page = doc.addPage([width, height]); y = height - margin; };
  const ensure = (space: number) => { if (y - space < 55) nextPage(); };
  const text = (value: string, size = 12, strong = false, color = ink) => {
    const font = strong ? bold : regular;
    const lines: string[] = [];
    let line = "";
    for (const word of plain(value).split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= lineWidth) { line = candidate; continue; }
      if (line) lines.push(line);
      line = "";
      for (const c of word) {
        if (font.widthOfTextAtSize(line + c, size) > lineWidth) { lines.push(line); line = ""; }
        line += c;
      }
    }
    if (line) lines.push(line);
    for (const l of lines) { ensure(size * 1.5); page.drawText(l, { x: margin, y, size, font, color }); y -= size * 1.5; }
    y -= 6;
  };
  const heading = (s: string) => { ensure(70); text(s, 16, true, accent); };
  const section = (s: string, lines: string[]) => { ensure(60); text(s, 12, true, accent); lines.forEach((l) => text(l)); };
  const tasks = guide.tasks.filter((t) => !t.module || canView(t.module)).filter((t) => !selectedTask || t.id === selectedTask.id);
  heading(`WiFS Help | ${guide.label}`);
  text(selectedTask ? selectedTask.title : "Your step-by-step guide", 22, true);
  text(APP_ADDRESS, 11, false, muted);
  text("This guide includes only the pages available to your account when you downloaded it. It contains no customer or user records.");
  if (!selectedTask) {
    heading("Start here");
    guide.purpose.forEach((s) => text(s));
    section("Open the portal", ["1. Open Chrome, Safari or another browser and visit the address above.", "2. On Android, open the browser menu and choose Add to Home screen. On iPhone, open Safari, tap Share and Add to Home Screen."]);
    section("Sign in and sign out", ["1. Enter Username or email and Password, then sign in.", "2. If you forgot your password, tap Forgot password? and enter your work email. Follow the email. If it does not arrive, ask your office Admin.", "3. Open the menu and tap Logout to sign out. Always sign out on a shared device."]);
    section("Your menu", guide.menu.filter((m) => !m.module || canView(m.module)).map((m) => `${m.label}: ${m.text}`));
    section("Basic help", ["On a phone, open the menu at the top left. Hold the phone upright and scroll down.", "Use ? at the top of a page to open Help. If you see Access denied, tap Back to dashboard.", "For an error, check your internet and try again or refresh. Still stuck? Contact your manager or your office Admin and describe the page and message."]);
    heading("How do I...?");
    tasks.forEach((t, i) => text(`${i + 1}. ${t.title}`));
  }
  for (const task of tasks) {
    nextPage();
    heading(task.title);
    section("Where to find it", [task.where]);
    section("Before you start", task.before);
    heading("Steps");
    task.steps.forEach((s, i) => text(`${i + 1}. ${s}`));
    task.callouts?.forEach((c) => section(c.kind === "tip" ? "Tip" : c.kind === "warning" ? "Warning" : "Example", [c.text]));
    section("What you will see", [task.see]);
    section("Common mistakes", task.mistakes);
    text(`Take me there: ${APP_ADDRESS}${task.to}`, 11, false, accent);
  }
  if (!selectedTask) {
    nextPage(); heading("Words explained");
    WORDS.forEach((w) => section(w.word, [w.meaning]));
    nextPage(); heading("Common problems");
    guide.faq.forEach((f) => section(f.q, [f.a]));
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText(`WiFS INDIA | ${guide.label} help`, { x: margin, y: 28, size: 9, font: regular, color: muted });
    p.drawText(`${i + 1} / ${pages.length}`, { x: width - 82, y: 28, size: 9, font: regular, color: muted });
  });
  return doc.save();
}