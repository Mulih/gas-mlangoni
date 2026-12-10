import { z } from "zod";

// Schema for POST /vendors. Deliberately does NOT accept permitStatus or
// permitExpiry from the request body, those are set by an admin
// reviewing a real permit later (EPRA verification is manual, not a live API)
// never by the vendor self-declaring their own status at signunp
export const createVendorSchema = z.object({
    businessName: z.string().min(1, "businessName is required"),
    epraPermitNumber: z.string().optional(),
    // The M-Pesa number payouts go to. Normalised in the route (like rider
    // sign-up), so it answers with the stable invalid_phone code.
    payoutPhone: z.string().optional(),
});

// Schema for POST /vendors/:vendorId/inventory. No price field
// a vendor reports how much stock they have, never what it costs.
export const setInventorySchema = z.object({
    brand: z.string().min(1, "brand is required"),
    size: z.string().min(1, "size is required"),
    // .int() + .nonnegative(): whole numbers only, zero or greater no
    // half cylinders, no negative stock counts.
    quantity: z.number().int().nonnegative("qunatity must be zero or greater"),
});
// POST /vendors/me: vendor sign-up in the vendor app. The permit is
// checked by an admin afterwards; the shop's position comes from the
// phone, taken while the vendor stands in the shop.
export const signUpVendorSchema = z.object({
    businessName: z.string().trim().min(1, "businessName is required").max(80),
    epraPermitNumber: z.string().trim().min(1, "epraPermitNumber is required").max(40),
    // Normalised in the route, so it answers with the stable invalid_phone code
    payoutPhone: z.string(),
    // The SMS code sent to payoutPhone with purpose VENDOR_PHONE
    code: z.string().regex(/^\d{6}$/, "code must be 6 digits"),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
});

// PATCH /vendors/me: the vendor's own switch and shop position. Send only what changes.
export const updateOwnVendorSchema = z
    .object({
        isOpen: z.boolean().optional(),
        lat: z.number().min(-90).max(90).optional(),
        lng: z.number().min(-180).max(180).optional(),
    })
    .refine((body) => (body.lat === undefined) === (body.lng === undefined), {
        message: "lat and lng must be sent together",
        path: ["lat"],
    });

// PATCH /vendors/:vendorId (admin). Every field optional: send only what
// changes. lat and lng only together, a half-moved vendor makes no sense.
export const updateVendorSchema = z
    .object({
        lat: z.number().min(-90).max(90).optional(),
        lng: z.number().min(-180).max(180).optional(),
        isOpen: z.boolean().optional(),
        // Normalised in the route, like on create
        payoutPhone: z.string().optional(),
        // Set after checking the EPRA permit by hand
        permitStatus: z.enum(["PENDING", "VERIFIED", "REJECTED", "EXPIRED"]).optional(),
    })
    .refine((body) => (body.lat === undefined) === (body.lng === undefined), {
        message: "lat and lng must be sent together",
        path: ["lat"],
    });
