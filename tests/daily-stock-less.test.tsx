/* eslint-disable @typescript-eslint/no-require-imports -- Initialize JSDOM before browser components. */
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React from "react";
import type { InventoryItem } from "../src/types/domain";
import type { DailyEntryInput } from "../src/services/api/types";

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

const makeItem = (overrides: Partial<InventoryItem>): InventoryItem => ({
  id: 1,
  name: "Item",
  sku: null,
  unit: "PACK",
  current_qty: 100,
  unit_quantity: 20,
  min_limit_qty: 20,
  critical_limit_qty: 10,
  avg_unit_cost: 5,
  is_active: true,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  ...overrides,
});

async function main() {
  const { render, screen, fireEvent, waitFor, cleanup } = await import(
    "@testing-library/react"
  );
  const { DailyStockLessCard } = require("../src/components/inventory/DailyStockLessCard") as typeof import("../src/components/inventory/DailyStockLessCard");

  const items: InventoryItem[] = [
    makeItem({
      id: 10,
      name: "Veg Momos",
      unit: "PACK",
      unit_quantity: 20,
      current_qty: 100,
    }),
    makeItem({
      id: 20,
      name: "Paneer",
      unit: "KG",
      unit_quantity: 1,
      current_qty: 5,
    }),
    makeItem({
      id: 30,
      name: "Cooking oil",
      unit: "LITRE",
      unit_quantity: 1,
      current_qty: 2,
    }),
  ];

  const submitted: DailyEntryInput[] = [];
  render(
    <DailyStockLessCard
      items={items}
      pending={false}
      onSubmit={async (v) => {
        submitted.push(v);
      }}
    />,
  );

  // 1. Packet item: Momos (1 PACK = 20 PCS), 18 used loose PCS + 6 wasted loose PCS
  fireEvent.keyDown(screen.getByLabelText("Stock item"), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: /Veg Momos/ }));
  await screen.findByText(/1 PACK = 20(\.00)? PCS/);
  assert.ok(screen.getByText(/Available: 100(\.00)? PCS/));

  fireEvent.change(screen.getByLabelText("Used loose quantity"), {
    target: { value: "18" },
  });
  fireEvent.change(screen.getByLabelText("Wasted loose quantity"), {
    target: { value: "6" },
  });

  await waitFor(() => {
    assert.ok(screen.getByText(/Used total: 18(\.00)? PCS/));
    assert.ok(screen.getByText(/Wasted total: 6(\.00)? PCS/));
    assert.ok(screen.getByText(/Combined stock less: 24(\.00)? PCS/));
    assert.ok(screen.getByText(/Remaining: 76(\.00)? PCS/));
  });

  fireEvent.click(screen.getByRole("button", { name: "Save daily entry" }));
  await waitFor(() => assert.equal(submitted.length, 1));
  assert.equal(submitted[0].inventory_item_id, 10);
  assert.equal(submitted[0].used_qty, 18);
  assert.equal(submitted[0].wasted_qty, 6);

  // 2. Weight item: Paneer (1 KG = 1000 g), 1 KG + 250 g used and 0 KG + 500 g wasted
  fireEvent.keyDown(screen.getByLabelText("Stock item"), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: /Paneer/ }));
  await screen.findByText("1 KG = 1000 g");

  fireEvent.change(screen.getByLabelText("Used quantity"), {
    target: { value: "1" },
  });
  fireEvent.change(screen.getByLabelText("Used loose quantity"), {
    target: { value: "250" },
  });
  fireEvent.change(screen.getByLabelText("Wasted loose quantity"), {
    target: { value: "500" },
  });

  await waitFor(() => {
    assert.ok(screen.getByText(/Used total: 1\.25 KG/));
    assert.ok(screen.getByText(/Wasted total: 0\.5(0)? KG/));
    assert.ok(screen.getByText(/Combined stock less: 1\.75 KG/));
    assert.ok(screen.getByText(/Remaining: 3\.25 KG/));
  });

  fireEvent.click(screen.getByRole("button", { name: "Save daily entry" }));
  await waitFor(() => assert.equal(submitted.length, 2));
  assert.equal(submitted[1].inventory_item_id, 20);
  assert.equal(submitted[1].used_qty, 1.25);
  assert.equal(submitted[1].wasted_qty, 0.5);

  // 3. Volume item: Cooking oil (1 LITER = 1000 ml), 750 ml used + 250 ml wasted
  fireEvent.keyDown(screen.getByLabelText("Stock item"), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: /Cooking oil/ }));
  await screen.findByText("1 LITER = 1000 ml");

  fireEvent.change(screen.getByLabelText("Used loose quantity"), {
    target: { value: "750" },
  });
  fireEvent.change(screen.getByLabelText("Wasted loose quantity"), {
    target: { value: "250" },
  });

  await waitFor(() => {
    assert.ok(screen.getByText(/Combined stock less: 1(\.00)? LITER/));
    assert.ok(screen.getByText(/Remaining: 1(\.00)? LITER/));
  });

  // 4. Exceeds available stock error check (2 LITER + 750 ml + 250 ml = 3.00 LITER > 2.00 LITER)
  fireEvent.change(screen.getByLabelText("Used quantity"), {
    target: { value: "2" },
  });
  await screen.findByText(/Exceeds by 1(\.00)? LITER/);
  fireEvent.click(screen.getByRole("button", { name: "Save daily entry" }));
  await screen.findByText("Used and wasted quantity exceeds on-hand stock.");
  assert.equal(submitted.length, 2);

  cleanup();
  dom.window.close();
  console.log("Daily stock less loose unit tests passed");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
