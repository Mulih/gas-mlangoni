import { it, expect, vi, beforeEach } from "vitest";

// Fake database: the calls dispatchOrder makes. The transaction runs
// with the same fakes, as if they were the transaction.
vi.mock("../src/lib/prisma", () => {
    const prisma = {
        order: { update: vi.fn() },
        rider: { findMany: vi.fn(), updateMany: vi.fn() },
        $transaction: async (fn: (tx: unknown) => unknown) => fn(prisma),
    };
    return { prisma };
});

import { prisma } from "../src/lib/prisma";
import { dispatchOrder } from "../src/modules/orders/dispatch";

const findRiders = vi.mocked(prisma.rider.findMany);     // typed handles on the fakes
const claimRider = vi.mocked(prisma.rider.updateMany);
const updateOrder = vi.mocked(prisma.order.update);

// The vendor is in Kilimani; positions sent just now unless said otherwise
const VENDOR = { lat: -1.2921, lng: 36.7856 };
const now = new Date();
const rider = (id: string, location: { lat: number; lng: number; updatedAt: Date } | null) => ({ id, location });

beforeEach(() => {
    vi.resetAllMocks();                                   // fresh fakes for every test
    updateOrder.mockResolvedValue({ id: "o-1", vendor: VENDOR } as never);
});

it("only considers riders that are AVAILABLE and APPROVED", async () => {
    findRiders.mockResolvedValue([]);
    await dispatchOrder("o-1");
    expect(findRiders).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "AVAILABLE", approvalStatus: "APPROVED" } }));
});

it("times out when no approved rider is available", async () => {
    findRiders.mockResolvedValue([]);
    await dispatchOrder("o-1");
    expect(updateOrder).toHaveBeenLastCalledWith({ where: { id: "o-1" }, data: { status: "DISPATCH_TIMEOUT" } });
});

it("sends the rider nearest to the vendor", async () => {
    findRiders.mockResolvedValue([
        rider("far", { lat: -1.30, lng: 36.90, updatedAt: now }),    // about 12 km away
        rider("near", { lat: -1.29, lng: 36.79, updatedAt: now }),   // about 0.5 km away
    ] as never);
    claimRider.mockResolvedValue({ count: 1 });
    await dispatchOrder("o-1");
    expect(claimRider).toHaveBeenCalledTimes(1);
    expect(claimRider).toHaveBeenCalledWith({ where: { id: "near", status: "AVAILABLE" }, data: { status: "ON_DELIVERY" } });
    expect(updateOrder).toHaveBeenCalledWith({ where: { id: "o-1" }, data: { status: "ASSIGNED", riderId: "near" } });
    expect(updateOrder).toHaveBeenLastCalledWith({ where: { id: "o-1" }, data: { status: "EN_ROUTE" } });
});

it("puts riders with an old or missing position after those with a fresh one", async () => {
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    findRiders.mockResolvedValue([
        rider("unknown", null),
        rider("stale", { lat: -1.2921, lng: 36.7856, updatedAt: tenMinutesAgo }),   // right at the vendor, but old
        rider("fresh", { lat: -1.30, lng: 36.90, updatedAt: now }),
    ] as never);
    claimRider.mockResolvedValue({ count: 1 });
    await dispatchOrder("o-1");
    expect(claimRider).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "fresh", status: "AVAILABLE" } }));
});

it("moves on to the next rider when another order claimed the first one a moment ago", async () => {
    findRiders.mockResolvedValue([
        rider("near", { lat: -1.29, lng: 36.79, updatedAt: now }),
        rider("far", { lat: -1.30, lng: 36.90, updatedAt: now }),
    ] as never);
    claimRider
        .mockResolvedValueOnce({ count: 0 })    // "near" is no longer AVAILABLE
        .mockResolvedValueOnce({ count: 1 });
    await dispatchOrder("o-1");
    expect(updateOrder).toHaveBeenCalledWith({ where: { id: "o-1" }, data: { status: "ASSIGNED", riderId: "far" } });
    expect(updateOrder).not.toHaveBeenCalledWith({ where: { id: "o-1" }, data: { status: "ASSIGNED", riderId: "near" } });
});

it("times out when every free rider was claimed by other orders", async () => {
    findRiders.mockResolvedValue([rider("near", { lat: -1.29, lng: 36.79, updatedAt: now })] as never);
    claimRider.mockResolvedValue({ count: 0 });
    await dispatchOrder("o-1");
    expect(updateOrder).toHaveBeenLastCalledWith({ where: { id: "o-1" }, data: { status: "DISPATCH_TIMEOUT" } });
});
