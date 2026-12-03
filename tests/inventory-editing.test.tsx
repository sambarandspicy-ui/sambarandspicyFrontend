/* eslint-disable @typescript-eslint/no-require-imports -- Initialize JSDOM before browser components. */
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React from "react";
import { formatINR } from "../src/lib/format";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost",
});
for (const name of [
  "window",
  "document",
  "navigator",
  "localStorage",
  "HTMLElement",
  "HTMLFormElement",
  "DocumentFragment",
  "Element",
  "Event",
  "CustomEvent",
  "NodeFilter",
  "Node",
  "getComputedStyle",
  "MutationObserver",
] as const) {
  Object.defineProperty(globalThis, name, {
    value: name === "window" ? dom.window : dom.window[name],
    configurable: true,
  });
}
dom.window.HTMLElement.prototype.scrollIntoView = () => {};

async function main() {
  const { render, screen, fireEvent, waitFor, cleanup } = await import(
    "@testing-library/react"
  );
  const { QueryClient, QueryClientProvider } = require("@tanstack/react-query") as typeof import("@tanstack/react-query");
  const { AuthProvider } = require("../src/providers/auth-provider") as typeof import("../src/providers/auth-provider");
  const { InventoryWorkspace } = require("../src/components/inventory/InventoryWorkspace") as typeof import("../src/components/inventory/InventoryWorkspace");
  const { MockPosApiClient, resetDemoData } = require("../src/services/mock/mockPosApiClient") as typeof import("../src/services/mock/mockPosApiClient");

  const mock = new MockPosApiClient();
  resetDemoData();
  await mock.login("cashier", "demo");

  const momos = await mock.createInventoryItem({
    name: "Paneer Momos",
    sku: "MOM-EDIT-1",
    unit: "PACK",
    current_qty: 2,
    unit_quantity: 20,
    opening_balance_value: 400,
    min_limit_qty: 10,
    critical_limit_qty: 5,
    avg_unit_cost: 10,
    is_active: true,
  });
  assert.equal(momos.current_qty, 40);
  assert.equal(momos.avg_unit_cost, 10);

  // Record purchase (1 pack * 20 = 20 PCS for Rs 300 => total 60 PCS, val 700)
  const purchase = await mock.createPurchase({
    business_date: "2026-12-01",
    supplier_name: "Fresh Co",
    purchase_reference: "PO-MOD-1",
    notes: "Initial",
    lines: [
      {
        inventory_item_id: momos.id,
        quantity: 1,
        unit_quantity: 20,
        unit_cost: 15,
        line_total: 300,
      },
    ],
  });

  // Record daily entry (10 PCS used + 5 PCS wasted => 45 PCS left)
  const daily = await mock.createDailyEntry({
    business_date: "2026-12-01",
    inventory_item_id: momos.id,
    used_qty: 10,
    wasted_qty: 5,
    notes: "Mistake qty",
  });

  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
  });
  render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <InventoryWorkspace />
      </AuthProvider>
    </QueryClientProvider>,
  );

  // 1. Edit Item valuation / balance in Stock overview (filter search since table paginates at 12 items/page)
  await screen.findByPlaceholderText("Search stock");
  fireEvent.change(screen.getByPlaceholderText("Search stock"), { target: { value: "Paneer Momos" } });
  await screen.findAllByText("Paneer Momos");
  const editItemBtns = await screen.findAllByRole("button", { name: "Edit Paneer Momos and limits" });
  fireEvent.click(editItemBtns[0]);
  await screen.findByText("Edit item & limits");
  const unitSelect = screen.getByLabelText("Stock Unit") as HTMLSelectElement;
  assert.equal(unitSelect.disabled, false);
  fireEvent.change(unitSelect, { target: { value: "PIECE" } });
  const valInput = screen.getByLabelText("Current stock valuation") as HTMLInputElement;
  fireEvent.change(valInput, { target: { value: "900" } });
  fireEvent.click(screen.getByRole("button", { name: "Save item" }));
  await screen.findByText("Stock item updated.");

  let refreshedMomos = (await mock.getInventoryItems()).find((x) => x.id === momos.id)!;
  assert.equal(refreshedMomos.unit, "PIECE");
  assert.equal(refreshedMomos.avg_unit_cost, 20);
  assert.equal(refreshedMomos.stock_value, 900);

  // 2. Edit Recorded Purchase from Purchases tab
  fireEvent.click(screen.getByRole("button", { name: "Purchases" }));
  const editPurchaseBtns = await screen.findAllByRole("button", { name: `Edit purchase PO-MOD-1` });
  fireEvent.click(editPurchaseBtns[0]);
  await screen.findByText("Edit buying stock");
  fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Line total (INR)"), { target: { value: "800" } });
  fireEvent.click(screen.getByRole("button", { name: "Update purchase" }));
  await screen.findByText("Purchase updated.");

  refreshedMomos = (await mock.getInventoryItems()).find((x) => x.id === momos.id)!;
  // 45 - 20 (reversed) + 40 (new) = 65 PCS
  assert.equal(refreshedMomos.current_qty, 65);

  // 3. Edit Daily Stock Entry from Daily use & waste tab
  fireEvent.click(screen.getByRole("button", { name: "Daily use & waste" }));
  const editEntryBtns = await screen.findAllByRole("button", { name: `Edit daily entry #${daily.id}` });
  fireEvent.click(editEntryBtns[0]);
  await screen.findByRole("heading", { name: "Edit daily stock entry" });

  // Change to 18 used loose PCS and 2 wasted loose PCS (= 20 total vs previous 15 => net -5 => 60 PCS left)
  fireEvent.change(screen.getByLabelText("Used loose quantity"), { target: { value: "18" } });
  fireEvent.change(screen.getByLabelText("Wasted loose quantity"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Update daily entry" }));
  await screen.findByText("Daily stock entry updated.");

  refreshedMomos = (await mock.getInventoryItems()).find((x) => x.id === momos.id)!;
  assert.equal(refreshedMomos.current_qty, 60);

  // Actor names appear cleanly instead of raw User #IDs
  await screen.findAllByText("Counter Cashier");
  fireEvent.click(screen.getByRole("button", { name: "Stock history" }));
  await screen.findAllByText("Counter Cashier");
  assert.equal(screen.queryByText(/^User #2$/), null);

  // Audit trail recorded updates for item, purchase, and daily entry
  await mock.login("admin", "demo");
  const audits = await mock.getAuditLogs();
  assert.ok(audits.some((a) => a.entity_type === "inventory_item" && a.action === "UPDATE"));
  assert.ok(audits.some((a) => a.entity_type === "stock_purchase" && a.action === "UPDATE"));
  assert.ok(audits.some((a) => a.entity_type === "stock_daily_entry" && a.action === "UPDATE"));

  // Check KPI valuation renders with updated INR formatting
  assert.ok(formatINR(refreshedMomos.stock_value ?? 0).startsWith("₹"));

  cleanup();
  qc.clear();
  dom.window.close();
  console.log("Inventory item, purchase, and daily entry editing tests passed");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
