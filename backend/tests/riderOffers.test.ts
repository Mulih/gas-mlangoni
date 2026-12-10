import { it, expect, vi, beforeEach } from "vitest";

// Fake database: the calls accepting, declining and expiring make. The
// transaction runs with the same fakes; like a real one, it passes on
// whatever the function throws.
vi.mock("../src/lib/prisma", () => {
    const prisma = {
        riderOffer: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
        rider: { updateMany: vi.fn() },
        order: { updateMany: vi.fn(), update: vi.fn() },
        $transaction: async (fn: (tx: unknown) => unknown) => fn(prisma),
    };
    return { prisma };
});
// Asking the next rider has its own tests (dispatch.test.ts)
vi.mock("../src/modules/orders/dispatch", () => ({ offerNextRider: vi.fn() }));

import { prisma } from "../src/lib/prisma";
import { acceptOffer, declineOffer, expireOffers } from "../src/modules/orders/riderOffers";
import { offerNextRider } from "../src/modules/orders/dispatch";
import { notifyOrder, notifyOffer } from "../src/modules/realtime/realtime";   // fakes, from setup.ts

const findOffer = vi.mocked(prisma.riderOffer.findFirst);   // typed handles on the fakes
const findOffers = vi.mocked(prisma.riderOffer.findMany);
const closeOffers = vi.mocked(prisma.riderOffer.updateMany);
const setRider = vi.mocked(prisma.rider.updateMany);
const moveOrder = vi.mocked(prisma.order.updateMany);
const updateOrder = vi.mocked(prisma.order.update);
const askNext = vi.mocked(offerNextRider);
const liveOrder = vi.mocked(notifyOrder);
const liveOffer = vi.mocked(notifyOffer);

const OFFER = { id: "of-1", orderId: "o-1", riderId: "r-1" };

beforeEach(() => {
    vi.resetAllMocks();
    findOffer.mockResolvedValue(OFFER as never);
});

// ---- Accepting ----

it("accepts: the offer, the rider and the order all change together; the rider goes to the vendor", async () => {
    closeOffers.mockResolvedValue({ count: 1 });
    setRider.mockResolvedValue({ count: 1 });
    moveOrder.mockResolvedValue({ count: 1 });

    expect(await acceptOffer("r-1", "of-1")).toBe("o-1");
    // Only this rider's own offer, still PENDING and not yet expired
    expect(findOffer).toHaveBeenCalledWith({ where: { id: "of-1", riderId: "r-1" } });
    expect(closeOffers).toHaveBeenCalledWith({
        where: { id: "of-1", riderId: "r-1", status: "PENDING", expiresAt: { gt: expect.any(Date) } },
        data: { status: "ACCEPTED", respondedAt: expect.any(Date) },
    });
    expect(setRider).toHaveBeenCalledWith({ where: { id: "r-1", status: "OFFERED" }, data: { status: "ON_DELIVERY" } });
    expect(moveOrder).toHaveBeenCalledWith({ where: { id: "o-1", status: "DISPATCHING" }, data: { status: "ASSIGNED", riderId: "r-1" } });
    // Stays ASSIGNED until the vendor hands the cylinder over
    expect(updateOrder).not.toHaveBeenCalled();
    // After the save: the customer sees their rider
    expect(liveOrder).toHaveBeenCalledWith("o-1");
    expect(liveOffer).toHaveBeenCalledWith("r-1");
});

it("refuses someone else's offer", async () => {
    findOffer.mockResolvedValue(null);
    expect(await acceptOffer("r-2", "of-1")).toBeNull();
    expect(closeOffers).not.toHaveBeenCalled();
});

it("refuses an offer that expired or was already answered", async () => {
    closeOffers.mockResolvedValue({ count: 0 });
    expect(await acceptOffer("r-1", "of-1")).toBeNull();
    expect(setRider).not.toHaveBeenCalled();
});

it("undoes the acceptance when an admin handled the order in the meantime", async () => {
    closeOffers.mockResolvedValue({ count: 1 });
    setRider.mockResolvedValue({ count: 1 });
    moveOrder.mockResolvedValue({ count: 0 });       // no longer DISPATCHING
    // null comes from the thrown error, which is what rolls the transaction back
    expect(await acceptOffer("r-1", "of-1")).toBeNull();
    expect(updateOrder).not.toHaveBeenCalled();
    expect(liveOrder).not.toHaveBeenCalled();         // nothing was saved, nothing to announce
});

it("undoes the acceptance when the rider went offline in the meantime", async () => {
    closeOffers.mockResolvedValue({ count: 1 });
    setRider.mockResolvedValue({ count: 0 });        // no longer OFFERED
    moveOrder.mockResolvedValue({ count: 1 });
    expect(await acceptOffer("r-1", "of-1")).toBeNull();
    expect(updateOrder).not.toHaveBeenCalled();
});

// ---- Declining ----

it("declines: frees the rider and asks the next one", async () => {
    closeOffers.mockResolvedValue({ count: 1 });
    expect(await declineOffer("r-1", "of-1")).toBe(true);
    expect(closeOffers).toHaveBeenCalledWith({
        where: { id: "of-1", status: "PENDING" },
        data: { status: "DECLINED", respondedAt: expect.any(Date) },
    });
    expect(setRider).toHaveBeenCalledWith({ where: { id: "r-1", status: "OFFERED" }, data: { status: "AVAILABLE" } });
    expect(askNext).toHaveBeenCalledWith("o-1");
    expect(liveOffer).toHaveBeenCalledWith("r-1");
});

it("asks nobody new when the offer was already closed", async () => {
    closeOffers.mockResolvedValue({ count: 0 });
    expect(await declineOffer("r-1", "of-1")).toBe(false);
    expect(askNext).not.toHaveBeenCalled();
    expect(liveOffer).not.toHaveBeenCalled();
});

// ---- The sweep ----

it("expires offers past their time and moves each order on", async () => {
    findOffers.mockResolvedValue([OFFER, { id: "of-2", orderId: "o-2", riderId: "r-2" }] as never);
    closeOffers
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });       // of-2 was answered just in time
    expect(await expireOffers()).toBe(1);
    expect(findOffers).toHaveBeenCalledWith(expect.objectContaining({ where: { status: "PENDING", expiresAt: { lte: expect.any(Date) } } }));
    expect(closeOffers).toHaveBeenCalledWith({ where: { id: "of-1", status: "PENDING" }, data: { status: "EXPIRED", respondedAt: null } });
    expect(askNext).toHaveBeenCalledTimes(1);
    expect(askNext).toHaveBeenCalledWith("o-1");
    // Only the rider whose offer expired is told (the card disappears)
    expect(liveOffer).toHaveBeenCalledTimes(1);
    expect(liveOffer).toHaveBeenCalledWith("r-1");
});
