import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/auth";

/** Fixed hierarchy used by every user picker. */
export const ROLE_ORDER: AppRole[] = ["super_admin", "admin", "hr", "manager", "ado", "agent", "employee", "company_manager"];
export const ROLE_NAMES: Record<AppRole, string> = {
  super_admin: "Super Admin", admin: "Admin", hr: "HR", manager: "Manager", ado: "ADO", agent: "Agent", employee: "Employee", company_manager: "Company Manager",
};

/** Each user's actual assigned role (highest when several), keyed by user id. */
export function useUserRoles(enabled = true) {
  return useQuery({
    queryKey: ["user-role-directory"],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("user_role_directory");
      if (error) throw error;
      const map: Record<string, AppRole> = {};
      for (const row of data ?? []) if (row.role) map[row.id] = row.role as AppRole;
      return map;
    },
  });
}

export function roleRank(role: AppRole | undefined): number {
  const i = role ? ROLE_ORDER.indexOf(role) : -1;
  return i < 0 ? ROLE_ORDER.length : i;
}

/** Sort by role hierarchy, then name A–Z (case-insensitive). Unknown roles go last. */
export function orderUsers<T>(items: T[], roles: Record<string, AppRole>, id: (t: T) => string, name: (t: T) => string): T[] {
  return [...items].sort((a, b) =>
    roleRank(roles[id(a)]) - roleRank(roles[id(b)])
    || name(a).localeCompare(name(b), undefined, { sensitivity: "base" }));
}
