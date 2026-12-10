import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: the calls POST /orders/:orderId/assign makes
vi.mock("../src/lib/prisma", () => {
    const prisma = {
        order: { findUnique: vi.fn(), updateMany: vi.fn() },
        rider: { findUnique: vi.fn(), updateMany: vi.fn() },
        $transaction: async (fn: (tx: unknown) => unknown) => fn(prisma),
    };
    return { prisma };
});

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { notifyOrder } from "../src/modules/realtime/realtime";   // a fake, from setup.ts

const findOrder = vi.mocked(prisma.order.findUnique);    // typed handles on the fakes
const moveOrder = vi.mocked(prisma.order.updateMany);
const findRider = vi.mocked(prisma.rider.findUnique);
const claimRider = vi.mocked(prisma.rider.updateMany);

const RIDER_ID = "2f1c7a4e-8b3d-4e6f-9a1b-3c5d7e9f1a2b";
const adminKey = { "x-admin-key": "test-admin-key" };    // matches setup.ts
const assign = (body: object = { riderId: RIDER_ID }) =>
    request(app).post("/api/v1/orders/o-1/assign").set(adminKey).send(body);

beforeEach(() => {
    vi.resetAllMocks();
    findOrder.mockResolvedValue({ status: "DISPATCH_TIMEOUT" } as never);
    findRider.mockResolvedValue({ approvalStatus: "APPROVED" } as never);
});

it("gives a timed-out order to a free rider, who collects it from the vendor", async () => {
    claimRider.mockResolvedValue({ count: 1 });
    moveOrder.mockResolvedValue({ count: 1 });
    // First the status check, then the order as saved
    findOrder.mockResolvedValueOnce({ status: "DISPATCH_TIMEOUT" } as never);
    findOrder.mockResolvedValueOnce({ id: "o-1", status: "ASSIGNED", riderId: RIDER_ID } as never);

    const res = await assign();
    expect(res.status).toBe(200);
    // Stays ASSIGNED: the vendor's handover sends it EN_ROUTE
    expect(res.body).toEqual({ id: "o-1", status: "ASSIGNED", riderId: RIDER_ID });
    // The rider may be offline (an admin phoned them), but not busy
    expect(claimRider).toHaveBeenCalledWith({
        where: { id: RIDER_ID, status: { in: ["OFFLINE", "AVAILABLE"] } },
        data: { status: "ON_DELIVERY" },
    });
    expect(moveOrder).toHaveBeenCalledWith({
        where: { id: "o-1", status: "DISPATCH_TIMEOUT" },
        data: { status: "ASSIGNED", riderId: RIDER_ID },
    });
    // The rider's app shows the job, the customer's shows the rider
    expect(notifyOrder).toHaveBeenCalledWith("o-1");
});

it("returns 409 rider_busy for a rider on a job or answering an offer", async () => {
    claimRider.mockResolvedValue({ count: 0 });
    const res = await assign();
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "rider_busy" });
    expect(moveOrder).not.toHaveBeenCalled();
    expect(notifyOrder).not.toHaveBeenCalled();
});

it("only assigns orders that are in DISPATCH_TIMEOUT", async () => {
    findOrder.mockResolvedValue({ status: "DISPATCHING" } as never);
    const res = await assign();
    expect(res.status).toBe(400);
    expect(claimRider).not.toHaveBeenCalled();
});

it("refuses a rider who isn't approved", async () => {
    findRider.mockResolvedValue({ approvalStatus: "SUSPENDED" } as never);
    const res = await assign();
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "rider_not_approved" });
});

it("returns 404 for an unknown order or rider", async () => {
    findOrder.mockResolvedValueOnce(null);
    expect((await assign()).status).toBe(404);
    findRider.mockResolvedValueOnce(null);
    expect((await assign()).status).toBe(404);
});

it("needs the admin key and a rider id", async () => {
    expect((await request(app).post("/api/v1/orders/o-1/assign").send({ riderId: RIDER_ID })).status).toBe(401);
    expect((await assign({})).status).toBe(400);
});
