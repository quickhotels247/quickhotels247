import { afterEach, describe, expect, it, vi } from "vitest";
import { TripjackClient } from "./tripjack.client.js";
import type { TripjackConfig } from "./tripjack.config.js";
import type { SupplierEventInput, SupplierEventsRepository } from "../supplier-events.repository.js";

const config: TripjackConfig = {
  apiKey: "secret-key",
  hmsBaseUrl: "https://hms.test",
  bookerBaseUrl: "https://booker.test",
  airBaseUrl: "https://air.test",
  authHeader: "apikey",
  timeoutMs: 1000,
  nationalityId: "106",
  currency: "INR",
  searchMaxHotels: 100,
  contentMaxAgeMs: 1,
  uatLog: false,
};

function clientWith(uatLog: boolean) {
  const events: SupplierEventInput[] = [];
  const repo = { record: async (event: SupplierEventInput) => void events.push(event) } as unknown as SupplierEventsRepository;
  return { client: new TripjackClient({ ...config, uatLog }, repo), events };
}

describe("TripjackClient UAT log", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the full request and response only when TRIPJACK_UAT_LOG is on, never the key", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ bookingId: "TGP1", status: { success: true, httpStatus: 200 } })));
    const body = { correlationId: "c1", optionId: "o1", reviewHash: "h", hid: "1" };

    const on = clientWith(true);
    await on.client.request("review", { correlationId: "c1", body });
    expect(on.events[0]!.requestMeta).toEqual({ path: "/hms/v3/hotel/review", uat: { method: "POST", url: "https://hms.test/hms/v3/hotel/review", body } });
    expect(on.events[0]!.responseMeta).toMatchObject({ uat: { bookingId: "TGP1" } });
    expect(JSON.stringify(on.events)).not.toContain("secret-key");

    const off = clientWith(false);
    await off.client.request("review", { correlationId: "c1", body });
    expect(off.events[0]!.requestMeta).toEqual({ path: "/hms/v3/hotel/review" });
    expect(off.events[0]!.responseMeta).toBeUndefined();
  });

  it("logs the error response in full too", async () => {
    vi.stubGlobal("fetch", async () =>
      new Response(JSON.stringify({ status: { success: false, httpStatus: 400 }, errors: [{ errCode: "6506", message: "OPTION_SOLD_OUT" }] }), { status: 400 }),
    );
    const { client, events } = clientWith(true);
    await expect(client.request("review", { body: {} })).rejects.toMatchObject({ code: "SOLD_OUT" });
    expect(events[0]!.responseMeta).toMatchObject({ errors: [{ code: "6506" }], uat: { errors: [{ errCode: "6506" }] } });
  });
});
