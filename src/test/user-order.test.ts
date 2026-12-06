import { describe, expect, it } from "vitest";
import { orderUsers } from "@/lib/user-order";
import type { AppRole } from "@/lib/auth";

describe("user picker ordering", () => {
  it("sorts by role hierarchy, then name A–Z ignoring case", () => {
    const users = [
      { id: "e", name: "amit" }, { id: "g", name: "Zara" }, { id: "a2", name: "bhavna" },
      { id: "m", name: "Meera" }, { id: "s", name: "Sam" }, { id: "a1", name: "Arjun" },
      { id: "h", name: "Hari" }, { id: "d", name: "Dev" }, { id: "ag", name: "Asha" },
    ];
    const roles: Record<string, AppRole> = { e: "employee", g: "agent", a2: "admin", m: "manager", s: "super_admin", a1: "admin", h: "hr", d: "ado", ag: "agent" };
    expect(orderUsers(users, roles, (u) => u.id, (u) => u.name).map((u) => u.name))
      .toEqual(["Sam", "Arjun", "bhavna", "Hari", "Meera", "Dev", "Asha", "Zara", "amit"]);
  });
});
