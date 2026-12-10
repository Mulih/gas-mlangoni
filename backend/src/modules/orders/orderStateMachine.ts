// Import ONLY the type, not the runtime object - we don't need
// OrderStatus's actual values here, just its type, to make sure every
// key and value below is a real, valid status and nothing else.
import type { OrderStatus } from "../../generated/prisma/client";

// Describe one allowed transition: which status it leads to, and
// whether that transition may only happen through the admin console
type Transition = {
    to: OrderStatus;
    manual: boolean;
};

// The actual transition table

export const ORDER_TRANSITIONS: Record<OrderStatus, Transition[]> = {
    PLACED: [
        { to: "ESCROW_HELD", manual: false },
        { to: "CANCELLED", manual: false },
    ],
    // Paid: vendors are asked first, riders only once one has said yes
    ESCROW_HELD: [{ to: "AWAITING_VENDOR", manual: false }],
    AWAITING_VENDOR: [
        { to: "DISPATCHING", manual: false },
        { to: "NO_VENDOR", manual: false },
    ],
    // Nobody could supply it: an admin phones a shop and gives it the
    // order (POST /orders/:orderId/assign-vendor), or refunds. No way
    // back to AWAITING_VENDOR: every nearby shop was already asked, so
    // the order would sit there with nobody to offer it to.
    NO_VENDOR: [
        { to: "DISPATCHING", manual: true },
        { to: "REFUNDED", manual: true },
    ],
    DISPATCHING: [
        { to: "ASSIGNED", manual: false },
        { to: "DISPATCH_TIMEOUT", manual: false },
    ],
    DISPATCH_TIMEOUT: [
        { to: "ASSIGNED", manual: true},
        { to: "DISPATCHING", manual: true },
        { to: "REFUNDED", manual: true },
    ],
    ASSIGNED: [{ to: "EN_ROUTE", manual: false }],
    EN_ROUTE: [{ to: "AUDIT_IN_PROGRESS", manual: false }],
    AUDIT_IN_PROGRESS: [
        { to: "DELIVERED", manual: false },
        { to: "AUDIT_FAILED", manual: false },
    ],
    AUDIT_FAILED: [
        { to: "REFUNDED", manual: true },
        { to: "DELIVERED", manual: true },
    ],
    DELIVERED: [{ to: "PAYOUT_RELEASED", manual: true }],
    PAYOUT_RELEASED: [{ to: "COMPLETED", manual: false }],
    // Terminal states: empty arrays, meaning "no transitions allowed out of
    // here at all" — not left out entirely, since Record<OrderStatus, ...>
    // requires every status to have an entry, terminal or not.
    COMPLETED: [],
    CANCELLED: [],
    REFUNDED: [],
};

// A customer error class rather than a generic server error 
export class InvalidOrderTransitionError extends Error {
    constructor(from: OrderStatus, to: OrderStatus) {
        super(`Cannot transition order from ${from} to ${to}`);
        this.name = "InvalidOrderTrnsitionError";
    }
}

/**
 * Checks a moving order from one status to another is allowed.
 * Throws an error if it isn't, rather than returning false - an invalid
 * transition is a bug in the calling code, not a normal outcome to
 * silently handle, so it should be loud, not easy to accidentally
 * ignore.
 * 
 * Returs the matched transition (not just true/false) so the caller can
 * check `.manual` and rejct. the call if it didn't come from the admin console.
 * That check is the caller's responsibility, not this
 * function's;
 */
export function assertValidTransition(from: OrderStatus, to: OrderStatus): Transition {
    const allowed = ORDER_TRANSITIONS[from].find((t) => t.to === to);
    if (!allowed) {
        throw new InvalidOrderTransitionError(from, to);
    }
    return allowed;
}

// True for a status with no outgoing transitions at all - used later to
// e.g. refuse any further action on an order once it's COMPLETED,
// CANCELLED, or REFUNDED.
export function isTerminal(status: OrderStatus): boolean {
    return ORDER_TRANSITIONS[status].length === 0;                      
}