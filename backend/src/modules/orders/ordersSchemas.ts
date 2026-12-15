import { z } from "zod";
import { OrderStatus } from "../../generated/prisma/enums";

// Deliberately does not accept totalAmount 
// the client says what they want; the server decides what it costs.
// No vendorId either: the server picks the nearest vendor with stock.
export const createOrderSchema = z.object({
    addressId: z.uuid(),
    brand: z.string().min(1),
    size: z.string().min(1),
    deliveryMode: z.enum(["ON_DEMAND", "SCHEDULED"]),
    orderType: z.enum(["REFILL", "NEW_CYLINDER"]),
});

// Every OrderStatus value, listed explicitly rather than derived from
// the Prisma enum automatically - keeps schema.prisma, this file, and
// the state-machine doc all requiring a human to update them together,
// rather than one silently drifting from the others.
export const updateOrderStatusSchema = z.object({
    to: z.enum([
        "PLACED", "ESCROW_HELD", "DISPATCHING", "DISPATCH_TIMEOUT", "ASSIGNED",
        "EN_ROUTE", "AUDIT_IN_PROGRESS", "AUDIT_FAILED", "DELIVERED",
        "PAYOUT_RELEASED", "COMPLETED", "CANCELLED", "REFUNDED",
    ]),
});

// no fields at all from the request body - everything this endpoint
// needs (amount, phone) comes from the Order and Customer records
// themselves, never from what a client claims. Same principle as
// totalAmount in createOrderSchema: clients says which order to pay for
// not how much or to whaht number.
export const initiatePaymentSchema = z.object({});

export const confirmDeliverySchema = z.object({
    measuredWeight: z.number().positive("measuredWeight must be greater than zero"),
});
// POST /orders/:orderId/assign (admin): the rider an admin picked by hand
export const assignRiderSchema = z.object({
    riderId: z.uuid(),
});

// POST /orders/:orderId/assign-vendor (admin): the shop an admin phoned
export const assignVendorSchema = z.object({
    vendorId: z.uuid(),
});

// GET /orders (admin). Unlike updateOrderStatusSchema, the statuses come
// from the Prisma enum itself: a filter must accept every status there is,
// so a new one can never be unfilterable.
export const listOrdersQuery = z.object({
    // One or more statuses, comma-separated: ?status=NO_VENDOR,DISPATCH_TIMEOUT.
    // Split into a list first, then every item checked against the enum.
    status: z
        .string()
        .transform((value) => value.split(",").map((s) => s.trim()).filter(Boolean))
        .pipe(z.array(z.enum(OrderStatus)).min(1, "status must name at least one status"))
        .optional(),
    // The id of the last order on the previous page; absent for the first page
    cursor: z.uuid().optional(),
    // Query strings are always text, so "20" is turned into the number 20
    limit: z.coerce.number().int().min(1).max(100).default(50),
});
