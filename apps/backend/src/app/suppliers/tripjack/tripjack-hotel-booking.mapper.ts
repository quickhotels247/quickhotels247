import type { SupplierHotelBooking, SupplierHotelGuests } from "../hotel-supplier.js";

// Our company's GST registration, sent on rates that need it.
export interface TripjackGstInfo {
  gstNumber: string;
  registeredName: string;
}

// Our guests as TripJack's hotel Book request (instant booking, v3). When a
// PAN is given, TripJack wants one on every guest, children included, or it
// refuses the booking with 1092 "Please, enter valid PAN number". It accepts
// the lead's PAN on everyone: a guest without their own gets their room's
// main guest's PAN, else the booking's first one.
export function toTripjackHotelBook(bookingId: string, amount: number, guests: SupplierHotelGuests, gstInfo: TripjackGstInfo | null = null) {
  const firstPan = guests.rooms.flatMap((room) => room.guests).find((guest) => guest.pan)?.pan;
  return {
    bookingId,
    type: "HOTEL",
    roomTravellerInfo: guests.rooms.map((room) => {
      const roomPan = room.guests.find((guest) => guest.pan)?.pan ?? firstPan;
      return {
        travellerInfo: room.guests.map((guest) => {
          const pan = guest.pan ?? roomPan;
          return {
            ti: guest.title,
            pt: guest.child ? "CHILD" : "ADULT",
            fN: guest.firstName,
            lN: guest.lastName,
            ...(pan ? { pan } : {}),
            ...(guest.passportNumber ? { pNum: guest.passportNumber } : {}),
          };
        }),
      };
    }),
    deliveryInfo: {
      emails: [guests.contact.email],
      contacts: [guests.contact.phone.replace(/\s+/g, "")],
      code: [guests.contact.phoneCode],
    },
    ...(gstInfo ? { gstInfo } : {}),
    paymentInfos: [{ amount }],
  };
}

export interface TripjackHotelBookingDetails {
  order?: { bookingId?: string; status?: string };
  hotelConfirmationNumber?: string;
}

export function toHotelBooking(response: TripjackHotelBookingDetails): SupplierHotelBooking {
  const status = (response.order?.status ?? "PENDING").toUpperCase();
  return {
    status,
    confirmation: status === "SUCCESS" ? response.hotelConfirmationNumber ?? response.order?.bookingId ?? null : null,
    supplierReference: response.order?.bookingId ?? null,
  };
}
