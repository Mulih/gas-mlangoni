import { ApiError } from "./client";

// The backend answers with stable codes ({ error: "rider_busy" }); the wording
// for the admin lives here, so it can change without touching the server and
// screens never compare message text.
const NO_CONNECTION = "Couldn't reach the server. Check your internet and try again.";

// Plain-English sentences for every code an admin action can get back
const MESSAGES: Record<string, string> = {
    // Sign-in
    not_admin: "This Google account isn't on the admin list. Sign in with an admin email, or ask for access.",
    "Couldn't verify Google sign-in": "Google couldn't confirm the sign-in. Please try again.",
    // Orders
    rider_busy: "That rider is already on a job or has an offer on screen. Pick another rider.",
    rider_not_approved: "That rider isn't approved, so they can't take orders.",
    vendor_not_verified: "That shop's permit isn't verified, so it can't take orders.",
    vendor_no_location: "That shop hasn't pinned its location yet, so riders can't be found for it.",
    out_of_stock: "That shop has none of this brand and size in stock in the app. Ask them to update their stock first.",
    order_changed: "This order changed while you were looking at it. Refresh and check it again.",
    "order not found": "This order no longer exists.",
    "rider not found": "That rider no longer exists.",
    "vendor not found": "That shop no longer exists.",
    // Payouts
    already_paid: "This payout is already marked as paid.",
    "payout not found": "This payout no longer exists.",
    // Prisma's unique-constraint error: for payouts, the receipt is already on another payout
    conflict: "That was already recorded (for a payout: this M-Pesa receipt is already used on another payout).",
    // Shared
    "validation failed": "The server didn't accept those details. Check them and try again.",
};

// Turns any error into one sentence to show the admin. Unknown server errors
// include the request id, so a screenshot is enough to find the log line.
export function errorMessage(err: unknown): string {
    if (!(err instanceof ApiError)) return NO_CONNECTION;   // fetch itself failed: never reached the server
    if (err.code && MESSAGES[err.code]) return MESSAGES[err.code];
    // The state machine's own message, e.g. "Cannot assign a rider to an order in status ASSIGNED"
    if (err.status === 400 && err.code?.startsWith("Cannot ")) return `${err.code}. Refresh and check the order.`;
    if (err.status === 401) return "Your session has ended. Please sign in again.";
    if (err.status === 403) return "Your account isn't allowed to do that.";
    const ref = err.requestId ? ` (ref ${err.requestId.slice(0, 8)})` : "";
    return `Something went wrong on the server${ref}. Please try again.`;
}
