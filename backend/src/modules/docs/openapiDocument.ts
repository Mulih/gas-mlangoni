import { z, type ZodType } from "zod";
import { googleSignInSchema, otpRequestSchema, otpVerifySchema, refreshSchema } from "../auth/authSchemas";
import { updateCustomerSchema, createAddressSchema } from "../customers/customersSchema";
import { assignRiderSchema, assignVendorSchema, createOrderSchema, updateOrderStatusSchema, initiatePaymentSchema, confirmDeliverySchema } from "../orders/ordersSchemas";
import { signUpRiderSchema, RegisterPushTokenSchema, approvalSchema, availabilitySchema, completeDeliverySchema, riderLocationSchema } from "../riders/ridersSchemas";
import { createVendorSchema, setInventorySchema, updateVendorSchema, signUpVendorSchema, updateOwnVendorSchema } from "../vendors/vendorsSchemas";
import { setCylinderPriceSchema } from "../cylinderPrices/cylinderPricesSchema";
import { darajaCallbackSchema } from "../payments/paymentsSchemas";
import { updatePayoutSchema } from "../payouts/payoutsSchemas";

// Who may call a route. Each one maps to a security scheme below.
type Caller = "public" | "customer" | "rider" | "approvedRider" | "vendor" | "verifiedVendor" | "signup" | "admin" | "daraja";

export interface Operation {
    method: "get" | "post" | "patch";
    // Express style and without /api/v1, exactly as the router declares it
    path: string;
    tag: string;
    summary: string;
    caller: Caller;
    // The same Zod schema validate() uses, so the docs can't drift from it
    body?: ZodType;
    // Status code -> what it means. 400 (bad body) and 401/403 (auth)
    // are added automatically, so only list route-specific answers here.
    responses: Record<number, string>;
}

// Every route under /api/v1. tests/openapi.test.ts fails if a router
// gains a route that isn't listed here, or one listed here disappears.
export const operations: Operation[] = [
    // ---- Sign-in and sessions ----
    { method: "post", path: "/auth/otp/request", tag: "Auth", summary: "Text a 6-digit code", caller: "public", body: otpRequestSchema,
        responses: { 202: "Code sent: { retryAfterSec }", 400: "invalid_phone", 429: "rate_limited, with retryAfterSec", 502: "sms_failed" } },
    { method: "post", path: "/auth/otp/verify", tag: "Auth", summary: "Customer sign-in (creates the account on first sign-in). Optional Authorization: Bearer <Google sign-up token> attaches that Google account", caller: "public", body: otpVerifySchema,
        responses: { 200: "{ accessToken, refreshToken, customer }", 400: "invalid_phone, invalid_code (with attemptsLeft) or code_expired", 401: "invalid_signup_token", 409: "google_conflict: the phone or the Google account already belongs to another customer (the code is not used up)", 429: "too_many_attempts" } },
    { method: "post", path: "/auth/google", tag: "Auth", summary: "Customer, rider or vendor sign-in or sign-up start; admin sign-in", caller: "public", body: googleSignInSchema,
        responses: { 200: "Customer, rider or vendor: { accessToken, refreshToken, customer|rider|vendor } or { signupToken, customer|rider|vendor: null } (a new customer sends the sign-up token with POST /auth/otp/verify). Admin: { accessToken, expiresInSec, admin }", 401: "Google couldn't verify the token", 403: "not_admin" } },
    { method: "post", path: "/auth/refresh", tag: "Auth", summary: "New access + refresh pair (each refresh token works once)", caller: "public", body: refreshSchema,
        responses: { 200: "{ accessToken, refreshToken }", 401: "invalid_refresh or refresh_reused" } },
    { method: "post", path: "/auth/logout", tag: "Auth", summary: "End this device's session", caller: "public", body: refreshSchema,
        responses: { 204: "Always, even for an unknown token" } },

    // ---- Customers ----
    { method: "get", path: "/customers/me", tag: "Customers", summary: "Profile and saved addresses", caller: "customer",
        responses: { 200: "{ id, phone, name, email, addresses }" } },
    { method: "patch", path: "/customers/me", tag: "Customers", summary: "Set name", caller: "customer", body: updateCustomerSchema,
        responses: { 200: "{ id, phone, name, email }" } },
    { method: "post", path: "/customers/me/addresses", tag: "Customers", summary: "Save a delivery address", caller: "customer", body: createAddressSchema,
        responses: { 201: "The address" } },
    { method: "get", path: "/customers/me/audits", tag: "Customers", summary: "Own weight audits, newest first", caller: "customer",
        responses: { 200: "[{ orderId, brand, size, expectedKg (gas paid for, from the size; null if the size isn't a kg amount), measuredKg (the rider's scale with the cylinder on it, so including the empty cylinder), toleranceKg (AUDIT_TOLERANCE_KG), verdict (always null until tare weights are recorded), recordedAt }]" } },

    // ---- Orders ----
    { method: "post", path: "/customers/me/orders", tag: "Orders", summary: "Place an order (the server sets the price)", caller: "customer", body: createOrderSchema,
        responses: { 201: "The order, status PLACED, with the nearest open vendor that has it", 400: "Not your address, not_available_here (no open vendor within MATCH_RADIUS_KM has it), or no price set" } },
    { method: "get", path: "/catalogue", tag: "Orders", summary: "What can be ordered for one saved address (?addressId=)", caller: "customer",
        responses: { 200: "[{ brand, size, price }] in stock at an open, verified vendor nearby", 400: "addressId missing or not a UUID", 404: "No such address, or not yours" } },
    { method: "get", path: "/customers/me/orders", tag: "Orders", summary: "List own orders, newest first", caller: "customer",
        responses: { 200: "Array of orders" } },
    { method: "get", path: "/orders/:orderId", tag: "Orders", summary: "One own order, with rider and address", caller: "customer",
        responses: { 200: "The order", 404: "No such order, or not yours" } },
    { method: "post", path: "/orders/:orderId/pay", tag: "Orders", summary: "Start the M-Pesa STK push", caller: "customer", body: initiatePaymentSchema,
        responses: { 201: "The Payment row, status PENDING", 400: "Order isn't PLACED", 404: "No such order, or not yours" } },
    { method: "patch", path: "/orders/:orderId/cancel", tag: "Orders", summary: "Cancel an unpaid order", caller: "customer",
        responses: { 200: "The order, status CANCELLED", 400: "Order isn't PLACED", 404: "No such order, or not yours" } },
    { method: "patch", path: "/orders/:orderId/confirm-delivery", tag: "Orders", summary: "Confirm the weight; get the code for the rider (again: a new code)", caller: "customer", body: confirmDeliverySchema,
        responses: { 200: "The order, status AUDIT_IN_PROGRESS, with deliveryCode and rider", 400: "Order isn't EN_ROUTE or AUDIT_IN_PROGRESS", 404: "No such order, or not yours", 409: "order_changed: the rider completed it meanwhile" } },

    // ---- Riders ----
    { method: "post", path: "/riders/me", tag: "Riders", summary: "Rider sign-up (phone code sent with purpose RIDER_PHONE)", caller: "signup", body: signUpRiderSchema,
        responses: { 201: "{ accessToken, refreshToken, rider }, rider PENDING", 400: "invalid_phone or a code error", 409: "already_signed_up or phone_taken" } },
    { method: "get", path: "/riders/me", tag: "Riders", summary: "Profile (any approval status)", caller: "rider",
        responses: { 200: "{ id, name, phone, email, approvalStatus, status }" } },
    { method: "get", path: "/riders/me/current-order", tag: "Riders", summary: "The job in progress", caller: "approvedRider",
        responses: { 200: "The ASSIGNED (collect from the vendor), EN_ROUTE or AUDIT_IN_PROGRESS order with customer name and phone, address and vendor (never the code), or null" } },
    { method: "post", path: "/riders/me/current-order/complete", tag: "Riders", summary: "Type the customer's code: delivered, payouts recorded", caller: "approvedRider", body: completeDeliverySchema,
        responses: { 200: "{ orderId, status: DELIVERED, earnings }", 400: "invalid_code, with attemptsLeft", 409: "no_code_yet: the customer hasn't confirmed the weight", 429: "code_locked: the customer must confirm again for a new code" } },
    { method: "post", path: "/riders/me/location", tag: "Riders", summary: "Report the rider's position while online", caller: "approvedRider", body: riderLocationSchema,
        responses: { 204: "Saved (replaces the previous position)", 409: "offline: positions aren't stored while offline" } },
    { method: "get", path: "/riders/me/offer", tag: "Riders", summary: "The job this rider is being offered, or null", caller: "approvedRider",
        responses: { 200: "{ id, expiresAt, secondsLeft, earnings, order: { id, brand, size, orderType, vendor, address } } or null; no customer details before accepting" } },
    { method: "post", path: "/riders/me/offers/:offerId/accept", tag: "Riders", summary: "Accept an offer: the order is assigned to this rider", caller: "approvedRider",
        responses: { 200: "{ orderId }", 409: "offer_gone: expired, already answered, or the order was handled meanwhile" } },
    { method: "post", path: "/riders/me/offers/:offerId/decline", tag: "Riders", summary: "Decline an offer: the next nearest rider is asked", caller: "approvedRider",
        responses: { 204: "Declined", 409: "offer_gone" } },
    { method: "patch", path: "/riders/me/push-token", tag: "Riders", summary: "Save the Expo push token", caller: "rider", body: RegisterPushTokenSchema,
        responses: { 204: "Saved" } },
    { method: "patch", path: "/riders/me/availability", tag: "Riders", summary: "Go online or offline", caller: "approvedRider", body: availabilitySchema,
        responses: { 200: "The rider profile", 409: "on_delivery, or offer_pending (answer the offer first)" } },
    { method: "patch", path: "/riders/:riderId/approval", tag: "Admin", summary: "Approve or suspend a rider", caller: "admin", body: approvalSchema,
        responses: { 200: "The rider profile", 404: "No such rider" } },

    // ---- Vendor app ----
    { method: "post", path: "/vendors/me", tag: "Vendors", summary: "Vendor sign-up (payout phone code sent with purpose VENDOR_PHONE)", caller: "signup", body: signUpVendorSchema,
        responses: { 201: "{ accessToken, refreshToken, vendor }, permit PENDING, closed", 400: "invalid_phone or a code error", 409: "already_signed_up" } },
    { method: "get", path: "/vendors/me", tag: "Vendors", summary: "Profile (any permit status)", caller: "vendor",
        responses: { 200: "{ id, businessName, email, payoutPhone, epraPermitNumber, permitStatus, isOpen, lat, lng }" } },
    { method: "patch", path: "/vendors/me", tag: "Vendors", summary: "Open or close the shop, or move its position", caller: "vendor", body: updateOwnVendorSchema,
        responses: { 200: "The vendor profile", 409: "not_verified or no_location (when opening)" } },
    { method: "get", path: "/vendors/me/inventory", tag: "Vendors", summary: "Every priced brand + size with own stock (0 if never set), plus own unpriced stock", caller: "vendor",
        responses: { 200: "[{ brand, size, quantity, price }] (price null: not orderable), by brand then size" } },
    { method: "post", path: "/vendors/me/inventory", tag: "Vendors", summary: "Set own stock for a brand + size", caller: "vendor", body: setInventorySchema,
        responses: { 200: "{ brand, size, quantity }" } },
    { method: "get", path: "/vendors/me/offers", tag: "Vendors", summary: "Orders this vendor is being asked to supply", caller: "verifiedVendor",
        responses: { 200: "[{ id, expiresAt, secondsLeft, earnings, order: { id, brand, size, orderType, address: { estateName } } }], oldest first; no customer details" } },
    { method: "post", path: "/vendors/me/offers/:offerId/accept", tag: "Vendors", summary: "Accept: one cylinder leaves stock, riders are asked", caller: "verifiedVendor",
        responses: { 200: "{ orderId }", 409: "offer_gone, or out_of_stock (counts as a decline)" } },
    { method: "post", path: "/vendors/me/offers/:offerId/decline", tag: "Vendors", summary: "Decline: the next nearest vendor is asked", caller: "verifiedVendor",
        responses: { 204: "Declined", 409: "offer_gone" } },
    { method: "get", path: "/vendors/me/orders", tag: "Vendors", summary: "Accepted orders still to hand over, and ones handed over in the last 24 h", caller: "verifiedVendor",
        responses: { 200: "[{ id, status, brand, size, orderType, createdAt, earnings, rider }], newest first" } },
    { method: "post", path: "/vendors/me/orders/:orderId/handover", tag: "Vendors", summary: "The rider has the cylinder: order EN_ROUTE", caller: "verifiedVendor",
        responses: { 200: "{ orderId, status: EN_ROUTE }", 404: "No such order, or not this vendor's", 409: "no_rider_yet or already_handed_over" } },
    { method: "patch", path: "/vendors/me/push-token", tag: "Vendors", summary: "Save the Expo push token", caller: "vendor", body: RegisterPushTokenSchema,
        responses: { 204: "Saved" } },

    // ---- Vendors, stock and prices ----
    { method: "get", path: "/vendors", tag: "Admin", summary: "All vendors, newest first (?permitStatus=PENDING|VERIFIED|REJECTED|EXPIRED)", caller: "admin",
        responses: { 200: "Array of vendor profiles with createdAt", 400: "unknown permitStatus" } },
    { method: "post", path: "/vendors", tag: "Admin", summary: "Create a vendor (permit PENDING)", caller: "admin", body: createVendorSchema,
        responses: { 201: "The vendor", 400: "invalid_phone (payoutPhone)" } },
    { method: "patch", path: "/vendors/:vendorId", tag: "Admin", summary: "Set a vendor's location, open/closed, permit status or payout number", caller: "admin", body: updateVendorSchema,
        responses: { 200: "The vendor", 400: "lat without lng (or the reverse), or invalid_phone", 404: "No such vendor" } },
    { method: "post", path: "/vendors/:vendorId/inventory", tag: "Admin", summary: "Set stock for a brand + size", caller: "admin", body: setInventorySchema,
        responses: { 200: "The stock row" } },
    { method: "get", path: "/vendors/:vendorId/inventory", tag: "Vendors", summary: "Orderable catalogue of one vendor", caller: "public",
        responses: { 200: "[{ brand, size, quantity, price }], only in stock and priced" } },
    { method: "post", path: "/cylinder-prices", tag: "Admin", summary: "Set the platform price for a brand + size", caller: "admin", body: setCylinderPriceSchema,
        responses: { 200: "The price row" } },
    { method: "get", path: "/cylinder-prices", tag: "Admin", summary: "Every platform price, by brand then size", caller: "admin",
        responses: { 200: "[{ id, brand, size, price }]" } },

    // ---- Dashboard reads ----
    { method: "get", path: "/orders", tag: "Admin", summary: "Every order, newest first, a page at a time (?status=A,B &cursor=<id> &limit=1-100, default 50)", caller: "admin",
        responses: { 200: "{ items: [order with customer { name, phone }, vendor, rider, address { estateName }, payment { status, mpesaReceiptNumber }], nextCursor: id or null }", 400: "Unknown status, bad cursor or limit" } },
    { method: "get", path: "/riders", tag: "Admin", summary: "Every rider, by name (?approvalStatus=PENDING|APPROVED|SUSPENDED)", caller: "admin",
        responses: { 200: "Array of rider profiles", 400: "Unknown approvalStatus" } },
    { method: "get", path: "/admin/summary", tag: "Admin", summary: "Today's paid orders and sales (Nairobi day), active orders, and what needs an admin", caller: "admin",
        responses: { 200: "{ today: { since, paidOrders, grossValue }, activeOrders, needsYou: { ordersStuck, permitsToVerify, ridersToApprove, payoutsToPay } }" } },
    { method: "get", path: "/admin/sentry/issues", tag: "Admin", summary: "Unresolved Sentry issues across every app, last 14 days (cached 60 s)", caller: "admin",
        responses: { 200: "{ period, projects: [{ slug, name, unresolved }], top: [{ id, shortId, title, project, level, events, users, lastSeen, link }], truncated, fetchedAt, stale }", 502: "sentry_unavailable", 503: "sentry_not_configured" } },

    // ---- Admin order tools ----
    { method: "patch", path: "/orders/:orderId/status", tag: "Admin", summary: "Move an order to any state the state machine allows", caller: "admin", body: updateOrderStatusSchema,
        responses: { 200: "The order", 400: "Move not allowed", 404: "No such order" } },
    { method: "post", path: "/orders/:orderId/assign", tag: "Admin", summary: "Give a DISPATCH_TIMEOUT order to a rider by hand", caller: "admin", body: assignRiderSchema,
        responses: { 200: "The order, now ASSIGNED (the rider collects from the vendor)", 400: "Order not in DISPATCH_TIMEOUT, or rider_not_approved", 404: "No such order or rider", 409: "rider_busy: on a job or answering an offer" } },
    { method: "post", path: "/orders/:orderId/assign-vendor", tag: "Admin", summary: "Give a NO_VENDOR order to a shop by hand; riders are then asked", caller: "admin", body: assignVendorSchema,
        responses: { 200: "The order, now DISPATCHING with that vendor (one cylinder reserved)", 400: "Order not in NO_VENDOR, vendor_not_verified or vendor_no_location", 404: "No such order or vendor", 409: "out_of_stock, or order_changed (refunded or assigned meanwhile)" } },
    { method: "post", path: "/orders/:orderId/debug-dispatch", tag: "Admin", summary: "Ask riders again for a DISPATCH_TIMEOUT order", caller: "admin",
        responses: { 200: "{ ok: true }", 400: "not_dispatch_timeout" } },

    // ---- Payouts ----
    { method: "get", path: "/payouts", tag: "Admin", summary: "Payouts, oldest first (?status=PENDING|PAID|FAILED)", caller: "admin",
        responses: { 200: "Array of payouts with their order", 400: "Unknown status" } },
    { method: "patch", path: "/payouts/:payoutId", tag: "Admin", summary: "Record a payout made by hand: PAID with receipt, or FAILED", caller: "admin", body: updatePayoutSchema,
        responses: { 200: "The payout. When all of an order's payouts are PAID, the order becomes COMPLETED", 404: "No such payout", 409: "already_paid, or that receipt is already recorded" } },

    // ---- Payments ----
    { method: "post", path: "/payments/callback/:secret", tag: "Payments", summary: "STK push result from Safaricom Daraja", caller: "daraja", body: darajaCallbackSchema,
        responses: { 200: "Always { ResultCode: 0, ResultDesc: \"Accepted\" } with the right secret", 404: "Wrong secret" } },
];

// Which security schemes accept each caller. Several entries mean "any one of".
const security: Record<Caller, Record<string, string[]>[]> = {
    public: [],
    customer: [{ accessToken: [] }],
    rider: [{ accessToken: [] }],
    approvedRider: [{ accessToken: [] }],
    vendor: [{ accessToken: [] }],
    verifiedVendor: [{ accessToken: [] }],
    signup: [{ signupToken: [] }],
    admin: [{ adminToken: [] }, { adminKey: [] }],
    // The secret is in the URL, not a header
    daraja: [],
};

const callerNote: Record<Caller, string> = {
    public: "No sign-in.",
    customer: "Customer access token.",
    rider: "Rider access token, any approval status.",
    approvedRider: "Rider access token; PENDING or SUSPENDED riders get 403.",
    vendor: "Vendor access token, any permit status.",
    verifiedVendor: "Vendor access token; vendors whose permit isn't VERIFIED get 403.",
    signup: "Sign-up token from POST /auth/google (customer, rider or vendor).",
    admin: "Admin token from POST /auth/google, or the x-admin-key header.",
    daraja: "Called by Safaricom; the secret at the end of the URL is the proof.",
};

// A Zod schema as JSON Schema for the *request*: "input" so a field
// with a default (like otp purpose) shows as optional.
function bodySchema(schema: ZodType) {
    const { $schema, ...json } = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
    return json;
}

// "/orders/:orderId" -> "/orders/{orderId}", OpenAPI's path syntax
export function toOpenApiPath(path: string) {
    return path.replace(/:(\w+)/g, "{$1}");
}

// "patch" + "/riders/me/availability" -> "patchRidersMeAvailability".
// Type generators name their functions after it.
function operationId(method: string, path: string) {
    const words = path.split(/[/:-]/).filter(Boolean);
    return method + words.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
}

// Every error answer has an "error" string; validation errors add details
const errorResponse = (description: string) => ({
    description,
    content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
});

export function buildOpenApiDocument() {
    const paths: Record<string, Record<string, unknown>> = {};

    for (const op of operations) {
        const responses: Record<string, unknown> = {};
        for (const [status, description] of Object.entries(op.responses)) {
            responses[status] = Number(status) >= 400 ? errorResponse(description) : { description };
        }
        // The same answers every route of this kind can give
        if (op.body && !responses[400]) responses[400] = errorResponse("validation failed, with details");
        if (op.caller !== "public" && op.caller !== "daraja") {
            responses[401] ??= errorResponse("Not signed in, or the token is forged or expired");
            if (op.caller !== "admin") responses[403] ??= errorResponse("Signed in, but this route isn't for you");
        }

        const params = [...op.path.matchAll(/:(\w+)/g)].map(([, name]) => ({
            name, in: "path", required: true, schema: { type: "string" },
        }));

        const path = toOpenApiPath(op.path);
        paths[path] ??= {};
        paths[path][op.method] = {
            operationId: operationId(op.method, op.path),
            tags: [op.tag],
            summary: op.summary,
            description: callerNote[op.caller],
            security: security[op.caller],
            ...(params.length && { parameters: params }),
            ...(op.body && {
                requestBody: { required: true, content: { "application/json": { schema: bodySchema(op.body) } } },
            }),
            responses,
        };
    }

    return {
        openapi: "3.1.0",
        info: {
            title: "Gas Mlangoni API",
            version: "1",
            description: "Request bodies are generated from the Zod schemas the routes validate with. "
                + "Response bodies are described in words for now. GET /health lives at the server root.",
        },
        servers: [{ url: "/api/v1" }],
        paths,
        components: {
            securitySchemes: {
                accessToken: { type: "http", scheme: "bearer", bearerFormat: "JWT", description: "15-minute customer, rider or vendor token" },
                signupToken: { type: "http", scheme: "bearer", bearerFormat: "JWT", description: "15-minute rider or vendor sign-up token" },
                adminToken: { type: "http", scheme: "bearer", bearerFormat: "JWT", description: "1-hour admin token" },
                adminKey: { type: "apiKey", in: "header", name: "x-admin-key" },
            },
            schemas: {
                Error: {
                    type: "object",
                    required: ["error"],
                    properties: {
                        error: { type: "string" },
                        requestId: { type: "string" },
                        details: { type: "object" },
                    },
                },
            },
        },
    };
}
