/* eslint-disable @typescript-eslint/no-require-imports */
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { useState } from "react";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
for (const name of [
  "window",
  "document",
  "navigator",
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
    value: name === "window" ? dom.window : (dom.window as any)[name],
    configurable: true,
  });
}
dom.window.HTMLElement.prototype.scrollIntoView = () => {};

async function testInventoryCombobox() {
  const { render, screen, fireEvent, waitFor, cleanup } = await import("@testing-library/react");
  const { InventoryItemCombobox } = require("../src/components/inventory/InventoryItemCombobox");
  const typeDomain = require("../src/types/domain");

  const mockItems = [
    {
      id: 1,
      name: "Toor Dal",
      sku: "DAL-01",
      unit: "KG",
      current_qty: 15.5,
      min_limit_qty: 5,
      critical_limit_qty: 2,
      avg_unit_cost: 140,
      is_active: true,
      created_at: "2026-11-20T10:00:00Z",
      updated_at: "2026-11-20T10:00:00Z",
    },
    {
      id: 2,
      name: "Mustard Seeds",
      sku: "SPICE-02",
      unit: "PACK",
      current_qty: 4,
      min_limit_qty: 2,
      critical_limit_qty: 1,
      avg_unit_cost: 65,
      is_active: true,
      created_at: "2026-11-20T10:00:00Z",
      updated_at: "2026-11-20T10:00:00Z",
    },
    {
      id: 3,
      name: "Sunflower Oil",
      sku: "OIL-03",
      unit: "LITRE",
      current_qty: 20,
      min_limit_qty: 10,
      critical_limit_qty: 5,
      avg_unit_cost: 120,
      is_active: true,
      created_at: "2026-11-20T10:00:00Z",
      updated_at: "2026-11-20T10:00:00Z",
    },
  ];

  function TestHarness({ allowAll = false }: { allowAll?: boolean }) {
    const [selected, setSelected] = useState("");
    return (
      <div>
        <label htmlFor="test-combo">Inventory item</label>
        <InventoryItemCombobox
          id="test-combo"
          items={mockItems}
          value={selected}
          onChange={setSelected}
          allowAll={allowAll}
        />
      </div>
    );
  }

  // 1. Initial render & open via click
  const { unmount } = render(<TestHarness />);
  const trigger = screen.getByLabelText("Inventory item");
  assert.equal(trigger.getAttribute("role"), "combobox");
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  assert.match(trigger.textContent ?? "", /Select an item/);

  // Open the dropdown
  fireEvent.click(trigger);
  assert.equal(trigger.getAttribute("aria-expanded"), "true");

  // Search input should be rendered
  const searchInput = screen.getByPlaceholderText("Search items, unit, SKU...");
  assert.ok(searchInput);

  // Listbox should have max-h-60 overflow-y-auto dedicated scrollable container
  const listbox = screen.getByRole("listbox");
  assert.ok(listbox.className.includes("max-h-60"));
  assert.ok(listbox.className.includes("overflow-y-auto"));

  // All 3 items should be rendered in options with name, stock balance, and unit (e.g. Toor Dal — 15.5 KG)
  const options = screen.getAllByRole("option");
  assert.equal(options.length, 3);
  assert.match(options[0].textContent ?? "", /Toor Dal — 15.5 KG/);
  assert.match(options[1].textContent ?? "", /Mustard Seeds — 4 PACK/);
  assert.match(options[2].textContent ?? "", /Sunflower Oil — 20 LITRE/);

  // 2. Filter live by name
  fireEvent.change(searchInput, { target: { value: "Mustard" } });
  const filteredByName = screen.getAllByRole("option");
  assert.equal(filteredByName.length, 1);
  assert.match(filteredByName[0].textContent ?? "", /Mustard Seeds/);

  // 3. Filter live by SKU
  fireEvent.change(searchInput, { target: { value: "OIL-03" } });
  const filteredBySku = screen.getAllByRole("option");
  assert.equal(filteredBySku.length, 1);
  assert.match(filteredBySku[0].textContent ?? "", /Sunflower Oil/);

  // 4. Filter live by Unit
  fireEvent.change(searchInput, { target: { value: "LITRE" } });
  const filteredByUnit = screen.getAllByRole("option");
  assert.equal(filteredByUnit.length, 1);
  assert.match(filteredByUnit[0].textContent ?? "", /Sunflower Oil/);

  // 5. Empty state when no matches
  fireEvent.change(searchInput, { target: { value: "nonexistent ingredient" } });
  assert.equal(screen.queryAllByRole("option").length, 0);
  assert.ok(screen.getByText(/No items match your search/i));

  // 6. Clear search
  const clearBtn = screen.getByRole("button", { name: "Clear search" });
  fireEvent.click(clearBtn);
  assert.equal(screen.getAllByRole("option").length, 3);

  // 7. Select an option via click
  fireEvent.click(screen.getByRole("option", { name: /Toor Dal/ }));
  // Dropdown should close and trigger should show selected item
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  assert.match(trigger.textContent ?? "", /Toor Dal \(KG\)/);
  assert.match(trigger.textContent ?? "", /On hand: 15.5/);

  // 8. Keyboard navigation: ArrowDown to open, ArrowDown/Up to navigate, Enter to select
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  const openSearch = screen.getByPlaceholderText("Search items, unit, SKU...");
  // Navigate with arrows in search input
  fireEvent.keyDown(openSearch, { key: "ArrowDown" });
  fireEvent.keyDown(openSearch, { key: "Enter" });
  assert.equal(trigger.getAttribute("aria-expanded"), "false");

  // 9. Escape to close
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  fireEvent.keyDown(screen.getByPlaceholderText("Search items, unit, SKU..."), { key: "Escape" });
  assert.equal(trigger.getAttribute("aria-expanded"), "false");

  cleanup();
  unmount();

  // 10. Test allowAll mode
  const { unmount: unmountAll } = render(<TestHarness allowAll />);
  const triggerAll = screen.getByLabelText("Inventory item");
  assert.match(triggerAll.textContent ?? "", /All ingredients/);
  fireEvent.click(triggerAll);
  const optionsWithAll = screen.getAllByRole("option");
  assert.equal(optionsWithAll.length, 4); // "All ingredients" + 3 items
  assert.match(optionsWithAll[0].textContent ?? "", /All ingredients/);

  cleanup();
  unmountAll();

  // 11. Test inside a Dialog/Sheet container (verifying focus stays on search input and typing works)
  function DialogTestHarness() {
    const [selected, setSelected] = useState("");
    return (
      <div role="dialog" aria-modal="true" id="mock-sheet">
        <label htmlFor="dialog-combo">Inventory item</label>
        <InventoryItemCombobox
          id="dialog-combo"
          items={mockItems}
          value={selected}
          onChange={setSelected}
        />
      </div>
    );
  }

  const { unmount: unmountDialog } = render(<DialogTestHarness />);
  const dialogTrigger = screen.getByLabelText("Inventory item");
  fireEvent.click(dialogTrigger);

  // Search input should be rendered inside the dialog portal
  const dialogSearch = screen.getByPlaceholderText("Search items, unit, SKU...") as HTMLInputElement;
  assert.ok(dialogSearch);
  assert.ok(document.getElementById("mock-sheet")?.contains(dialogSearch));

  // Type in search box and verify live filtering by name
  fireEvent.change(dialogSearch, { target: { value: "Mustard" } });
  assert.equal(dialogSearch.value, "Mustard");
  const dialogOptions = screen.getAllByRole("option");
  assert.equal(dialogOptions.length, 1);
  assert.match(dialogOptions[0].textContent ?? "", /Mustard Seeds — 4 PACK/);

  // Select option
  fireEvent.click(dialogOptions[0]);
  assert.equal(dialogTrigger.getAttribute("aria-expanded"), "false");
  assert.match(dialogTrigger.textContent ?? "", /Mustard Seeds \(PACK\)/);

  // Re-open and verify search query was reset to empty
  fireEvent.click(dialogTrigger);
  const reopenedSearch = screen.getByPlaceholderText("Search items, unit, SKU...") as HTMLInputElement;
  assert.equal(reopenedSearch.value, "");
  assert.equal(screen.getAllByRole("option").length, 3);

  cleanup();
  unmountDialog();

  console.log("InventoryItemCombobox tests passed successfully!");
}

testInventoryCombobox().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
