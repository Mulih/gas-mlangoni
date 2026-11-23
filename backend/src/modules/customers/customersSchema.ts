import { z } from "zod";

// Schema for PATCH /customers/me. Name is the only thing a customer can change about
// themselves; phone changes need a fresh OTP, so they are not accepted here.
export const updateCustomerSchema = z.object({
    name: z.string().trim().min(1, "name is required").max(60),
});

// Schema for POST /customers/me/addresses.
export const createAddressSchema = z.object({
    estateName: z.string().min(1, "estateName is required"),
    // -90 to 90 and -180 to 180 are arbitrary limits, they're the 
    // actual valid range of latitude and longitude on Earth. A value
    // outside this range isn't a business-rule violation, it's physically
    // meaningless, so it belongs in the schema rather than a manual check.
    gpsLat: z.number().min(-90).max(90),
    gpsLng: z.number().min(-180).max(180), 
});