import { z } from "zod";
import { RiderApproval } from "../../generated/prisma/enums";

export const signUpRiderSchema = z.object({
    name: z.string().trim().min(1, "name is required").max(60),
    // Normalised in the route (like /auth/otp/request), so it answers with the stable invalid_phone code
    phone: z.string(),
    // The SMS code sent to that phone with purpose RIDER_PHONE
    code: z.string().regex(/^\d{6}$/, "code must be 6 digits"),
});

export const RegisterPushTokenSchema = z.object({ pushToken: z.string().min(1) });

// Body for PATCH /riders/:riderId/approval. PENDING isn't allowed: 
export const approvalSchema = z.object({
    status: z.enum(["APPROVED", "SUSPENDED"]),
});

// /riders/me/availability
export const availabilitySchema = z.object({
    available: z.boolean(),
});
// POST /riders/me/current-order/complete: the code the customer read out
export const completeDeliverySchema = z.object({
    code: z.string().regex(/^\d{4}$/, "code must be 4 digits"),
});

// GET /riders (admin): ?approvalStatus=PENDING for the ones waiting to be approved
export const listRidersQuery = z.object({
    approvalStatus: z.enum(RiderApproval).optional(),
});

// POST /riders/me/location: where the phone is, in degrees
export const riderLocationSchema = z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
});
