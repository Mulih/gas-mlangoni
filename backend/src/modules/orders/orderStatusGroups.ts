import type { OrderStatus } from "../../generated/prisma/client";

// Paid and moving: somebody (vendor, rider or the customer at the scale)
// is working on it right now and nothing needs an admin.
export const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
    "ESCROW_HELD", "AWAITING_VENDOR", "DISPATCHING", "ASSIGNED", "EN_ROUTE", "AUDIT_IN_PROGRESS",
];

// Paid but stopped: only an admin can move these on (give the order to a
// shop or rider by hand, decide an audit, or refund). Each one has a manual
// transition in ORDER_TRANSITIONS.
export const STUCK_ORDER_STATUSES: OrderStatus[] = ["NO_VENDOR", "DISPATCH_TIMEOUT", "AUDIT_FAILED"];

// Money taken back or never taken; left out of "today's sales"
export const UNPAID_FINAL_STATUSES: OrderStatus[] = ["CANCELLED", "REFUNDED"];
