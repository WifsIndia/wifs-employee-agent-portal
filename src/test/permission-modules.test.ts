import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
});
const policies = readFileSync("src/components/settings/Policies.tsx", "utf8");
const listed = new Set([...policies.matchAll(/\{ key: "([a-z_]+)", label:/g)].map((m) => m[1]));

describe("Roles & Permissions module list", () => {
  it("lists every module the app checks", () => {
    const used = new Set<string>();
    for (const f of files("src").filter((f) => !f.includes("/test/") && !f.includes("integrations"))) {
      const s = readFileSync(f, "utf8");
      for (const m of s.matchAll(/module(?:=|: )"([a-z_]+)"|_module: "([a-z_]+)"|can\("([a-z_]+)"\)/g)) used.add((m[1] ?? m[2] ?? m[3])!);
    }
    for (const m of used) expect(listed, m).toContain(m);
  });
  it("keeps Customers and Leads as separate modules", () => {
    expect(listed).toContain("customers");
    expect(listed).toContain("leads");
    expect(listed).not.toContain("business_activity");
  });
});
