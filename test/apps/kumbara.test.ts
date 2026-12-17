import { describe, expect, it } from "vitest";
import { defineView, deriveRows, facets, mergeAddress, readAddress, writeAddress } from "../../src/core";

// Kumbara's transactions ledger on the package: the dimensions from features/transactions/registry.tsx,
// and the links the Budget and Accounts pages open it with.

interface Txn {
  id: string;
  date: string;
  payee: string;
  amount: number;
  account_id: string;
  accountName: string;
  merchant_key: string | null;
  category_id: string | null;
  category: string | null;
  state: "Pending" | "Posted" | "Voided";
}

const dayLabel = (day: string) => (day === "2026-12-15" ? "Today" : day);

const view = defineView<Txn>({
  fields: (f) => [
    f.text({ id: "payee", label: "Payee", get: (txn) => txn.payee }),
    // One field both groups by day (the page opens that way) and filters a span of days (?dateMin=…&dateMax=…).
    f.date({ id: "date", label: "Date", get: (txn) => `${txn.date}T12:00:00`, group: { label: dayLabel } }),
    f.number({
      id: "amount", label: "Amount", get: (txn) => txn.amount, format: (value) => `$${value.toFixed(2)}`,
    }),
    f.option({ id: "state", label: "State", get: (txn) => txn.state, options: [
      { value: "Pending", label: "Pending" }, { value: "Posted", label: "Posted" }, { value: "Voided", label: "Voided" },
    ] }),
    f.option({
      id: "account", label: "Account", get: (txn) => txn.account_id,
      options: (rows) => [...new Map(rows.map((txn) => [txn.account_id, { value: txn.account_id, label: txn.accountName }])).values()],
      group: { aggregate: (rows) => rows.reduce((sum, txn) => sum + txn.amount, 0), order: "label" },
    }),
    f.option({
      id: "merchant", label: "Merchant", get: (txn) => txn.merchant_key,
      group: { label: (_key, rows) => rows[0]!.payee, rest: "Unresolved" },
    }),
    f.option({
      id: "category", label: "Category", get: (txn) => txn.category_id,
      nameOf: (id) => ({ c1: "Groceries", c2: "Rent" })[id] ?? id,
      none: { label: "Uncategorized", value: "uncategorized" },
    }),
  ],
  defaults: { sort: { field: "date", dir: "desc" }, group: "date" },
  sortAliases: { "date-newest": { field: "date", dir: "desc" }, "amount-high": { field: "amount", dir: "desc" } },
  sortWords: (field, dir) => (field.id === "amount" ? (dir === "desc" ? "Largest amount first" : "Smallest amount first") : undefined),
});

const txn = (id: string, date: string, extra: Partial<Txn>): Txn => ({
  id, date, payee: "Shop", amount: -10, account_id: "a1", accountName: "Checking", merchant_key: null,
  category_id: null, category: null, state: "Posted", ...extra,
});

const txns = [
  txn("t1", "2026-12-15", { payee: "Trader Joe's", merchant_key: "tj", category_id: "c1", amount: -40 }),
  txn("t2", "2026-12-15", { payee: "Trader Joe's", merchant_key: "tj", amount: -25 }),
  txn("t3", "2026-12-14", { payee: "Landlord", merchant_key: "ll", category_id: "c2", amount: -2000, account_id: "a2", accountName: "Bills" }),
  txn("t4", "2026-11-20", { payee: "Paycheck", amount: 3000 }),
];
const ids = (rows: Txn[]) => rows.map((row) => row.id);

describe("Kumbara's ledger", () => {
  it("opens grouped by day, newest first, with Today named", () => {
    const groups = deriveRows(view, txns, view.defaults).groups!;
    expect(groups.map((group) => group.label)).toEqual(["Today", "2026-12-14", "2026-11-20"]);
  });

  it("reads the Budget page's link: uncategorized spending in November, written as 20261101", () => {
    const state = readAddress(view, { category: "uncategorized", dateMin: "20261101", dateMax: "20261130" });
    expect(ids(deriveRows(view, txns, state).rows)).toEqual(["t4"]);
  });

  it("picks Uncategorized beside a real category", () => {
    const state = readAddress(view, { category: "+uncategorized,+c1" });
    expect(ids(deriveRows(view, txns, state).rows)).toEqual(["t1", "t2", "t4"]);
    expect(facets(view, txns, view.defaults, "category").map((option) => `${option.label} ${option.count}`))
      .toEqual(["Uncategorized 2", "Groceries 1", "Rent 1"]);
  });

  it("groups by account with each group's net total, accounts A to Z", () => {
    const groups = deriveRows(view, txns, { ...view.defaults, group: "account" }).groups!;
    expect(groups.map((group) => [group.label, group.aggregate])).toEqual([["Bills", -2000], ["Checking", 2935]]);
  });

  it("groups by merchant with the biggest pile first and Unresolved last", () => {
    const groups = deriveRows(view, txns, { ...view.defaults, group: "merchant" }).groups!;
    expect(groups.map((group) => group.label)).toEqual(["Trader Joe's", "Landlord", "Unresolved"]);
  });

  it("keeps the sort names in links Kumbara writes now", () => {
    const state = readAddress(view, { sort: "amount-high", group: "none" });
    expect(ids(deriveRows(view, txns, state).rows)).toEqual(["t4", "t2", "t1", "t3"]);
  });

  it("leaves the page's own address alone: the open transaction stays open", () => {
    const next = writeAddress(view, readAddress(view, { account: "a2" }));
    expect(mergeAddress(view, { selected: "t3", account: "a1", story: "s9" }, next)).toEqual({ selected: "t3", story: "s9", account: "+a2" });
  });

  it("filters an amount range", () => {
    const state = readAddress(view, { amountMin: "-100", amountMax: "0" });
    expect(ids(deriveRows(view, txns, state).rows)).toEqual(["t1", "t2"]);
  });
});
