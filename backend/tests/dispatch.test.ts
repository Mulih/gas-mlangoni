import { it, expect, vi, beforeEach } from "vitest";

// Fake database: the calls dispatchOrder makes
vi.mock("../src/lib/prisma", () => ({
    prisma: {
        order: { update: vi.fn() },
        rider: { findFirst: vi.fn(), update: vi.fn() },
        $transaction: vi.fn(),
    },
}));

import { prisma } from "../src/lib/prisma";
import { dispatchOrder } from "../src/modules/orders/dispatch";

const findRider = vi.mocked(prisma.rider.findFirst);    // typed handles on the fakes
const updateOrder = vi.mocked(prisma.order.update);

beforeEach(() => vi.resetAllMocks());                    // fresh fakes for every test

it("only picks riders that are AVAILABLE and APPROVED", async () => {
    findRider.mockResolvedValue(null);                   // pretend nobody is free
    await dispatchOrder("o-1");
    expect(findRider).toHaveBeenCalledWith({ where: { status: "AVAILABLE", approvalStatus: "APPROVED" } });
});

it("times out when no approved rider is available", async () => {
    findRider.mockResolvedValue(null);
    await dispatchOrder("o-1");
    expect(updateOrder).toHaveBeenLastCalledWith({ where: { id: "o-1" }, data: { status: "DISPATCH_TIMEOUT" } });
});