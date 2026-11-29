/* eslint-disable @typescript-eslint/no-require-imports -- Load components after installing browser globals */
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React from "react";

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
for (const name of [
  "window",
  "document",
  "navigator",
  "localStorage",
  "HTMLElement",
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
Object.defineProperty(globalThis, "self", { value: dom.window, configurable: true });

async function main() {
  const { render, screen, fireEvent, within, cleanup } = await import("@testing-library/react");
  const { QueryClient, QueryClientProvider } = require("@tanstack/react-query") as typeof import("@tanstack/react-query");
  const { AuthProvider } = require("../src/providers/auth-provider") as typeof import("../src/providers/auth-provider");
  const { BillingWorkspace } = require("../src/components/billing/BillingWorkspace") as typeof import("../src/components/billing/BillingWorkspace");
  const { MockPosApiClient, resetDemoData } = require("../src/services/mock/mockPosApiClient") as typeof import("../src/services/mock/mockPosApiClient");

  const api = new MockPosApiClient();
  resetDemoData();
  await api.login("admin", "demo");

  const mount = () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
    });
    return render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <BillingWorkspace />
        </AuthProvider>
      </QueryClientProvider>,
    );
  };

  mount();

  // 1. Wait for dishes to load
  await screen.findByRole("button", { name: "Add Idli Sambar to cart" });

  // 2. Verify section-wise category headings exist
  // By default in demo data, categories like Tiffin / South Indian / Dosas exist
  const tiffinSection = document.getElementById("billing-cat-1");
  assert.ok(tiffinSection, "Section for category 1 should exist in the DOM");
  assert.ok(
    within(tiffinSection).getByRole("heading", { level: 3 }),
    "Section should contain an h3 category heading",
  );

  // 3. Verify floating "Menu" Category Jump Button exists
  const menuBtn = screen.getByRole("button", { name: "Menu categories jump menu" });
  assert.ok(menuBtn, "Floating Menu categories jump button should exist");
  assert.equal(menuBtn.getAttribute("aria-expanded"), "false");

  // 4. Click the Menu button to open the categories picker popover
  fireEvent.click(menuBtn);
  assert.equal(menuBtn.getAttribute("aria-expanded"), "true");

  const picker = screen.getByRole("menu", { name: "Jump to category" });
  assert.ok(picker, "Category picker popover should be visible");
  assert.ok(within(picker).getByText("Categories"));

  // Check category buttons in popover
  const categoryItems = within(picker).getAllByRole("menuitem");
  assert.ok(categoryItems.length > 0, "Popover should list available categories");

  // Mock scrollIntoView
  let scrolledToId: string | null = null;
  tiffinSection.scrollIntoView = function (this: HTMLElement) {
    scrolledToId = this.id;
  };

  // 5. Click a category in the popover to jump
  fireEvent.click(categoryItems[0]);

  // Popover should close
  assert.equal(screen.queryByRole("menu", { name: "Jump to category" }), null);

  cleanup();
  dom.window.close();
  console.log("Billing section-wise menu and CategoryJumpMenu tests passed");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
