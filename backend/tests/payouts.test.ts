import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: only the calls the payout routes make
vi.mock("../src/lib/prisma", () => ({
    prisma: {
        payout: { findMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
        order: { updateMany: vi.fn(), update: vi.fn() },
    },
}));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { signAccessToken } from "../src/modules/auth/tokens";

const listPayouts = vi.mocked(prisma.payout.findMany);   // typed handles on the fakes
const findPayout = vi.mocked(prisma.payout.findUnique);
const updatePayouts = vi.mocked(prisma.payout.updateMany);
const updateOrders = vi.mocked(prisma.order.updateMany);
const updateOrder = vi.mocked(prisma.order.update);

beforeEach(() => vi.resetAllMocks());   // every test starts with fakes that return nothing

const adminKey = { "x-admin-key": "test-admin-key" };   // matches setup.ts
const riderToken = signAccessToken({ sub: "r-1", role: "rider", sid: "s-9" });
const pay = (body: object) => request(app).patch("/api/v1/payouts/p-1").set(adminKey).send(body);

// ---- Admin only ----

it.each([
    ["get", "/api/v1/payouts"],
    ["patch", "/api/v1/payouts/p-1"],
] as const)("%s %s refuses a rider", async (method, path) => {
    const res = await request(app)[method](path).set({ Authorization: `Bearer ${riderToken}` }).send({ status: "PAID", mpesaReceipt: "QK12ABC3DE" });
    expect(res.status).toBe(401);   // a rider token is not an admin credential
    expect(updatePayouts).not.toHaveBeenCalled();
});

// ---- Listing ----

it("lists payouts of one status, oldest first", async () => {
    listPayouts.mockResolvedValue([]);
    const res = await request(app).get("/api/v1/payouts?status=PENDING").set(adminKey);
    expect(res.status).toBe(200);
    expect(listPayouts).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" } }));
});

it("refuses an unknown status in the query", async () => {
    const res = await request(app).get("/api/v1/payouts?status=SENT").set(adminKey);
    expect(res.status).toBe(400);
    expect(listPayouts).not.toHaveBeenCalled();
});

// ---- Recording a payout ----

it("marks a payout PAID with the receipt in capitals, and completes the order once all are paid", async () => {
    findPayout.mockResolvedValue({ id: "p-1", orderId: "o-1", status: "PENDING" } as never);
    updatePayouts.mockResolvedValue({ count: 1 });
    updateOrders.mockResolvedValue({ count: 1 });   // every payout of o-1 is now PAID

    const res = await pay({ status: "PAID", mpesaReceipt: " qk12abc3de " });

    expect(res.status).toBe(200);
    // Never over an existing PAID
    expect(updatePayouts).toHaveBeenCalledWith({
        where: { id: "p-1", status: { not: "PAID" } },
        data: { status: "PAID", mpesaReceipt: "QK12ABC3DE", paidAt: expect.any(Date) },
    });
    // The "all paid" check and the move happen in one statement
    expect(updateOrders).toHaveBeenCalledWith({
        where: { id: "o-1", status: "DELIVERED", payouts: { every: { status: "PAID" } } },
        data: { status: "PAYOUT_RELEASED" },
    });
    expect(updateOrder).toHaveBeenCalledWith({ where: { id: "o-1" }, data: { status: "COMPLETED" } });
});

it("leaves the order DELIVERED while another payout is unpaid", async () => {
    findPayout.mockResolvedValue({ id: "p-1", orderId: "o-1", status: "PENDING" } as never);
    updatePayouts.mockResolvedValue({ count: 1 });
    updateOrders.mockResolvedValue({ count: 0 });   // the other payout is still PENDING
    const res = await pay({ status: "PAID", mpesaReceipt: "QK12ABC3DE" });
    expect(res.status).toBe(200);
    expect(updateOrder).not.toHaveBeenCalled();
});

it("records a FAILED payout without touching the order's completion", async () => {
    findPayout.mockResolvedValue({ id: "p-1", orderId: "o-1", status: "PENDING" } as never);
    updatePayouts.mockResolvedValue({ count: 1 });
    updateOrders.mockResolvedValue({ count: 0 });
    const res = await pay({ status: "FAILED" });
    expect(res.status).toBe(200);
    expect(updatePayouts).toHaveBeenCalledWith({ where: { id: "p-1", status: { not: "PAID" } }, data: { status: "FAILED" } });
    expect(updateOrder).not.toHaveBeenCalled();
});

it("returns 409 already_paid for a payout that is already PAID", async () => {
    findPayout.mockResolvedValue({ id: "p-1", orderId: "o-1", status: "PAID" } as never);
    updatePayouts.mockResolvedValue({ count: 0 });
    const res = await pay({ status: "FAILED" });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "already_paid" });
});

it("requires a 10-character receipt for PAID", async () => {
    expect((await pay({ status: "PAID" })).status).toBe(400);
    expect((await pay({ status: "PAID", mpesaReceipt: "SHORT" })).status).toBe(400);
    expect(updatePayouts).not.toHaveBeenCalled();
});

it("returns 404 for a payout that doesn't exist", async () => {
    findPayout.mockResolvedValue(null);
    expect((await pay({ status: "FAILED" })).status).toBe(404);
});
