import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("drizzle/migrations/0008_restore_original_access_grants.sql", "utf8");

describe("Super Admin permission setup", () => {
  it("permits role management for authenticated callers under existing row policies", () => {
    expect(migration).toMatch(/GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public\.user_roles TO authenticated;/);
  });

  it("removes public and signed-out application function execution", () => {
    expect(migration).toContain("REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon");
    expect(migration).not.toMatch(/GRANT[^;]+TO anon/);
  });
});