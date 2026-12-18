// The shapes the backend sends the admin app, copied from the routes and
// Prisma selects in backend/src/modules. Money and other Decimal columns
// arrive as strings ("12500.00"): a JavaScript number can't hold every
// decimal exactly, so they stay text all the way to the screen.

export type OrderStatus =
    | "PLACED"
    | "ESCROW_HELD"
    | "AWAITING_VENDOR"
    | "NO_VENDOR"
    | "DISPATCHING"
    | "DISPATCH_TIMEOUT"
    | "ASSIGNED"
    | "EN_ROUTE"
    | "AUDIT_IN_PROGRESS"
    | "AUDIT_FAILED"
    | "DELIVERED"
    | "PAYOUT_RELEASED"
    | "COMPLETED"
    | "CANCELLED"
    | "REFUNDED";

export type PaymentStatus = "PENDING" | "COMPLETED" | "FAILED" | "CANCELLED";
export type PermitStatus = "PENDING" | "VERIFIED" | "REJECTED" | "EXPIRED";
export type RiderApproval = "PENDING" | "APPROVED" | "SUSPENDED";
export type RiderStatus = "OFFLINE" | "AVAILABLE" | "OFFERED" | "ON_DELIVERY";
export type PayoutStatus = "PENDING" | "PAID" | "FAILED";

// POST /auth/google with role "admin"
export interface AdminSignInResponse {
    accessToken: string;
    expiresInSec: number;          // 3600: the token can't be refreshed, so sign in again after it
    admin: { email: string };
}

// GET /admin/summary
export interface AdminSummary {
    today: {
        since: string;             // start of today, Nairobi time, as an ISO date
        paidOrders: number;
        grossValue: string;        // decimal string
    };
    activeOrders: number;
    needsYou: {
        ordersStuck: number;       // NO_VENDOR, DISPATCH_TIMEOUT, AUDIT_FAILED
        permitsToVerify: number;   // vendors with permitStatus PENDING
        ridersToApprove: number;   // riders with approvalStatus PENDING
        payoutsToPay: number;      // payouts PENDING or FAILED
    };
}

// GET /admin/sentry/issues
export interface SentryIssue {
    id: string;
    shortId: string;
    title: string;
    project: string;               // project slug
    level: string;                 // "error", "warning", "fatal", "info"...
    events: number;
    users: number;
    lastSeen: string;              // ISO date
    link: string;                  // opens the issue in Sentry
}

export interface SentrySummary {
    period: string;                // e.g. "14d"
    projects: { slug: string; name: string; unresolved: number }[];
    top: SentryIssue[];
    truncated: boolean;            // more issues than one Sentry page: counts are a floor
    fetchedAt: string;
    stale: boolean;                // Sentry unreachable; this is an older answer
}

// One row of GET /orders (adminOrderSelect in ordersRouter.ts). No delivery code: never sent to admins.
export interface AdminOrder {
    id: string;
    status: OrderStatus;
    brand: string;
    size: string;
    orderType: "REFILL" | "NEW_CYLINDER";
    deliveryMode: "ON_DEMAND" | "SCHEDULED";
    totalAmount: string;
    createdAt: string;
    updatedAt: string;
    customer: { name: string | null; phone: string };
    vendor: { id: string; businessName: string };
    rider: { id: string; name: string; phone: string } | null;
    address: { estateName: string };
    payment: { status: PaymentStatus; mpesaReceiptNumber: string | null } | null;
}

// GET /orders
export interface OrderPage {
    items: AdminOrder[];
    nextCursor: string | null;     // send back as ?cursor= for the next page; null = no more
}

// GET /vendors (vendorProfileSelect + createdAt)
export interface AdminVendor {
    id: string;
    businessName: string;
    email: string | null;
    payoutPhone: string | null;
    epraPermitNumber: string | null;
    permitStatus: PermitStatus;
    isOpen: boolean;
    lat: number | null;
    lng: number | null;
    createdAt: string;
}

// GET /riders (riderProfileSelect)
export interface AdminRider {
    id: string;
    name: string;
    phone: string;
    email: string | null;
    approvalStatus: RiderApproval;
    status: RiderStatus;
}

// GET /payouts (the Payout row plus a little of its order)
export interface AdminPayout {
    id: string;
    orderId: string;
    recipient: "VENDOR" | "RIDER";
    recipientId: string;
    phone: string | null;          // the M-Pesa number to pay; null if the vendor had none yet
    amount: string;
    status: PayoutStatus;
    mpesaReceipt: string | null;
    paidAt: string | null;
    createdAt: string;
    updatedAt: string;
    order: {
        id: string;
        brand: string;
        size: string;
        orderType: "REFILL" | "NEW_CYLINDER";
        totalAmount: string;
        status: OrderStatus;
    };
}

// GET /cylinder-prices
export interface CylinderPrice {
    id: string;
    brand: string;
    size: string;
    price: string;
}
