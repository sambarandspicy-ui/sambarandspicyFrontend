/* eslint-disable @typescript-eslint/no-require-imports -- Load modules after installing JSDOM globals. */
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
  "sessionStorage",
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

async function main() {
  const { render, screen, fireEvent, cleanup } = await import(
    "@testing-library/react"
  );
  const { MockPosApiClient, resetDemoData } = require(
    "../src/services/mock/mockPosApiClient",
  ) as typeof import("../src/services/mock/mockPosApiClient");
  const { HttpPosApiClient } = require(
    "../src/services/api/httpPosApiClient",
  ) as typeof import("../src/services/api/httpPosApiClient");
  const { onSessionExpired } = require(
    "../src/services/api/session",
  ) as typeof import("../src/services/api/session");
  const { SessionTakeoverDialog } = require(
    "../src/components/shared/SessionTakeoverDialog",
  ) as typeof import("../src/components/shared/SessionTakeoverDialog");

  // 1. MockPosApiClient: Device 1 login, Device 2 challenge, Device 1 cancel, Device 2 retry & auto-takeover on expiry
  resetDemoData();
  const mockApi = new MockPosApiClient();

  window.sessionStorage.setItem("sambar-spicy-mock-tab-device-id", "dev-1");
  const dev1Auth = await mockApi.initiateLogin("cashier", "demo");
  assert.equal(dev1Auth.status, "AUTHENTICATED");
  const dev1Sid = window.sessionStorage.getItem("sambar-spicy-mock-tab-session-id");
  assert.ok(dev1Sid);

  // Switch to Device 2 tab
  window.sessionStorage.setItem("sambar-spicy-mock-tab-device-id", "dev-2");
  window.sessionStorage.removeItem("sambar-spicy-mock-tab-session-id");

  const challenge1 = await mockApi.initiateLogin("cashier", "demo");
  assert.equal(challenge1.status, "TAKEOVER_PENDING");
  assert.equal(challenge1.countdown_seconds, 15);

  // Back on Device 1: poll session status and cancel
  window.sessionStorage.setItem("sambar-spicy-mock-tab-device-id", "dev-1");
  window.sessionStorage.setItem("sambar-spicy-mock-tab-session-id", dev1Sid);

  const status1 = await mockApi.getSessionStatus();
  assert.equal(status1.active, true);
  assert.equal(status1.takeover_pending?.challenge_id, challenge1.challenge_id);

  await mockApi.cancelTakeover(challenge1.challenge_id);

  // Device 2 sees CANCELLED
  window.sessionStorage.setItem("sambar-spicy-mock-tab-device-id", "dev-2");
  window.sessionStorage.removeItem("sambar-spicy-mock-tab-session-id");
  const cancelledRes = await mockApi.pollOrCompleteTakeover(
    challenge1.challenge_id,
    challenge1.challenge_secret,
  );
  assert.equal(cancelledRes.status, "CANCELLED");

  // Device 2 tries again; expire countdown in mock store -> COMPLETED on poll
  const challenge2 = await mockApi.initiateLogin("cashier", "demo");
  assert.equal(challenge2.status, "TAKEOVER_PENDING");

  const storedTakeovers = JSON.parse(
    localStorage.getItem("sambar-spicy-mock-takeovers-v1") || "{}",
  ) as Record<string, { expires_at: string }>;
  storedTakeovers[challenge2.challenge_id].expires_at = new Date(
    Date.now() - 1000,
  ).toISOString();
  localStorage.setItem(
    "sambar-spicy-mock-takeovers-v1",
    JSON.stringify(storedTakeovers),
  );

  const completedRes = await mockApi.pollOrCompleteTakeover(
    challenge2.challenge_id,
    challenge2.challenge_secret,
  );
  assert.equal(completedRes.status, "COMPLETED");
  assert.equal(completedRes.user?.username, "cashier");

  // Back on Device 1: getSessionStatus throws SESSION_TAKEN_OVER and notifies listeners
  let expiryReason: string | undefined;
  const unsub = onSessionExpired((reason) => {
    expiryReason = reason;
  });
  window.sessionStorage.setItem("sambar-spicy-mock-tab-device-id", "dev-1");
  window.sessionStorage.setItem("sambar-spicy-mock-tab-session-id", dev1Sid);
  await assert.rejects(
    () => mockApi.getSessionStatus(),
    (err: unknown) =>
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code: string }).code === "SESSION_TAKEN_OVER",
  );
  assert.equal(expiryReason, "other_device_login");
  unsub();

  // 2. SessionTakeoverDialog UI interaction
  let cancelledClicked = 0;
  let approvedClicked = 0;
  render(
    <SessionTakeoverDialog
      open
      secondsLeft={12}
      totalSeconds={15}
      deviceLabel="Chrome on Windows"
      requestedIp="10.0.0.5"
      busy={null}
      onCancel={() => {
        cancelledClicked += 1;
      }}
      onApprove={() => {
        approvedClicked += 1;
      }}
    />,
  );
  assert.ok(screen.getByText(/New login detected on another device/i));
  assert.ok(screen.getByText(/12s/));
  assert.ok(screen.getByText(/Chrome on Windows/));
  fireEvent.click(screen.getByRole("button", { name: /Cancel new login/i }));
  fireEvent.click(screen.getByRole("button", { name: /Logout now/i }));
  assert.equal(cancelledClicked, 1);
  assert.equal(approvedClicked, 1);
  cleanup();

  // 3. HttpPosApiClient: SESSION_TAKEN_OVER triggers other_device_login + 202 login returns TAKEOVER_PENDING
  const originalFetch = globalThis.fetch;
  try {
    const httpClient = new HttpPosApiClient("http://localhost:8080/api/v1");
    let httpReason: string | undefined;
    const unsubHttp = onSessionExpired((reason) => {
      httpReason = reason;
    });

    globalThis.fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/auth/csrf")) {
        return new Response(JSON.stringify({ token: "test-csrf" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/auth/session-status")) {
        return new Response(
          JSON.stringify({
            status: 401,
            error: "Unauthorized",
            code: "SESSION_TAKEN_OVER",
            message: "Session taken over by another device",
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/auth/login")) {
        return new Response(
          JSON.stringify({
            status: "TAKEOVER_PENDING",
            challenge_id: "chl-1",
            challenge_secret: "sec-1",
            expires_at: "2026-12-03T00:00:15",
            countdown_seconds: 15,
            message: "Waiting for active device",
          }),
          { status: 202, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 200 });
    };

    await assert.rejects(() => httpClient.getSessionStatus());
    assert.equal(httpReason, "other_device_login");

    const loginOutcome = await httpClient.initiateLogin("cashier", "Cashier@123");
    assert.equal(loginOutcome.status, "TAKEOVER_PENDING");
    if (loginOutcome.status === "TAKEOVER_PENDING") {
      assert.equal(loginOutcome.challenge_id, "chl-1");
    }
    unsubHttp();
  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log("Session takeover tests passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
