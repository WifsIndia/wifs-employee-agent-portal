import { describe, expect, it } from "vitest";
import { companiesFor, productsFor, leadInput, type Catalog } from "@/lib/business";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const catalog: Catalog = {
  categories: [{ id: id(1), code: "HEALTH_INSURANCE", name: "Health Insurance", active: true, sort_order: 1 }, { id: id(2), code: "LIFE_INSURANCE", name: "Life Insurance", active: true, sort_order: 2 }],
  companies: [{ id: id(10), name: "Care Health", active: true, partner_type: "INSURER" }, { id: id(11), name: "LIC of India", active: true, partner_type: "INSURER" }, { id: id(12), name: "Old Insurer", active: false, partner_type: "INSURER" }],
  offers: [{ company_id: id(10), category_id: id(1) }, { company_id: id(11), category_id: id(2) }, { company_id: id(12), category_id: id(1) }],
  products: [{ id: id(20), name: "Care Supreme", active: true, category_id: id(1), company_id: id(10) }, { id: id(21), name: "Retired plan", active: false, category_id: id(1), company_id: id(10) }],
  sources: [], lostReasons: [],
};

describe("partner catalog choices", () => {
  it("offers only active companies that sell the chosen category", () => {
    expect(companiesFor(catalog, id(1)).map((c) => c.name)).toEqual(["Care Health"]);
  });
  it("keeps a deactivated company already on the lead", () => {
    expect(companiesFor(catalog, id(1), id(12)).map((c) => c.name)).toContain("Old Insurer");
  });
  it("offers only active products of that company and category", () => {
    expect(productsFor(catalog, id(1), id(10)).map((p) => p.name)).toEqual(["Care Supreme"]);
    expect(productsFor(catalog, id(2), id(10))).toEqual([]);
  });
  it("requires a category but allows company and product Not decided", () => {
    const base = { owner_id: id(30), customer_id: id(31), partner_company_id: "", product_id: "" };
    expect(leadInput.safeParse(base).success).toBe(false);
    expect(leadInput.safeParse({ ...base, category_id: id(1) }).success).toBe(true);
  });
});
