import { it, expect, vi, beforeEach } from "vitest";

// Fake database: the calls vendor matching makes. The transaction runs
// with the same fakes; like a real one, it passes on whatever the
// function throws.
vi.mock("../src/lib/prisma", () => {
    const prisma = {
        order: { findUnique: vi.fn(), updateMany: vi.fn() },
        vendor: { findUnique: vi.fn() },
        vendorOffer: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
        inventoryStock: { updateMany: vi.fn() },
        $transaction: async (fn: (tx: unknown) => unknown) => fn(prisma),
    };
    return { prisma };
});
// Ranking vendors is tested in matching.test.ts; the stock update is real
vi.mock("../src/modules/matching/matching", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/modules/matching/matching")>()),
    vendorsWithStockNear: vi.fn(),
}));
// Asking riders has its own tests (dispatch.test.ts)
vi.mock("../src/modules/orders/dispatch", () => ({ offerNextRider: vi.fn() }));
vi.mock("../src/modules/notifications/expoPush", () => ({ sendPushNotification: vi.fn() }));

import { prisma } from "../src/lib/prisma";
import {
    startVendorMatching, offerNextVendor, acceptVendorOffer, declineVendorOffer, expireVendorOffers, VENDOR_OFFER_MS,
} from "../src/modules/orders/vendorOffers";
import { vendorsWithStockNear } from "../src/modules/matching/matching";
import { offerNextRider } from "../src/modules/orders/dispatch";
import { sendPushNotification } from "../src/modules/notifications/expoPush";
import { notifyOrder, notifyVendorOffer } from "../src/modules/realtime/realtime";   // fakes, from setup.ts

const findOrder = vi.mocked(prisma.order.findUnique);   // typed handles on the fakes
const moveOrder = vi.mocked(prisma.order.updateMany);
const findVendor = vi.mocked(prisma.vendor.findUnique);
const createOffer = vi.mocked(prisma.vendorOffer.create);
const findOffer = vi.mocked(prisma.vendorOffer.findFirst);
const findOffers = vi.mocked(prisma.vendorOffer.findMany);
const closeOffers = vi.mocked(prisma.vendorOffer.updateMany);
const takeStock = vi.mocked(prisma.inventoryStock.updateMany);
const ranked = vi.mocked(vendorsWithStockNear);
const askRiders = vi.mocked(offerNextRider);
const push = vi.mocked(sendPushNotification);
const liveOrder = vi.mocked(notifyOrder);
const liveOffer = vi.mocked(notifyVendorOffer);

// An order waiting for a vendor; vendor v-1 was already asked
const ORDER = {
    status: "AWAITING_VENDOR", brand: "K-Gas", size: "13kg",
    address: { gpsLat: -1.29, gpsLng: 36.78 },
    vendorOffers: [{ vendorId: "v-1" }],
};
const vendor = (id: string) => ({ id, lat: -1.29, lng: 36.78, distance: 1, inventory: [] });
const OFFER = { id: "of-1", orderId: "o-1", vendorId: "v-2", order: { brand: "K-Gas", size: "13kg" } };

beforeEach(() => {
    vi.resetAllMocks();
    findOrder.mockResolvedValue(ORDER as never);
    push.mockResolvedValue(undefined);
});

// ---- Starting after payment ----

it("moves a paid order to AWAITING_VENDOR and asks the first vendor", async () => {
    moveOrder.mockResolvedValue({ count: 1 });
    ranked.mockResolvedValue([vendor("v-2")] as never);
    findOrder.mockResolvedValue({ ...ORDER, vendorOffers: [] } as never);
    await startVendorMatching("o-1");
    expect(moveOrder).toHaveBeenCalledWith({ where: { id: "o-1", status: "ESCROW_HELD" }, data: { status: "AWAITING_VENDOR" } });
    expect(liveOrder).toHaveBeenCalledWith("o-1");
    expect(createOffer).toHaveBeenCalled();
});

it("does nothing when the order already left ESCROW_HELD", async () => {
    moveOrder.mockResolvedValue({ count: 0 });
    await startVendorMatching("o-1");
    expect(findOrder).not.toHaveBeenCalled();
});

// ---- Asking the next vendor ----

it("asks the nearest vendor not yet asked, points the order at them, and tells them", async () => {
    ranked.mockResolvedValue([vendor("v-1"), vendor("v-2"), vendor("v-3")] as never);   // nearest first
    moveOrder.mockResolvedValue({ count: 1 });
    findVendor.mockResolvedValue({ pushToken: "ExponentPushToken[v2]" } as never);

    await offerNextVendor("o-1");

    // Searched around the delivery address for this brand + size
    expect(ranked).toHaveBeenCalledWith({ lat: -1.29, lng: 36.78 }, "K-Gas", "13kg");
    // v-1 was asked already, so v-2
    expect(moveOrder).toHaveBeenCalledWith({ where: { id: "o-1", status: "AWAITING_VENDOR" }, data: { vendorId: "v-2" } });
    expect(createOffer).toHaveBeenCalledWith({ data: { orderId: "o-1", vendorId: "v-2", expiresAt: expect.any(Date) } });
    const { expiresAt } = createOffer.mock.calls[0][0].data as { expiresAt: Date };
    expect(Math.abs(expiresAt.getTime() - (Date.now() + VENDOR_OFFER_MS))).toBeLessThan(1000);   // 60 s
    expect(liveOffer).toHaveBeenCalledWith("v-2");
    expect(push).toHaveBeenCalledWith("ExponentPushToken[v2]", "New order", "13kg K-Gas. Open the app to accept.");
});

it("does nothing once the order has left AWAITING_VENDOR", async () => {
    findOrder.mockResolvedValue({ ...ORDER, status: "DISPATCHING" } as never);
    await offerNextVendor("o-1");
    expect(ranked).not.toHaveBeenCalled();
});

it("moves the order to NO_VENDOR when every vendor nearby was asked", async () => {
    ranked.mockResolvedValue([vendor("v-1")] as never);
    moveOrder.mockResolvedValue({ count: 1 });
    await offerNextVendor("o-1");
    expect(createOffer).not.toHaveBeenCalled();
    expect(moveOrder).toHaveBeenCalledWith({ where: { id: "o-1", status: "AWAITING_VENDOR" }, data: { status: "NO_VENDOR" } });
    expect(liveOrder).toHaveBeenCalledWith("o-1");   // the customer is told
});

it("still offers when the push fails", async () => {
    ranked.mockResolvedValue([vendor("v-2")] as never);
    moveOrder.mockResolvedValue({ count: 1 });
    findVendor.mockResolvedValue({ pushToken: "tok" } as never);
    push.mockRejectedValue(new Error("Expo down"));
    await offerNextVendor("o-1");
    expect(createOffer).toHaveBeenCalled();
    expect(liveOffer).toHaveBeenCalledWith("v-2");
});

// ---- Accepting ----

it("accepts: takes one cylinder from stock, moves the order to DISPATCHING and asks riders", async () => {
    findOffer.mockResolvedValue(OFFER as never);
    closeOffers.mockResolvedValue({ count: 1 });
    takeStock.mockResolvedValue({ count: 1 });
    moveOrder.mockResolvedValue({ count: 1 });

    expect(await acceptVendorOffer("v-2", "of-1")).toEqual({ orderId: "o-1" });
    // Only this vendor's own offer, still PENDING and not expired
    expect(closeOffers).toHaveBeenCalledWith({
        where: { id: "of-1", vendorId: "v-2", status: "PENDING", expiresAt: { gt: expect.any(Date) } },
        data: { status: "ACCEPTED", respondedAt: expect.any(Date) },
    });
    expect(takeStock).toHaveBeenCalledWith({
        where: { vendorId: "v-2", brand: "K-Gas", size: "13kg", quantity: { gt: 0 } },
        data: { quantity: { decrement: 1 } },
    });
    expect(moveOrder).toHaveBeenCalledWith({
        where: { id: "o-1", status: "AWAITING_VENDOR", vendorId: "v-2" },
        data: { status: "DISPATCHING" },
    });
    expect(liveOrder).toHaveBeenCalledWith("o-1");
    expect(askRiders).toHaveBeenCalledWith("o-1");
});

it("refuses another vendor's offer", async () => {
    findOffer.mockResolvedValue(null);
    expect(await acceptVendorOffer("v-9", "of-1")).toBe("offer_gone");
    expect(closeOffers).not.toHaveBeenCalled();
});

it("refuses an offer that expired or was already answered", async () => {
    findOffer.mockResolvedValue(OFFER as never);
    closeOffers.mockResolvedValue({ count: 0 });
    expect(await acceptVendorOffer("v-2", "of-1")).toBe("offer_gone");
    expect(takeStock).not.toHaveBeenCalled();
    expect(askRiders).not.toHaveBeenCalled();
});

it("treats a yes with no stock left as a decline and asks the next vendor", async () => {
    findOffer.mockResolvedValue(OFFER as never);
    closeOffers.mockResolvedValue({ count: 1 });
    takeStock.mockResolvedValue({ count: 0 });     // sold the last one
    ranked.mockResolvedValue([] as never);
    moveOrder.mockResolvedValue({ count: 1 });

    expect(await acceptVendorOffer("v-2", "of-1")).toBe("out_of_stock");
    // The rolled-back acceptance is closed as DECLINED instead
    expect(closeOffers).toHaveBeenLastCalledWith({
        where: { id: "of-1", status: "PENDING" },
        data: { status: "DECLINED", respondedAt: expect.any(Date) },
    });
    expect(ranked).toHaveBeenCalled();             // the next vendor is looked for
    expect(askRiders).not.toHaveBeenCalled();
});

it("refuses when an admin moved the order in the meantime", async () => {
    findOffer.mockResolvedValue(OFFER as never);
    closeOffers.mockResolvedValue({ count: 1 });
    takeStock.mockResolvedValue({ count: 1 });
    moveOrder.mockResolvedValue({ count: 0 });     // no longer AWAITING_VENDOR
    // The thrown error rolls the stock and the acceptance back
    expect(await acceptVendorOffer("v-2", "of-1")).toBe("offer_gone");
    expect(askRiders).not.toHaveBeenCalled();
});

// ---- Declining and expiring ----

it("declines and asks the next nearest vendor straight away", async () => {
    findOffer.mockResolvedValue(OFFER as never);
    closeOffers.mockResolvedValue({ count: 1 });
    ranked.mockResolvedValue([] as never);
    moveOrder.mockResolvedValue({ count: 1 });

    expect(await declineVendorOffer("v-2", "of-1")).toBe(true);
    expect(closeOffers).toHaveBeenCalledWith({
        where: { id: "of-1", status: "PENDING" },
        data: { status: "DECLINED", respondedAt: expect.any(Date) },
    });
    expect(liveOffer).toHaveBeenCalledWith("v-2");
    expect(ranked).toHaveBeenCalled();
});

it("won't decline an offer that was already closed", async () => {
    findOffer.mockResolvedValue(OFFER as never);
    closeOffers.mockResolvedValue({ count: 0 });
    expect(await declineVendorOffer("v-2", "of-1")).toBe(false);
    expect(ranked).not.toHaveBeenCalled();
});

it("expires offers past their time and moves each order on", async () => {
    findOffers.mockResolvedValue([{ id: "of-1", orderId: "o-1", vendorId: "v-2" }, { id: "of-2", orderId: "o-2", vendorId: "v-3" }] as never);
    closeOffers.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });   // of-2 was answered just in time
    findOrder.mockResolvedValue({ ...ORDER, status: "DISPATCHING" } as never);

    expect(await expireVendorOffers()).toBe(1);
    expect(findOffers).toHaveBeenCalledWith({ where: { status: "PENDING", expiresAt: { lte: expect.any(Date) } }, take: 50 });
    expect(closeOffers).toHaveBeenCalledWith({ where: { id: "of-1", status: "PENDING" }, data: { status: "EXPIRED", respondedAt: null } });
    expect(findOrder).toHaveBeenCalledTimes(1);   // only o-1 is moved on
});
