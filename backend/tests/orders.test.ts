import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: only the calls the order routes make.
// $transaction runs the callback with the same fakes, as if they were the transaction.
vi.mock("../src/lib/prisma", () => {
    const prisma = {
        order: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
        address: { findUnique: vi.fn() },
        payment: { upsert: vi.fn() },
        weightAuditLog: { upsert: vi.fn() },
        rider: { updateMany: vi.fn() },
        $transaction: async (fn: (tx: unknown) => unknown) => fn(prisma),
    };
    return { prisma };
});

// No real M-Pesa, pricing lookups or dispatch in these tests
vi.mock("../src/modules/payments/darajaClient", () => ({ initiateStkPush: vi.fn() }));
vi.mock("../src/modules/orders/dispatch", () => ({ dispatchOrder: vi.fn() }));
// Matching has its own tests; here it just names the nearest vendor
vi.mock("../src/modules/matching/matching", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/modules/matching/matching")>()),
    nearestVendorWithStock: vi.fn(),
}));
vi.mock("../src/modules/orders/orderPricing", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/modules/orders/orderPricing")>()),   // keep the real error class
    resolveOrderPricing: vi.fn(),
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken } from "../src/modules/auth/tokens";
import { initiateStkPush } from "../src/modules/payments/darajaClient";
import { dispatchOrder } from "../src/modules/orders/dispatch";
import { resolveOrderPricing } from "../src/modules/orders/orderPricing";
import { nearestVendorWithStock } from "../src/modules/matching/matching";

const findOrder = vi.mocked(prisma.order.findFirst);       // typed handles on the fakes
const findOrderById = vi.mocked(prisma.order.findUnique);
const findOrders = vi.mocked(prisma.order.findMany);
const createOrder = vi.mocked(prisma.order.create);
const updateOrder = vi.mocked(prisma.order.update);
const findAddress = vi.mocked(prisma.address.findUnique);
const upsertPayment = vi.mocked(prisma.payment.upsert);
const stkPush = vi.mocked(initiateStkPush);
const dispatch = vi.mocked(dispatchOrder);
const pricing = vi.mocked(resolveOrderPricing);
const nearestVendor = vi.mocked(nearestVendorWithStock);
const freeRider = vi.mocked(prisma.rider.updateMany);
const updateOrders = vi.mocked(prisma.order.updateMany);
const saveWeight = vi.mocked(prisma.weightAuditLog.upsert);

beforeEach(() => vi.resetAllMocks());   // every test starts with fakes that return nothing

const customerToken = signAccessToken({ sub: "c-1", role: "customer", sid: "s-1" });   // signed-in customer c-1
const riderToken = signAccessToken({ sub: "r-1", role: "rider", sid: "s-9" });
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const adminKey = { "x-admin-key": "test-admin-key" };   // matches setup.ts

const VENDOR = "7f1c2d1e-8a3b-4c5d-9e6f-0a1b2c3d4e5f";
const ADDRESS = "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e";
const orderBody = { addressId: ADDRESS, brand: "K-Gas", size: "6kg", deliveryMode: "ON_DEMAND", orderType: "REFILL" };

// ---- Every customer order route needs a customer token ----

it.each([
    ["post", "/api/v1/customers/me/orders"],
    ["get", "/api/v1/customers/me/orders"],
    ["get", "/api/v1/orders/o-1"],
    ["post", "/api/v1/orders/o-1/pay"],
    ["patch", "/api/v1/orders/o-1/cancel"],
    ["patch", "/api/v1/orders/o-1/confirm-delivery"],
] as const)("%s %s returns 401 without a token and 403 for a rider", async (method, path) => {
    expect((await request(app)[method](path)).status).toBe(401);
    expect((await request(app)[method](path).set(auth(riderToken))).status).toBe(403);
    expect(findOrder).not.toHaveBeenCalled();
});

// ---- Placing and listing ----

it("places an order with the nearest vendor that has it, for the token's customer", async () => {
    findAddress.mockResolvedValue({ id: ADDRESS, customerId: "c-1", gpsLat: -1.29, gpsLng: 36.78 } as never);
    nearestVendor.mockResolvedValue({ id: VENDOR } as never);
    pricing.mockResolvedValue({ totalAmount: 1000 } as never);
    createOrder.mockResolvedValue({ id: "o-1" } as never);
    const res = await request(app).post("/api/v1/customers/me/orders").set(auth(customerToken)).send(orderBody);
    expect(res.status).toBe(201);
    // Searched around the delivery address, for exactly this brand + size
    expect(nearestVendor).toHaveBeenCalledWith({ lat: -1.29, lng: 36.78 }, "K-Gas", "6kg");
    expect(createOrder).toHaveBeenCalledWith({
        data: expect.objectContaining({ customerId: "c-1", vendorId: VENDOR, totalAmount: 1200 }),   // 1000 + 200 delivery fee
    });
});

it("refuses an order nobody nearby can deliver", async () => {
    findAddress.mockResolvedValue({ id: ADDRESS, customerId: "c-1", gpsLat: -1.29, gpsLng: 36.78 } as never);
    nearestVendor.mockResolvedValue(null);
    const res = await request(app).post("/api/v1/customers/me/orders").set(auth(customerToken)).send(orderBody);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "not_available_here" });
    expect(createOrder).not.toHaveBeenCalled();
});

it("refuses an order to another customer's address", async () => {
    findAddress.mockResolvedValue({ id: ADDRESS, customerId: "c-2" } as never);
    const res = await request(app).post("/api/v1/customers/me/orders").set(auth(customerToken)).send(orderBody);
    expect(res.status).toBe(400);
    expect(createOrder).not.toHaveBeenCalled();
});

it("lists only the token customer's orders", async () => {
    findOrders.mockResolvedValue([]);
    const res = await request(app).get("/api/v1/customers/me/orders").set(auth(customerToken));
    expect(res.status).toBe(200);
    expect(findOrders).toHaveBeenCalledWith(expect.objectContaining({ where: { customerId: "c-1" } }));
});

it("no longer serves orders by a customer id in the URL", async () => {
    const res = await request(app).get("/api/v1/customers/c-2/orders").set(auth(customerToken));
    expect(res.status).toBe(404);
    expect(findOrders).not.toHaveBeenCalled();
});

// ---- Ownership: someone else's order looks like a missing one ----

it("looks an order up by id AND the token's customer id", async () => {
    findOrder.mockResolvedValue({ id: "o-1", status: "PLACED" } as never);
    const res = await request(app).get("/api/v1/orders/o-1").set(auth(customerToken));
    expect(res.status).toBe(200);
    expect(findOrder).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "o-1", customerId: "c-1" } }));
});

it.each([
    ["get", "/api/v1/orders/o-2", undefined],
    ["post", "/api/v1/orders/o-2/pay", {}],
    ["patch", "/api/v1/orders/o-2/cancel", {}],
    ["patch", "/api/v1/orders/o-2/confirm-delivery", { measuredWeight: 6 }],
] as const)("%s %s returns 404 for an order that isn't theirs", async (method, path, body) => {
    findOrder.mockResolvedValue(null);   // what the database returns when customerId doesn't match
    const res = await request(app)[method](path).set(auth(customerToken)).send(body);
    expect(res.status).toBe(404);
    expect(stkPush).not.toHaveBeenCalled();
    expect(updateOrder).not.toHaveBeenCalled();
});

it("starts an M-Pesa payment for the customer's own PLACED order", async () => {
    findOrder.mockResolvedValue({ id: "o-1", status: "PLACED", totalAmount: 1200, customer: { phone: "+254712345678" } } as never);
    stkPush.mockResolvedValue({ merchantRequestId: "m-1", checkoutRequestId: "ck-1" } as never);
    upsertPayment.mockResolvedValue({ id: "p-1" } as never);
    const res = await request(app).post("/api/v1/orders/o-1/pay").set(auth(customerToken)).send({});
    expect(res.status).toBe(201);
    expect(stkPush).toHaveBeenCalledWith(expect.objectContaining({ phone: "254712345678", amount: 1200 }));   // no "+" for Daraja
});

it("cancels the customer's own PLACED order", async () => {
    findOrder.mockResolvedValue({ id: "o-1", status: "PLACED" } as never);
    updateOrder.mockResolvedValue({ id: "o-1", status: "CANCELLED" } as never);
    const res = await request(app).patch("/api/v1/orders/o-1/cancel").set(auth(customerToken));
    expect(res.status).toBe(200);
    expect(updateOrder).toHaveBeenCalledWith({ where: { id: "o-1" }, data: { status: "CANCELLED" } });
});

// ---- Admin-only routes ----

it("refuses a manual status change from a customer", async () => {
    const res = await request(app).patch("/api/v1/orders/o-1/status").set(auth(customerToken)).send({ to: "ESCROW_HELD" });
    expect(res.status).toBe(401);                 // a customer token is not an admin key
    expect(updateOrder).not.toHaveBeenCalled();   // so nobody can mark their own order as paid
});

it("lets the admin key change an order's status", async () => {
    findOrderById.mockResolvedValue({ id: "o-1", status: "PLACED" } as never);
    updateOrder.mockResolvedValue({ id: "o-1", status: "CANCELLED" } as never);
    const res = await request(app).patch("/api/v1/orders/o-1/status").set(adminKey).send({ to: "CANCELLED" });
    expect(res.status).toBe(200);
});

it("keeps debug-dispatch behind the admin key", async () => {
    expect((await request(app).post("/api/v1/orders/o-1/debug-dispatch").set(auth(customerToken))).status).toBe(401);
    expect(dispatch).not.toHaveBeenCalled();
    dispatch.mockResolvedValue(true);
    expect((await request(app).post("/api/v1/orders/o-1/debug-dispatch").set(adminKey)).status).toBe(200);
    expect(dispatch).toHaveBeenCalledWith("o-1");
});

it("answers 400 when debug-dispatch finds the order isn't in DISPATCH_TIMEOUT", async () => {
    dispatch.mockResolvedValue(false);
    const res = await request(app).post("/api/v1/orders/o-1/debug-dispatch").set(adminKey);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "not_dispatch_timeout" });
});

// ---- Database errors: a short code for the client, details only in the log ----

it.each([
    ["P2002", 409, "conflict"],
    ["P2025", 404, "not_found"],
    ["P1001", 500, "Internal server error"],
] as const)("answers Prisma %s with %i and no database details", async (code, status, error) => {
    findAddress.mockResolvedValue({ id: ADDRESS, customerId: "c-1" } as never);
    nearestVendor.mockResolvedValue({ id: VENDOR } as never);
    pricing.mockResolvedValue({ totalAmount: 1000 } as never);
    // What Prisma throws, with the internals that must not leak
    createOrder.mockRejectedValue({ code, meta: { target: ["orders_secret_column"] } });

    const res = await request(app).post("/api/v1/customers/me/orders").set(auth(customerToken)).send(orderBody);

    expect(res.status).toBe(status);
    // Exactly these two fields: no Prisma code, no meta
    expect(res.body).toEqual({ error, requestId: expect.any(String) });
});

// ---- Confirming the weight gives the customer the code for the rider ----

it("confirms the weight and gives the customer a 4-digit code, without completing the delivery", async () => {
    findOrder.mockResolvedValue({ id: "o-1", status: "EN_ROUTE", riderId: "r-1" } as never);
    updateOrders.mockResolvedValue({ count: 1 });
    findOrderById.mockResolvedValue({ id: "o-1", status: "AUDIT_IN_PROGRESS", deliveryCode: "4821" } as never);

    const res = await request(app).patch("/api/v1/orders/o-1/confirm-delivery").set(auth(customerToken)).send({ measuredWeight: 13.1 });

    expect(res.status).toBe(200);
    expect(res.body.deliveryCode).toBe("4821");
    // Only if still EN_ROUTE; a fresh random code with the tries reset
    expect(updateOrders).toHaveBeenCalledWith({
        where: { id: "o-1", status: "EN_ROUTE" },
        data: { status: "AUDIT_IN_PROGRESS", deliveryCode: expect.stringMatching(/^\d{4}$/), deliveryCodeAttempts: 0 },
    });
    expect(saveWeight).toHaveBeenCalledWith(expect.objectContaining({
        where: { orderId: "o-1" },
        create: { orderId: "o-1", measuredWeight: 13.1, customerConfirmed: true },
    }));
    // The rider is freed only when they type the code
    expect(freeRider).not.toHaveBeenCalled();
});

it("gives a new code when the customer confirms again while waiting for the rider", async () => {
    findOrder.mockResolvedValue({ id: "o-1", status: "AUDIT_IN_PROGRESS" } as never);
    updateOrders.mockResolvedValue({ count: 1 });
    findOrderById.mockResolvedValue({ id: "o-1", status: "AUDIT_IN_PROGRESS" } as never);

    const res = await request(app).patch("/api/v1/orders/o-1/confirm-delivery").set(auth(customerToken)).send({ measuredWeight: 13 });

    expect(res.status).toBe(200);
    expect(updateOrders).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "o-1", status: "AUDIT_IN_PROGRESS" } }));
});

it("refuses to confirm an order that isn't on its way", async () => {
    findOrder.mockResolvedValue({ id: "o-1", status: "PLACED" } as never);
    const res = await request(app).patch("/api/v1/orders/o-1/confirm-delivery").set(auth(customerToken)).send({ measuredWeight: 13 });
    expect(res.status).toBe(400);
    expect(updateOrders).not.toHaveBeenCalled();
});

it("returns 409 order_changed when the rider completed the delivery a moment ago", async () => {
    findOrder.mockResolvedValue({ id: "o-1", status: "AUDIT_IN_PROGRESS" } as never);
    updateOrders.mockResolvedValue({ count: 0 });   // the status was no longer AUDIT_IN_PROGRESS
    const res = await request(app).patch("/api/v1/orders/o-1/confirm-delivery").set(auth(customerToken)).send({ measuredWeight: 13 });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "order_changed" });
    expect(saveWeight).not.toHaveBeenCalled();
});
