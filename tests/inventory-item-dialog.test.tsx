/* eslint-disable @typescript-eslint/no-require-imports -- Initialize JSDOM before importing browser components. */
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React from "react";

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
  const { InventoryItemDialog } = require("../src/components/inventory/InventoryItemDialog") as typeof import("../src/components/inventory/InventoryItemDialog");

  // Test 1: New stock item field layout and auto-calculations
  let savedPayload: any = null;
  render(
    <InventoryItemDialog
      item={null}
      hasMovements={false}
      onClose={() => {}}
      onSave={async (input) => {
        savedPayload = input;
      }}
      pending={false}
    />
  );

  // Verify Dialog Title
  assert.ok(screen.getByText("New stock item"));

  // Verify Fields in Order:
  // 1. Name *
  const nameInput = screen.getByLabelText(/^Name/);
  assert.ok(nameInput);
  fireEvent.change(nameInput, { target: { value: "Organic Toor Dal" } });

  // 2. SKU (Optional)
  const skuInput = screen.getByLabelText(/^SKU/);
  assert.ok(skuInput);
  fireEvent.change(skuInput, { target: { value: "DAL-ORG-001" } });

  // 3. Opening balance + Unit combined control
  const openingBalanceInput = screen.getByLabelText("Opening balance");
  assert.ok(openingBalanceInput);
  const unitSelect = screen.getByLabelText("Stock Unit") as HTMLSelectElement;
  assert.ok(unitSelect);
  fireEvent.change(unitSelect, { target: { value: "PIECE" } });
  fireEvent.change(openingBalanceInput, { target: { value: "5" } });

  // 4. Units available in this pack/item (Optional)
  const unitsInPackInput = screen.getByLabelText(/Units available in this pack\/item/) as HTMLInputElement;
  assert.ok(unitsInPackInput);
  // Test backspace and modification: should be able to clear to "" and set to 2 or 3
  assert.equal(unitsInPackInput.value, "1");
  fireEvent.change(unitsInPackInput, { target: { value: "" } });
  assert.equal(unitsInPackInput.value, "");
  fireEvent.change(unitsInPackInput, { target: { value: "2" } });
  assert.equal(unitsInPackInput.value, "2");
  fireEvent.change(unitsInPackInput, { target: { value: "" } });
  assert.equal(unitsInPackInput.value, "");
  fireEvent.change(unitsInPackInput, { target: { value: "3" } });
  assert.equal(unitsInPackInput.value, "3");
  // Set to 10 for the rest of the test
  fireEvent.change(unitsInPackInput, { target: { value: "10" } });
  assert.equal(unitsInPackInput.value, "10");

  // 5. Opening balance value / price
  const openingValInput = screen.getByLabelText(/Opening balance value \/ price/);
  assert.ok(openingValInput);
  fireEvent.change(openingValInput, { target: { value: "500" } });

  // 6. Per-unit cost (Auto-calculated read-only)
  // Base quantity: 5 * 10 = 50 pieces. Cost: 500 / 50 = 10.0000
  await waitFor(() => {
    assert.ok(screen.getByText("10.0000"));
    assert.ok(screen.getByText(/50\.00 PCS total/));
  });

  // 7. Low limit qty and Critical limit qty
  const minLimitInput = screen.getByLabelText("Low limit qty");
  const critLimitInput = screen.getByLabelText("Critical limit qty");
  assert.ok(minLimitInput);
  assert.ok(critLimitInput);
  fireEvent.change(minLimitInput, { target: { value: "15" } });
  fireEvent.change(critLimitInput, { target: { value: "5" } });

  // Save the item
  fireEvent.click(screen.getByRole("button", { name: "Save item" }));
  await waitFor(() => {
    assert.ok(savedPayload != null);
  });

  assert.equal(savedPayload.name, "Organic Toor Dal");
  assert.equal(savedPayload.sku, "DAL-ORG-001");
  assert.equal(savedPayload.unit, "PIECE");
  assert.equal(savedPayload.current_qty, 5);
  assert.equal(savedPayload.unit_quantity, 10);
  assert.equal(savedPayload.opening_balance_value, 500);
  assert.equal(savedPayload.avg_unit_cost, 10);
  assert.equal(savedPayload.min_limit_qty, 15);
  assert.equal(savedPayload.critical_limit_qty, 5);

  cleanup();

  // Test 2: Edge case - zero and empty values safely display without NaN or Infinity
  render(
    <InventoryItemDialog
      item={null}
      hasMovements={false}
      onClose={() => {}}
      onSave={async () => {}}
      pending={false}
    />
  );
  assert.ok(screen.getByText("0.0000"));
  assert.equal(screen.queryByText("NaN"), null);
  assert.equal(screen.queryByText("Infinity"), null);

  // Test: Scrolling wheel on number input blurs to prevent accidental increase/decrease
  const numInput = screen.getByLabelText(/Units available in this pack\/item/) as HTMLInputElement;
  let blurCalled = false;
  numInput.blur = () => {
    blurCalled = true;
  };
  fireEvent.wheel(numInput);
  assert.equal(blurCalled, true);

  cleanup();

  // Test 3: Edit existing item
  let editedPayload: any = null;
  const existingItem = {
    id: 42,
    name: "Existing Item",
    sku: "EX-001",
    unit: "KG" as const,
    unit_quantity: 1,
    current_qty: 20,
    opening_balance_value: 800,
    min_limit_qty: 10,
    critical_limit_qty: 3,
    avg_unit_cost: 40,
    is_active: true,
    created_at: "2026-11-01T00:00:00",
    updated_at: "2026-11-01T00:00:00",
  };

  render(
    <InventoryItemDialog
      item={existingItem}
      hasMovements={true}
      onClose={() => {}}
      onSave={async (input) => {
        editedPayload = input;
      }}
      pending={false}
    />
  );

  assert.ok(screen.getByText("Edit item & limits"));
  // Opening balance is not editable in edit mode
  assert.equal(screen.queryByLabelText("Opening balance"), null);
  // Unit select remains editable even when movements exist
  const editUnitSelect = screen.getByLabelText("Stock Unit") as HTMLSelectElement;
  assert.equal(editUnitSelect.disabled, false);

  // Update unit and limits
  fireEvent.change(editUnitSelect, { target: { value: "PIECE" } });
  fireEvent.change(screen.getByLabelText("Low limit qty"), { target: { value: "12" } });
  fireEvent.click(screen.getByRole("button", { name: "Save item" }));

  await waitFor(() => {
    assert.ok(editedPayload != null);
  });
  assert.equal(editedPayload.unit, "PIECE");
  assert.equal(editedPayload.min_limit_qty, 12);

  cleanup();
  dom.window.close();
  console.log("InventoryItemDialog layout and calculation tests passed!");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
