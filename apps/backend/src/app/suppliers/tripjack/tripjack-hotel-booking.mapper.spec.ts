import { describe, expect, it } from "vitest";
import { toHotelBooking, toTripjackHotelBook } from "./tripjack-hotel-booking.mapper.js";

describe("TripJack hotel booking mapping", () => {
  it("builds the instant Book request per room", () => {
    const request = toTripjackHotelBook("TGS1", 4210.5, {
      rooms: [{ guests: [{ title: "Mr", firstName: "Ravi", lastName: "Kumar", child: false, pan: "ABCDE1234F" }, { title: "Master", firstName: "Aru", lastName: "Kumar", child: true }] }],
      contact: { email: "ravi@example.com", phoneCode: "+91", phone: "98765 43210" },
    });
    expect(request).toEqual({
      bookingId: "TGS1",
      type: "HOTEL",
      roomTravellerInfo: [{ travellerInfo: [{ ti: "Mr", pt: "ADULT", fN: "Ravi", lN: "Kumar", pan: "ABCDE1234F" }, { ti: "Master", pt: "CHILD", fN: "Aru", lN: "Kumar", pan: "ABCDE1234F" }] }],
      deliveryInfo: { emails: ["ravi@example.com"], contacts: ["9876543210"], code: ["+91"] },
      paymentInfos: [{ amount: 4210.5 }],
    });
  });

  it("puts the PAN on every guest, children too, the room's own first", () => {
    const adult = (firstName: string, pan?: string) => ({ title: "Mr", firstName, lastName: "K", child: false, ...(pan ? { pan } : {}) });
    const request = toTripjackHotelBook("TGS3", 100, {
      rooms: [
        { guests: [adult("A", "AAAAA1111A"), adult("B"), { title: "Master", firstName: "C", lastName: "K", child: true }] },
        { guests: [adult("D", "BBBBB2222B"), adult("E")] },
        { guests: [adult("F")] },
      ],
      contact: { email: "a@b.co", phoneCode: "+91", phone: "9876543210" },
    });
    expect(request.roomTravellerInfo.map((room) => room.travellerInfo.map((guest) => guest.pan))).toEqual([
      ["AAAAA1111A", "AAAAA1111A", "AAAAA1111A"],
      ["BBBBB2222B", "BBBBB2222B"],
      ["AAAAA1111A"],
    ]);
  });

  it("adds our GST details when the rate needs them", () => {
    const request = toTripjackHotelBook(
      "TGS2",
      1000,
      { rooms: [{ guests: [{ title: "Ms", firstName: "Asha", lastName: "Rao", child: false }] }], contact: { email: "a@b.co", phoneCode: "+91", phone: "9876543210" } },
      { gstNumber: "29ABCDE1234F1Z5", registeredName: "QUICKHOTELS" },
    );
    expect(request.gstInfo).toEqual({ gstNumber: "29ABCDE1234F1Z5", registeredName: "QUICKHOTELS" });
    expect(request.roomTravellerInfo[0]!.travellerInfo[0]).not.toHaveProperty("pan");
  });

  it("reads the status and the hotel's confirmation number", () => {
    expect(toHotelBooking({ order: { bookingId: "TJ9", status: "SUCCESS" }, hotelConfirmationNumber: "HCN123" })).toEqual({ status: "SUCCESS", confirmation: "HCN123", supplierReference: "TJ9" });
    expect(toHotelBooking({ order: { status: "in_progress" } })).toMatchObject({ status: "IN_PROGRESS", confirmation: null });
  });
});
