import type { OrderStatus } from "../api/types";

// Backend status -> words an admin reads at a glance
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
    PLACED: "Not paid yet",
    ESCROW_HELD: "Paid",
    AWAITING_VENDOR: "Asking shops",
    NO_VENDOR: "No shop took it",
    DISPATCHING: "Finding a rider",
    DISPATCH_TIMEOUT: "No rider took it",
    ASSIGNED: "Rider assigned",
    EN_ROUTE: "On the way",
    AUDIT_IN_PROGRESS: "At the customer",
    AUDIT_FAILED: "Weight check failed",
    DELIVERED: "Delivered",
    PAYOUT_RELEASED: "Payouts sent",
    COMPLETED: "Completed",
    CANCELLED: "Cancelled",
    REFUNDED: "Refunded",
};

// The Orders screen's filter chips. The groups match the backend's
// orderStatusGroups.ts, so "Needs action" here is the same list the Overview
// "Stuck orders" count uses. PLACED (not paid) only shows under "All".
export type OrderFilter = "all" | "needsAction" | "inProgress" | "done";

export const ORDER_FILTERS: { key: OrderFilter; label: string; statuses: OrderStatus[] | null }[] = [
    { key: "all", label: "All", statuses: null },
    { key: "needsAction", label: "Needs action", statuses: ["NO_VENDOR", "DISPATCH_TIMEOUT", "AUDIT_FAILED"] },
    {
        key: "inProgress",
        label: "In progress",
        statuses: ["ESCROW_HELD", "AWAITING_VENDOR", "DISPATCHING", "ASSIGNED", "EN_ROUTE", "AUDIT_IN_PROGRESS"],
    },
    { key: "done", label: "Done", statuses: ["DELIVERED", "PAYOUT_RELEASED", "COMPLETED", "CANCELLED", "REFUNDED"] },
];

// Statuses an admin can refund from by hand (ORDER_TRANSITIONS: manual -> REFUNDED)
export const REFUNDABLE: OrderStatus[] = ["NO_VENDOR", "DISPATCH_TIMEOUT", "AUDIT_FAILED"];

// Pill colour family for each status
export type Tone = "success" | "danger" | "warning" | "neutral" | "active";
export function orderTone(status: OrderStatus): Tone {
    switch (status) {
        case "DELIVERED":
        case "PAYOUT_RELEASED":
        case "COMPLETED":
            return "success";
        case "NO_VENDOR":
        case "DISPATCH_TIMEOUT":
        case "AUDIT_FAILED":
            return "danger";
        case "CANCELLED":
        case "REFUNDED":
        case "PLACED":
            return "neutral";
        default:
            return "active";
    }
}
