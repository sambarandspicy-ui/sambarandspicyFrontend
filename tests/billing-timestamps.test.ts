import assert from "node:assert/strict";
import { HttpPosApiClient } from "../src/services/api/httpPosApiClient";
import { formatDateTimeIST, getBusinessDateIST } from "../src/lib/format";

async function main() {
  const instant = "2026-12-03T18:45:00Z";
  const legacy = "2026-12-03T18:45:00";
  let requestedUrl = "";
  globalThis.fetch = async (url) => { requestedUrl = String(url); return new Response(JSON.stringify([{
    id: 1, status: "PAID", business_date: "2026-12-04",
    created_at: legacy, paid_at: legacy, updated_at: legacy,
  }]), { status: 200, headers: { "Content-Type": "application/json" } }); };
  const bills = await new HttpPosApiClient("https://example.test/api/v1").listBills({ from: "2026-12-04", to: "2026-12-04" });
  assert.equal(bills[0].paid_at, instant);
  assert.equal(formatDateTimeIST(bills[0].paid_at), formatDateTimeIST(instant));
  assert.equal(getBusinessDateIST(new Date(instant)), bills[0].business_date);
  assert.match(formatDateTimeIST(instant), /4 Dec 2026, 12:15 am IST/);
  await new HttpPosApiClient("https://example.test/api/v1").listBillHistory({
    from: "2026-12-04", to: "2026-12-05", search: "bill 01", paymentMethod: "UPI",
  });
  const request = new URL(requestedUrl);
  assert.equal(request.pathname, "/api/v1/bills/history");
  assert.equal(request.searchParams.get("from"), "2026-12-04");
  assert.equal(request.searchParams.get("to"), "2026-12-05");
  assert.equal(request.searchParams.get("search"), "bill 01");
  assert.equal(request.searchParams.get("paymentMethod"), "UPI");
  console.log("Billing timestamp normalization passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
