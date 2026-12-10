import { it, expect, vi, beforeEach } from "vitest";
import request from "supertest";

// Fake database: the calls POST /orders/:orderId/assign-vendor makes
vi.mock("../src/lib/prisma", () => {
    const prisma = {
        order: { findUnique: vi.fn(), updateMany: vi.fn() },
        vendor: { findUnique: vi.fn() },
        inventoryStock: { updateMany: vi.fn() },
        $transaction: async (fn: (tx: unknown) => unknown) => fn(prisma),
    };
    return { prisma };
});
// Asking riders has its own tests (dispatch.test.ts)
vi.mock("../src/modules/orders/dispatch", () => ({ dispatchOrder: vi.fn(), offerNextRider: vi.fn() }));

import { app } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { offerNextRider } from "../src/modules/orders/dispatch";
import { notifyOrder } from "../src/modules/realtime/realtime";   // a fake, from setup.ts

const findOrder = vi.mocked(prisma.order.findUnique);    // typed handles on the fakes
const moveOrder = vi.mocked(prisma.order.updateMany);
const findVendor = vi.mocked(prisma.vendor.findUnique);
const takeStock = vi.mocked(prisma.inventoryStock.updateMany);
const askRiders = vi.mocked(offerNextRider);

const VENDOR_ID = "7a1c2e4f-3b5d-4e6f-8a9b-1c3d5e7f9a2b";
const adminKey = { "x-admin-key": "test-admin-key" };    // matches setup.ts
const assign = (body: object = { vendorId: VENDOR_ID }) =>
    request(app).post("/api/v1/orders/o-1/assign-vendor").set(adminKey).send(body);

beforeEach(() => {
    vi.resetAllMocks();
    findOrder.mockResolvedValue({ status: "NO_VENDOR", brand: "K-Gas", size: "13kg" } as never);
    findVendor.mockResolvedValue({ permitStatus: "VERIFIED", lat: -1.29 } as never);
    takeStock.mockResolvedValue({ count: 1 });
    moveOrder.mockResolvedValue({ count: 1 });
});

it("gives a NO_VENDOR order to the shop, takes one cylinder from its stock and asks riders", async () => {
    // First the status check, then the order as saved
    findOrder.mockResolvedValueOnce({ status: "NO_VENDOR", brand: "K-Gas", size: "13kg" } as never);
    findOrder.mockResolvedValueOnce({ id: "o-1", status: "DISPATCHING", vendorId: VENDOR_ID } as never);

    const res = await assign();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: "o-1", status: "DISPATCHING", vendorId: VENDOR_ID });
    // That shop's cylinder of that brand + size, only if it has one
    expect(takeStock).toHaveBeenCalledWith({
        where: { vendorId: VENDOR_ID, brand: "K-Gas", size: "13kg", quantity: { gt: 0 } },
        data: { quantity: { decrement: 1 } },
    });
    // Only from NO_VENDOR, so an order refunded meanwhile isn't touched
    expect(moveOrder).toHaveBeenCalledWith({
        where: { id: "o-1", status: "NO_VENDOR" },
        data: { status: "DISPATCHING", vendorId: VENDOR_ID },
    });
    expect(notifyOrder).toHaveBeenCalledWith("o-1");
    expect(askRiders).toHaveBeenCalledWith("o-1");
});

it("returns 409 out_of_stock when the shop has none left, and changes nothing", async () => {
    takeStock.mockResolvedValue({ count: 0 });
    const res = await assign();
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "out_of_stock" });
    expect(moveOrder).not.toHaveBeenCalled();
    expect(askRiders).not.toHaveBeenCalled();
});

it("returns 409 order_changed when the order left NO_VENDOR meanwhile", async () => {
    moveOrder.mockResolvedValue({ count: 0 });
    const res = await assign();
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: "order_changed" });
    expect(notifyOrder).not.toHaveBeenCalled();
    expect(askRiders).not.toHaveBeenCalled();
});

it("only assigns orders that are in NO_VENDOR", async () => {
    findOrder.mockResolvedValue({ status: "AWAITING_VENDOR", brand: "K-Gas", size: "13kg" } as never);
    const res = await assign();
    expect(res.status).toBe(400);
    expect(takeStock).not.toHaveBeenCalled();
});

it("refuses a shop that isn't verified or isn't on the map", async () => {
    findVendor.mockResolvedValueOnce({ permitStatus: "PENDING", lat: -1.29 } as never);
    const pending = await assign();
    expect(pending.status).toBe(400);
    expect(pending.body).toEqual({ error: "vendor_not_verified" });

    findVendor.mockResolvedValueOnce({ permitStatus: "VERIFIED", lat: null } as never);
    const unplaced = await assign();
    expect(unplaced.status).toBe(400);
    expect(unplaced.body).toEqual({ error: "vendor_no_location" });
    expect(takeStock).not.toHaveBeenCalled();
});

it("returns 404 for an unknown order or vendor", async () => {
    findOrder.mockResolvedValueOnce(null);
    expect((await assign()).status).toBe(404);
    findVendor.mockResolvedValueOnce(null);
    expect((await assign()).status).toBe(404);
});

it("needs the admin key and a vendor id", async () => {
    expect((await request(app).post("/api/v1/orders/o-1/assign-vendor").send({ vendorId: VENDOR_ID })).status).toBe(401);
    expect((await assign({})).status).toBe(400);
});
