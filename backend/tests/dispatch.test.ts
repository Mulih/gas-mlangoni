import { it, expect, vi, beforeEach } from "vitest";

// Fake database: the calls dispatch makes. The transaction runs with the
// same fakes, as if they were the transaction.
vi.mock("../src/lib/prisma", () => {
    const prisma = {
        order: { update: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn() },
        rider: { findMany: vi.fn(), updateMany: vi.fn() },
        riderOffer: { create: vi.fn() },
        $transaction: async (fn: (tx: unknown) => unknown) => fn(prisma),
    };
    return { prisma };
});
vi.mock("../src/modules/notifications/expoPush", () => ({ sendPushNotification: vi.fn() }));

import { prisma } from "../src/lib/prisma";
import { dispatchOrder, offerNextRider, RIDER_OFFER_MS } from "../src/modules/orders/dispatch";
import { sendPushNotification } from "../src/modules/notifications/expoPush";
import { notifyOrder, notifyOffer } from "../src/modules/realtime/realtime";   // fakes, from setup.ts

const findOrder = vi.mocked(prisma.order.findUnique);    // typed handles on the fakes
const updateOrder = vi.mocked(prisma.order.update);
const timeOut = vi.mocked(prisma.order.updateMany);
const findRiders = vi.mocked(prisma.rider.findMany);
const claimRider = vi.mocked(prisma.rider.updateMany);
const createOffer = vi.mocked(prisma.riderOffer.create);
const push = vi.mocked(sendPushNotification);
const liveOrder = vi.mocked(notifyOrder);
const liveOffer = vi.mocked(notifyOffer);

// The vendor is in Kilimani; positions sent just now unless said otherwise
const VENDOR = { lat: -1.2921, lng: 36.7856 };
const now = new Date();
const rider = (id: string, location: { lat: number; lng: number; updatedAt: Date } | null, pushToken: string | null = null) =>
    ({ id, location, pushToken });

beforeEach(() => {
    vi.resetAllMocks();                                   // fresh fakes for every test
    findOrder.mockResolvedValue({ status: "DISPATCHING", brand: "K-Gas", size: "13kg", vendor: VENDOR } as never);
    push.mockResolvedValue(undefined);
    timeOut.mockResolvedValue({ count: 1 });
});

it("asks riders again for a timed-out order (admin)", async () => {
    findRiders.mockResolvedValue([]);
    timeOut.mockResolvedValue({ count: 1 });
    expect(await dispatchOrder("o-1")).toBe(true);
    // Only from DISPATCH_TIMEOUT, in one statement
    expect(timeOut).toHaveBeenCalledWith({ where: { id: "o-1", status: "DISPATCH_TIMEOUT" }, data: { status: "DISPATCHING" } });
    expect(liveOrder).toHaveBeenCalledWith("o-1");     // the customer sees "Finding Rider"
    expect(findRiders).toHaveBeenCalled();
});

it("won't re-dispatch an order that isn't waiting in DISPATCH_TIMEOUT", async () => {
    timeOut.mockResolvedValue({ count: 0 });
    expect(await dispatchOrder("o-1")).toBe(false);
    expect(findRiders).not.toHaveBeenCalled();
    expect(liveOrder).not.toHaveBeenCalled();
});

it("only asks AVAILABLE, APPROVED riders who haven't been offered this order", async () => {
    findRiders.mockResolvedValue([]);
    await offerNextRider("o-1");
    expect(findRiders).toHaveBeenCalledWith(expect.objectContaining({
        where: { status: "AVAILABLE", approvalStatus: "APPROVED", offers: { none: { orderId: "o-1" } } },
    }));
});

it("does nothing once the order has left DISPATCHING", async () => {
    findOrder.mockResolvedValue({ status: "EN_ROUTE", vendor: VENDOR } as never);
    await offerNextRider("o-1");
    expect(findRiders).not.toHaveBeenCalled();
    expect(timeOut).not.toHaveBeenCalled();
});

it("times out when nobody is left to ask, without overwriting an admin's change", async () => {
    findRiders.mockResolvedValue([]);
    await offerNextRider("o-1");
    expect(timeOut).toHaveBeenCalledWith({ where: { id: "o-1", status: "DISPATCHING" }, data: { status: "DISPATCH_TIMEOUT" } });
    expect(liveOrder).toHaveBeenCalledWith("o-1");
});

it("sends no live message when an admin had already moved the order", async () => {
    findRiders.mockResolvedValue([]);
    timeOut.mockResolvedValue({ count: 0 });
    await offerNextRider("o-1");
    expect(liveOrder).not.toHaveBeenCalled();
});

it("offers the order to the rider nearest the vendor, for 30 seconds, and pushes a notification", async () => {
    findRiders.mockResolvedValue([
        rider("far", { lat: -1.30, lng: 36.90, updatedAt: now }),                   // about 12 km away
        rider("near", { lat: -1.29, lng: 36.79, updatedAt: now }, "ExpoToken"),     // about 0.5 km away
    ] as never);
    claimRider.mockResolvedValue({ count: 1 });
    const before = Date.now();
    await offerNextRider("o-1");

    expect(claimRider).toHaveBeenCalledTimes(1);
    expect(claimRider).toHaveBeenCalledWith({ where: { id: "near", status: "AVAILABLE" }, data: { status: "OFFERED" } });
    const offer = createOffer.mock.calls[0][0].data;
    expect(offer).toMatchObject({ orderId: "o-1", riderId: "near" });
    expect((offer.expiresAt as Date).getTime()).toBeGreaterThanOrEqual(before + RIDER_OFFER_MS);
    expect(push).toHaveBeenCalledWith("ExpoToken", "New delivery", expect.stringContaining("13kg K-Gas"));
    expect(liveOffer).toHaveBeenCalledWith("near");                                // an open app shows it at once
    expect(updateOrder).not.toHaveBeenCalled();                                    // nobody is assigned until they accept
    expect(timeOut).not.toHaveBeenCalled();
});

it("puts riders with an old or missing position after those with a fresh one", async () => {
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    findRiders.mockResolvedValue([
        rider("unknown", null),
        rider("stale", { lat: -1.2921, lng: 36.7856, updatedAt: tenMinutesAgo }),   // right at the vendor, but old
        rider("fresh", { lat: -1.30, lng: 36.90, updatedAt: now }),
    ] as never);
    claimRider.mockResolvedValue({ count: 1 });
    await offerNextRider("o-1");
    expect(claimRider).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "fresh", status: "AVAILABLE" } }));
});

it("moves on to the next rider when another order offered the first one a job a moment ago", async () => {
    findRiders.mockResolvedValue([
        rider("near", { lat: -1.29, lng: 36.79, updatedAt: now }),
        rider("far", { lat: -1.30, lng: 36.90, updatedAt: now }),
    ] as never);
    claimRider
        .mockResolvedValueOnce({ count: 0 })    // "near" is no longer AVAILABLE
        .mockResolvedValueOnce({ count: 1 });
    await offerNextRider("o-1");
    expect(createOffer).toHaveBeenCalledTimes(1);
    expect(createOffer.mock.calls[0][0].data).toMatchObject({ riderId: "far" });
});

it("times out when every free rider was taken by other orders", async () => {
    findRiders.mockResolvedValue([rider("near", { lat: -1.29, lng: 36.79, updatedAt: now })] as never);
    claimRider.mockResolvedValue({ count: 0 });
    await offerNextRider("o-1");
    expect(createOffer).not.toHaveBeenCalled();
    expect(timeOut).toHaveBeenCalledWith(expect.objectContaining({ data: { status: "DISPATCH_TIMEOUT" } }));
});

it("still makes the offer when the push notification fails", async () => {
    findRiders.mockResolvedValue([rider("near", null, "ExpoToken")] as never);
    claimRider.mockResolvedValue({ count: 1 });
    push.mockRejectedValue(new Error("network down"));
    await expect(offerNextRider("o-1")).resolves.toBeUndefined();
    expect(createOffer).toHaveBeenCalled();
});
