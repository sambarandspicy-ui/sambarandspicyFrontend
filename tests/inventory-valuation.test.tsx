/* eslint-disable @typescript-eslint/no-require-imports -- Initialize JSDOM before browser components. */
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React from "react";
import type { InventoryItem } from "../src/types/domain";
import {
  calculateItemStockValue,
  calculateTotalStockValue,
} from "../src/lib/calculations";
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
  const { InventoryKpiCards } = require("../src/components/inventory/InventoryKpiCards") as typeof import("../src/components/inventory/InventoryKpiCards");
  const { InventoryWorkspace } = require("../src/components/inventory/InventoryWorkspace") as typeof import("../src/components/inventory/InventoryWorkspace");
  const { MockPosApiClient, resetDemoData } = require("../src/services/mock/mockPosApiClient") as typeof import("../src/services/mock/mockPosApiClient");

  // 1. Unit valuation math & safe handling of null/undefined/NaN/negative/inactive items
  assert.equal(calculateItemStockValue(10, 45.5), 455);
  assert.equal(calculateItemStockValue(0.25, 100), 25);
  assert.equal(calculateItemStockValue(null, 50), 0);
  assert.equal(calculateItemStockValue(undefined, undefined), 0);
  assert.equal(calculateItemStockValue(Number.NaN, Number.POSITIVE_INFINITY), 0);
  assert.equal(calculateItemStockValue(-5, 100), 0);

  const sampleItems = [
    {
      id: 1,
      name: "Rice",
      sku: null,
      unit: "KG",
      current_qty: 10,
      avg_unit_cost: 65,
      min_limit_qty: 5,
      critical_limit_qty: 2,
      is_active: true,
      created_at: "",
      updated_at: "",
    },
    {
      id: 2,
      name: "Momos",
      sku: null,
      unit: "PACK",
      unit_quantity: 20,
      current_qty: 76,
      avg_unit_cost: 5,
      min_limit_qty: 20,
      critical_limit_qty: 10,
      is_active: true,
      created_at: "",
      updated_at: "",
    },
    {
      id: 3,
      name: "Archived Spices",
      sku: null,
      unit: "KG",
      current_qty: 5,
      avg_unit_cost: 200,
      min_limit_qty: 1,
      critical_limit_qty: 0.5,
      is_active: false,
      created_at: "",
      updated_at: "",
    },
  ] as InventoryItem[];

  assert.equal(calculateTotalStockValue(sampleItems), 1030);
  assert.equal(calculateTotalStockValue(sampleItems, true), 2030);
  assert.equal(calculateTotalStockValue(null), 0);

  render(<InventoryKpiCards items={sampleItems} />);
  assert.ok(screen.getByText("Total stock value"));
  assert.ok(screen.getByText(formatINR(1030)));
  assert.ok(screen.getByText("Across 2 active items"));
  cleanup();

  // 2. Full InventoryWorkspace + MockPosApiClient valuation sync across mutations
  const mock = new MockPosApiClient();
  resetDemoData();
  await mock.login("admin", "demo");

  const initialSummary = await mock.getInventorySummaryValuation();
  const initialTotal = calculateTotalStockValue(await mock.getInventoryItems());
  assert.equal(initialSummary.total_stock_value, initialTotal);

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <InventoryWorkspace />
      </AuthProvider>
    </QueryClientProvider>,
  );

  await screen.findByText("Total stock value");
  await screen.findAllByText(formatINR(initialTotal));

  // Add purchase: +2 Rice @ Rs 65 = +130 INR
  const rice = (await mock.getInventoryItems()).find((x) => x.name === "Rice")!;
  fireEvent.click(screen.getByRole("button", { name: /Add buying stock/ }));
  fireEvent.change(await screen.findByLabelText("Inventory item"), {
    target: { value: String(rice.id) },
  });
  fireEvent.change(screen.getByLabelText("Quantity"), {
    target: { value: "2" },
  });
  fireEvent.change(screen.getByLabelText("Unit cost (INR)"), {
    target: { value: "65" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Record purchase" }));
  await screen.findByText("Buying stock recorded.");

  const afterPurchaseTotal = calculateTotalStockValue(await mock.getInventoryItems());
  assert.equal(Math.round((afterPurchaseTotal - initialTotal) * 100), 13000);
  await waitFor(() => assert.ok(screen.getAllByText(formatINR(afterPurchaseTotal)).length >= 1));

  // Deduct 1 KG Rice via Daily stock less: -65 INR
  fireEvent.keyDown(screen.getByLabelText("Stock item"), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: /Rice/ }));
  fireEvent.change(screen.getByLabelText("Used quantity"), {
    target: { value: "1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save daily entry" }));
  await screen.findByText("Daily stock entry recorded.");

  const afterDailyTotal = calculateTotalStockValue(await mock.getInventoryItems());
  assert.equal(Math.round((afterPurchaseTotal - afterDailyTotal) * 100), 6500);
  await waitFor(() => assert.ok(screen.getAllByText(formatINR(afterDailyTotal)).length >= 1));

  cleanup();
  queryClient.clear();
  dom.window.close();
  console.log("Inventory total stock valuation tests passed");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
