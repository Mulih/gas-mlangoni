import { z } from "zod";

// GET /payouts?status=PENDING. No status lists them all.
export const listPayoutsQuery = z.object({
    status: z.enum(["PENDING", "PAID", "FAILED"]).optional(),
});

// PATCH /payouts/:payoutId. A discriminated union: the shape depends on
// "status", so PAID must come with the receipt and FAILED needs nothing.
export const updatePayoutSchema = z.discriminatedUnion("status", [
    z.object({
        status: z.literal("PAID"),
        // M-Pesa receipts are 10 letters and digits, e.g. QK12ABC3DE.
        // Stored in capitals so the same receipt can't be entered twice
        // in different cases (the column is unique).
        mpesaReceipt: z.string().trim().regex(/^[A-Za-z0-9]{10}$/, "mpesaReceipt must be 10 letters or digits").toUpperCase(),
    }),
    z.object({ status: z.literal("FAILED") }),
]);
