import { trim, z } from "zod";

export const signUpRiderSchema = z.object({
    name: z.string().trim().min(1, "name is required"),
    // Same E.164-style Kenyan format we enforce for Customer.phone
    // consistent validation rule whenever a phone number is collected.
    phone: z.string().regex(/^\+254\d{9}$/, "phone must be the format +2547XXXXXXXX"),
});

export const RegisterPushTokenSchema = z.object({ pushToken: z.string().min(1) });

// Body for PATCH /riders/:riderId/approval. PENDING isn't allowed: 
export const approvalSchema = z.object({
    status: z.enum(["APPROVED", "SUSPENDED"]),
});