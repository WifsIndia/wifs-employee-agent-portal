import type { AppRole } from "@/lib/auth";

export type CalloutKind = "tip" | "warning" | "example";
export interface Callout { kind: CalloutKind; text: string }

export type HelpCategory = "leads" | "targets" | "attendance" | "leave" | "work" | "team" | "administration" | "content" | "reports";

export interface TaskGuide {
  id: string;
  title: string;
  category: HelpCategory;
  /** Permission module the page needs; the guide is hidden when the user cannot open it. */
  module: string | null;
  where: string;
  to: string;
  before: string[];
  steps: string[];
  see: string;
  mistakes: string[];
  callouts?: Callout[];
}

export interface MenuTourItem { label: string; module: string | null; text: string }
export interface Faq { q: string; a: string }

export interface RoleGuide {
  role: AppRole;
  label: string;
  /** What this app is for, for this role. */
  purpose: string[];
  menu: MenuTourItem[];
  tasks: TaskGuide[];
  faq: Faq[];
}
